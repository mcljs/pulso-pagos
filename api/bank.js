import { transact } from '../server/store.js'
import { authorize, scenario } from '../server/ledger.js'
export default async function bank(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  if (
    req.method !== 'POST' ||
    !req.headers['content-type']?.startsWith('application/json') ||
    req.headers['sec-fetch-site'] === 'cross-site'
  ) {
    res.statusCode = 400
    return res.end('{}')
  }
  try {
    let body = req.body
    if (body === undefined) {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 65000) throw Error()
      }
      body = JSON.parse(raw)
    }
    if (JSON.stringify(body).length > 65000) throw Error()
    if (body.scenario !== true && !(await authorize(body))) {
      res.statusCode = 403
      return res.end(
        JSON.stringify({ error: 'Solicitud inválida. Actualiza Pulso y revisa la hora del equipo.' }),
      )
    }
    const result = body.scenario === true ? await scenario() : await transact(body)
    res.end(JSON.stringify(result))
  } catch {
    res.statusCode = 503
    res.end(JSON.stringify({ error: 'No se pudo completar la operación en el banco de prueba.' }))
  }
}
