import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { neon } from '@neondatabase/serverless'
import { fresh, sync } from './ledger.js'

const file = process.env.PULSO_TEST === '1' ? '.data/test-ledger.json' : '.data/ledger.json'
const initial = () => fresh(JSON.parse(readFileSync('.data/deploy-key.json', 'utf8')))
let ready,
  temporary,
  queue = Promise.resolve()
async function persistent(body) {
  const sql = neon(process.env.DATABASE_URL)
  if (!ready) {
    await sql`CREATE TABLE IF NOT EXISTS pulso_demo (id INT PRIMARY KEY, rev BIGINT NOT NULL, data JSONB NOT NULL)`
    await sql`INSERT INTO pulso_demo VALUES(1,0,${JSON.stringify(initial())}::jsonb) ON CONFLICT DO NOTHING`
    ready = true
  }
  // Compare-and-swap prevents two functions from settling against the same balance.
  for (let attempt = 0; attempt < 10; attempt++) {
    const [row] = await sql`SELECT rev,data FROM pulso_demo WHERE id=1`
    const { rev, data } = row
    const before = JSON.stringify(data)
    const result = await sync(data, body)
    if (before === JSON.stringify(data)) return { ...result, revision: Number(rev) }
    const updated =
      await sql`UPDATE pulso_demo SET rev=rev+1,data=${JSON.stringify(data)}::jsonb WHERE id=1 AND rev=${rev} RETURNING rev`
    if (updated.length) return { ...result, revision: Number(updated[0].rev) }
  }
  throw new Error('Banco ocupado')
}
export async function transact(body) {
  if (process.env.PULSO_TEST !== '1' && process.env.DATABASE_URL)
    return { ...(await persistent(body)), mode: 'neon' }
  const job = queue.then(async () => {
    const volatile = process.env.PULSO_TEST !== '1' && !!process.env.VERCEL
    const db = volatile
      ? structuredClone(temporary ?? initial())
      : existsSync(file)
        ? JSON.parse(readFileSync(file, 'utf8'))
        : initial()
    const result = await sync(db, body)
    db.revision = (db.revision ?? 0) + 1
    if (volatile) temporary = db
    else {
      writeFileSync(file + '.next', JSON.stringify(db), { mode: 0o600 })
      renameSync(file + '.next', file)
    }
    return { ...result, revision: db.revision, mode: volatile ? 'temporary' : 'local' }
  })
  queue = job.catch(() => {})
  return job
}
