import pg from 'pg';
const { Pool, types } = pg;
// Only BIGINT values in this schema are epoch milliseconds.
types.setTypeParser(20, Number);
let pool;
export function connectionPool() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing');
  // SSL options are explicit to verify Supabase's TLS certificate.
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.delete('sslmode');
  return pool ??= new Pool({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
    max: 3,
    idleTimeoutMillis: 8000,
    connectionTimeoutMillis: 5000
  });
}

export function createDatabase(executor) {
  // Queries are fixed application SQL with question marks used only as value placeholders.
  function prepare(sql, values = []) {
    let index = 0;
    const statement = sql.replace(/\?/g, () => '$' + ++index);
    const execute = (client = executor) => client.query(statement, values);
    return {
      bind: (...args) => prepare(sql, args),
      execute,
      async first() { return (await execute()).rows[0]; },
      async all() { return { results: (await execute()).rows }; },
      async run() { return { meta: { changes: (await execute()).rowCount } }; }
    };
  }
  return {
    prepare,
    async batch(statements) {
      const client = await executor.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const result = [];
        for (const stmt of statements) result.push({ results: (await stmt.execute(client)).rows });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
  };
}
