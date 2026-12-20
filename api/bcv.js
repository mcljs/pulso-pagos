import { getBcvRates } from '../server/bcv.js'

export default async function bcv(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=900')
  if (req.method !== 'GET') {
    res.statusCode = 405
    return res.end(JSON.stringify({ error: 'Usa GET para consultar la tasa oficial BCV.' }))
  }
  try {
    const rates = await getBcvRates()
    res.statusCode = 200
    return res.end(JSON.stringify(rates))
  } catch {
    res.statusCode = 503
    return res.end(JSON.stringify({ error: 'No se pudo consultar la tasa oficial BCV.' }))
  }
}
