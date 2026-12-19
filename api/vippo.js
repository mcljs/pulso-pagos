// Only fixed, public integration examples. No production hosts or user input.
const sandbox = 'https://omi.vippo.mobi/v1/cobromovil/'
const spec = 'https://developers.vippo.mobi/openapi/vippo.yaml'
const options = () => ({ redirect: 'error', signal: AbortSignal.timeout(8500) })
async function demoHeaders(request) {
  const response = await request(spec, options())
  if (!response.ok) throw Error()
  const yaml = await response.text()
  if (!yaml.startsWith('openapi:') || !yaml.includes('Credenciales de prueba')) throw Error()
  // Published demo table. Fail closed if the provider changes its format.
  const values = Object.fromEntries(
    [...yaml.split('## Entornos')[0].matchAll(/\| \x60(\w+)\x60 \| \x60([^\x60\r\n]+)\x60 \|/g)].map(
      (m) => [m[1].toLowerCase(), m[2]],
    ),
  )
  const { apikey, account, branchcommerce } = values
  if (!apikey || !account || !branchcommerce) throw Error()
  return { apikey, account, branchCommerce: branchcommerce }
}
function status(data) {
  const code = data?.rtnCode ?? data?.rtncode
  if (!Number.isSafeInteger(code)) throw Error()
  return code
}
export async function probe(request = fetch) {
  const { apikey, account, branchCommerce } = await demoHeaders(request)
  const headers = { apikey, account, 'Content-Type': 'application/json' }
  const example = {
    branchCommerce,
    channelCode: 'API',
    issuingEntity: '0134',
    data: {
      dates: { startDate: '2026-11-01', endDate: '2026-11-28' },
      transactionType: 'PM',
      customerID: 'V12345678',
      customerPhone: '04141234567',
      entity: '0134',
      reference: '12345678901234',
      amount: '10.00',
    },
  }
  async function query(route, params, extract) {
    try {
      const res = await request(sandbox + route, { ...options(), headers, ...params })
      const body = await res.json()
      const code = status(body)
      if (!res.ok && code === 0) throw Error()
      return { code, http: res.status, ...(code === 0 ? extract(body.result) : {}) }
    } catch {
      return { code: null }
    }
  }
  const [catalog, bdv, banesco] = await Promise.all([
    query('banks', {}, (result) => {
      if (!Array.isArray(result.banks)) throw Error()
      const directory = new Map()
      for (const bank of result.banks) {
        if (typeof bank?.codigo !== 'string' || !/^0\d{3}$/.test(bank.codigo)) continue
        const name = typeof bank.nombre === 'string' ? bank.nombre.trim().slice(0, 80) : ''
        directory.set(bank.codigo, name || bank.codigo)
      }
      if (!directory.size) throw Error()
      return {
        count: directory.size,
        banks: ['0102', '0105', '0134'].filter((id) => directory.has(id)),
        directory: [...directory].sort(([a], [b]) => a.localeCompare(b)),
      }
    }),
    query(
      'bdv/cuentas',
      { headers: { ...headers, accountMerchant: account, branchCommerce } },
      (result) => {
        if (!Array.isArray(result.cuentas)) throw Error()
        return { count: result.cuentas.length }
      },
    ),
    query('validate_payment', { method: 'POST', body: JSON.stringify(example) }, () => ({})),
  ])
  return { sandbox: true, at: Date.now(), catalog, bdv, banesco }
}
let recent
let pending
export default async function vippo(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  if (
    req.method !== 'POST' ||
    req.headers['sec-fetch-site'] === 'cross-site' ||
    req.headers['x-pulso-test'] !== 'vippo' ||
    req.headers['transfer-encoding'] ||
    Number(req.headers['content-length'] ?? 0) !== 0
  ) {
    res.statusCode = 400
    return res.end('{}')
  }
  try {
    if (!recent || Date.now() - recent.at > 30000) {
      pending ??= probe().finally(() => {
        pending = undefined
      })
      recent = await pending
    }
    res.end(JSON.stringify(recent))
  } catch {
    res.statusCode = 503
    res.end('{}')
  }
}
