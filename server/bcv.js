// Consulta en vivo de tasas oficiales BCV (USD y EUR) con caché en memoria de 15 minutos.
const USD_URL = 'https://ve.dolarapi.com/v1/dolares/oficial'
const EUR_URL = 'https://ve.dolarapi.com/v1/euros/oficial'
const CACHE_TTL = 15 * 60 * 1000

let cached = null
let inflight = null

async function fetchJson(url, request) {
  const res = await request(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(6500),
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  const rate = Number(data?.promedio)
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('Tasa BCV inválida.')
  return {
    rate: Math.round(rate * 10000) / 10000,
    updatedAt: typeof data.fechaActualizacion === 'string' ? data.fechaActualizacion : null,
  }
}

export async function getBcvRates(request = fetch) {
  const useCache = request === fetch
  if (useCache && cached && Date.now() - cached.fetchedAt < CACHE_TTL) {
    return { ...cached, cached: true }
  }
  const job = async () => {
    const [usd, eur] = await Promise.all([
      fetchJson(USD_URL, request),
      fetchJson(EUR_URL, request).catch(() => null),
    ])
    const result = {
      source: 'BCV (vía ve.dolarapi.com)',
      usd: usd.rate,
      eur: eur?.rate ?? null,
      updatedAt: usd.updatedAt ?? eur?.updatedAt ?? null,
      fetchedAt: Date.now(),
      cached: false,
    }
    if (useCache) cached = result
    return result
  }
  if (!useCache) return job()
  inflight ??= job().finally(() => {
    inflight = null
  })
  return inflight
}
