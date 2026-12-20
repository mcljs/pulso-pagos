#!/usr/bin/env node
// Servidor MCP STDIO oficial de Pulso (compatible con Claude Desktop, Cursor, Windsurf, VS Code y clientes MCP).
import { createInterface } from 'node:readline'
import { handleMcpRequest } from '../server/mcp-core.js'

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })

rl.on('line', async (line) => {
  const trimmed = line.trim()
  if (!trimmed) return
  let parsed
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'JSON inválido.' },
      }) + '\n',
    )
    return
  }

  if (Array.isArray(parsed)) {
    const out = (await Promise.all(parsed.map((item) => handleMcpRequest(item)))).filter(Boolean)
    if (out.length) process.stdout.write(JSON.stringify(out) + '\n')
    return
  }

  const response = await handleMcpRequest(parsed)
  if (response !== null) {
    process.stdout.write(JSON.stringify(response) + '\n')
  }
})
