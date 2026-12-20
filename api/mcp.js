import { MCP_PROTOCOL_VERSION, handleMcpRequest, serverMetadata } from '../server/mcp-core.js'

const MAX_BODY = 131072

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id')
  res.setHeader('MCP-Protocol-Version', MCP_PROTOCOL_VERSION)
  res.setHeader('Cache-Control', 'no-store')
}

async function readJsonBody(req) {
  if (req.body !== undefined) return req.body
  let raw = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > MAX_BODY) {
      throw Object.assign(new Error('Solicitud demasiado grande.'), { status: 413 })
    }
  }
  return JSON.parse(raw)
}

export default async function mcp(req, res) {
  setCors(res)

  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    return res.end()
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8')

  if (req.method === 'GET') {
    res.statusCode = 200
    return res.end(JSON.stringify(serverMetadata(), null, 2))
  }

  if (req.method !== 'POST') {
    res.statusCode = 405
    return res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Usa POST con JSON-RPC 2.0 o GET para metadatos MCP.' },
      }),
    )
  }

  let body
  try {
    body = await readJsonBody(req)
  } catch (err) {
    res.statusCode = err.status === 413 ? 413 : 400
    return res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'JSON inválido en la solicitud MCP.' },
      }),
    )
  }

  if (Array.isArray(body)) {
    if (!body.length || body.length > 20) {
      res.statusCode = 400
      return res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32600, message: 'Lote JSON-RPC vacío o superior a 20 mensajes.' },
        }),
      )
    }
    const responses = (await Promise.all(body.map((msg) => handleMcpRequest(msg)))).filter(Boolean)
    if (!responses.length) {
      res.statusCode = 202
      return res.end()
    }
    res.statusCode = 200
    return res.end(JSON.stringify(responses))
  }

  const response = await handleMcpRequest(body)
  if (response === null) {
    res.statusCode = 202
    return res.end()
  }
  res.statusCode = 200
  return res.end(JSON.stringify(response))
}
