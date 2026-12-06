import { PostgresDatabase } from '../database/postgres'

export const createObservationDatabase = () => new PostgresDatabase({
  connectionString: process.env.DATABASE_URL,
  schema: process.env.DATABASE_SCHEMA,
  max: 1,
  connectionTimeoutMillis: 1000,
  statement_timeout: 2000,
  query_timeout: 3000,
})
