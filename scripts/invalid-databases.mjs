export async function dropInvalidDatabases(client, log = console.warn) {
  await client.query('SET statement_timeout = 0')
  const { rows } = await client.query('SELECT datname FROM pg_database WHERE datconnlimit = -2 ORDER BY datname')
  for (const { datname } of rows) {
    log(`[services] dropping invalid database "${datname}" left by an interrupted DROP DATABASE`)
    await client.query(`DROP DATABASE IF EXISTS "${datname.replaceAll('"', '""')}"`)
  }
  return rows.map(row => row.datname)
}
