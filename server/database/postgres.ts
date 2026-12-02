import { performance } from 'node:perf_hooks'
import { measure, operationsMetrics, safe, observeDatabaseError } from '../observability/metrics'
import { AsyncLocalStorage } from 'node:async_hooks'
import { Pool, types, type PoolClient, type PoolConfig, type QueryResultRow } from 'pg'

type Transaction = { client: PoolClient; active: boolean; sequence: { value: number }; nested: Promise<void> }
export type WriteResult = { changes: number }

/** Bind values only. Quoted SQL and comments are never interpreted as parameters. */
const parameters = (sql: string, args: unknown[]): { sql: string; values: unknown[] } => {
  const values: unknown[] = []
  let position = 0
  const names = new Map<string, number>()
  const text = sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\?|@([a-zA-Z_]\w*)/g, (match, name: string | undefined) => {
    if (match !== '?' && !name) return match
    if (name) {
      const bindings = args[0]
      if (args.length !== 1 || !bindings || typeof bindings !== 'object' || !Object.hasOwn(bindings, name)) {
        throw new Error(`Missing SQL binding: ${name}`)
      }
      if (!names.has(name)) {
        values.push((bindings as Record<string, unknown>)[name])
        names.set(name, values.length)
      }
      return `$${names.get(name)}`
    }
    if (position >= args.length) throw new Error('Missing positional SQL binding')
    values.push(args[position++])
    return `$${values.length}`
  })
  return { sql: text, values: text === sql ? args : values }
}

const safeInteger = (value: string): number => {
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) throw new Error('Database integer exceeds the safe integer range')
  return parsed
}

/** One asynchronous database boundary; a transaction owns one connection across awaits. */
export class PostgresDatabase {
  private readonly pool: Pool
  private readonly current = new AsyncLocalStorage<Transaction>()
  private readonly clients = new Set<PoolClient>()
  private readonly unusable = new WeakSet<PoolClient>()
  private closing?: Promise<void>
  private aborted = false

  constructor({ schema = 'public', ...config }: PoolConfig & { schema?: string }) {
    if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('Invalid database schema')
    this.pool = new Pool({
      max: 10,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 30_000,
      ...config,
      // pg leaves a zero statement_timeout out of the startup packet, which would
      // keep a role or database default in force; 0 means no limit here.
      options: `-c search_path=${schema},public${config.statement_timeout === 0 ? ' -c statement_timeout=0' : ''}`,
      types: { getTypeParser: (oid: number) => oid === 20 ? safeInteger : types.getTypeParser(oid) },
    })
    this.pool.on('connect', client => {
      this.clients.add(client)
      client.on('error', () => { this.unusable.add(client) })
      if (this.aborted) this.disconnect(client)
    })
    this.pool.on('remove', client => this.clients.delete(client))
    this.pool.on('error', observeDatabaseError)
  }

  async query<Row extends QueryResultRow = QueryResultRow>(sql: string, values: unknown[] = []) {
    const transaction = this.current.getStore()
    if (transaction) {
      if (!transaction.active) throw new Error('Query escaped its transaction')
      await transaction.nested
      if (!transaction.active) throw new Error('Query escaped its transaction')
    }
    try {
      return await measure('db_query', () => transaction
        ? this.clientQuery<Row>(transaction.client, sql, values)
        : this.pool.query<Row>(sql, values))
    }
    catch (error) { observeDatabaseError(error); throw error }
  }

  /** A single statement outside an enclosing transaction, with a checkout and execution deadline. */
  async queryWithDeadline<Row extends QueryResultRow>(sql: string, values: unknown[], timeoutMs: number) {
    if (this.current.getStore()) throw new Error('A query with a deadline requires its own connection')
    const expiresAt = performance.now() + timeoutMs
    const timeoutError = new Error('PostgreSQL query deadline exceeded')
    let client: PoolClient | undefined
    let expired = false
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        expired = true
        client?.release(true)
        client = undefined
        reject(timeoutError)
      }, timeoutMs)
    })
    const execute = async () => {
      const checkedOut = await measure('db_pool_wait', () => this.pool.connect())
      // The pool may hand off a connection after the caller has already timed out.
      if (expired || performance.now() >= expiresAt) {
        checkedOut.release()
        throw timeoutError
      }
      client = checkedOut
      let discard = true
      try {
        const result = await measure('db_query', () => checkedOut.query<Row>(sql, values))
        if (expired || performance.now() >= expiresAt) throw timeoutError
        discard = false
        return result
      } finally {
        client?.release(discard)
        client = undefined
      }
    }
    try { return await Promise.race([execute(), timeout]) }
    catch (error) { observeDatabaseError(error); throw error }
    finally { clearTimeout(timer) }
  }

  async exec(sql: string): Promise<void> {
    await this.query(sql)
  }

  private async transactionControl(client: PoolClient, sql: string): Promise<void> {
    try { await this.clientQuery(client, sql) }
    catch (error) { observeDatabaseError(error); throw error }
  }

  private async clientQuery<Row extends QueryResultRow>(client: PoolClient, sql: string, values?: unknown[]) {
    if (this.unusable.has(client)) throw new Error('PostgreSQL transaction connection closed')
    try { return await client.query<Row>(sql, values) }
    catch (error) {
      // pg's client read timeout rejects the call while the wire query is still active.
      if (error instanceof Error && error.message === 'Query read timeout') this.disconnect(client)
      throw error
    }
  }

  private disconnect(client: PoolClient): void {
    this.unusable.add(client)
    client.connection.stream.destroy()
  }

  prepare(sql: string) {
    const query = <Row extends QueryResultRow>(args: unknown[]) => {
      const bound = parameters(sql, args)
      return this.query<Row>(bound.sql, bound.values)
    }
    return {
      get: async <Row extends QueryResultRow = QueryResultRow>(...values: unknown[]): Promise<Row | undefined> =>
        (await query<Row>(values)).rows[0],
      all: async <Row extends QueryResultRow = QueryResultRow>(...values: unknown[]): Promise<Row[]> =>
        (await query<Row>(values)).rows,
      run: async (...values: unknown[]): Promise<WriteResult> =>
        ({ changes: (await query(values)).rowCount ?? 0 }),
    }
  }

  transaction<Args extends unknown[], Result>(work: (...args: Args) => Result) {
    return async (...args: Args): Promise<Awaited<Result>> => {
      const parent = this.current.getStore()
      if (parent) {
        if (!parent.active) throw new Error('Transaction already completed')
        // SAVEPOINTs are connection-wide. Sibling asynchronous transactions
        // must not release or roll back one another's scope. Child ALS scopes
        // have their own queue, so genuinely nested work remains reentrant.
        const pending = parent.nested.then(async () => {
          if (!parent.active) throw new Error('Transaction already completed')
          const savepoint = `nested_${++parent.sequence.value}`
          const child: Transaction = { client: parent.client, active: true, sequence: parent.sequence, nested: Promise.resolve() }
          await this.transactionControl(parent.client, `SAVEPOINT ${savepoint}`)
          try {
            const result = await this.current.run(child, () => work(...args))
            await child.nested
            child.active = false
            await this.transactionControl(parent.client, `RELEASE SAVEPOINT ${savepoint}`)
            return result
          } catch (error) {
            await child.nested
            child.active = false
            if (!this.unusable.has(parent.client)) {
              try {
                await this.transactionControl(parent.client, `ROLLBACK TO SAVEPOINT ${savepoint}`)
                await this.transactionControl(parent.client, `RELEASE SAVEPOINT ${savepoint}`)
              } catch { this.disconnect(parent.client) }
            }
            throw error
          }
        })
        parent.nested = pending.then(() => {}, () => {})
        return await pending
      }
      const client = await measure('db_pool_wait', () => this.pool.connect()).catch(error => { observeDatabaseError(error); throw error })
      const started = performance.now()
      let outcome = 'error'
      const transaction: Transaction = { client, active: true, sequence: { value: 0 }, nested: Promise.resolve() }
      try {
        await this.transactionControl(client, 'BEGIN')
        const result = await this.current.run(transaction, () => work(...args))
        await transaction.nested
        transaction.active = false
        await this.transactionControl(client, 'COMMIT')
        outcome = 'ok'
        return result
      } catch (error) {
        await transaction.nested
        transaction.active = false
        if (!this.unusable.has(client)) {
          try { await this.transactionControl(client, 'ROLLBACK') }
          catch { this.disconnect(client) }
        }
        throw error
      } finally {
        transaction.active = false
        client.release(this.unusable.has(client))
        safe(() => operationsMetrics.operationDuration.observe({ stage: 'db_transaction', outcome }, (performance.now() - started) / 1000))
      }
    }
  }

  observation(): Record<string, number> {
    return { db_pool_total: this.pool.totalCount, db_pool_idle: this.pool.idleCount, db_pool_busy: this.pool.totalCount - this.pool.idleCount, db_pool_waiting: this.pool.waitingCount }
  }

  assertInTransaction(): void {
    if (!this.current.getStore()?.active) throw new Error('This write requires an enclosing transaction')
  }

  close(): Promise<void> {
    return this.closing ??= this.pool.end()
  }

  /** Abort queries and transactions over this pool's existing transports. */
  abort(): void {
    this.aborted = true
    this.closing ??= this.pool.end()
    for (const client of this.clients) this.disconnect(client)
  }
}
