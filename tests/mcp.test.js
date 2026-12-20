import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { handleMcpRequest, MCP_PROTOCOL_VERSION } from '../server/mcp-core.js'
import { getBcvRates } from '../server/bcv.js'
import { draft } from '../packages/shared/sms.js'
import { issue, keypair, pay, publicId, request, uid } from '../packages/shared/protocol.js'

const rpc = (method, params, id = 1) =>
  handleMcpRequest({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) })

test('MCP initialize, ping, tools, resources y prompts cumplen JSON-RPC 2.0', async () => {
  const init = await rpc('initialize', { protocolVersion: MCP_PROTOCOL_VERSION })
  assert.equal(init.result.protocolVersion, MCP_PROTOCOL_VERSION)
  assert.equal(init.result.serverInfo.name, 'pulso-mcp')
  assert.ok(init.result.capabilities.tools)
  assert.ok(init.result.capabilities.resources)
  assert.ok(init.result.capabilities.prompts)

  const notif = await handleMcpRequest({ jsonrpc: '2.0', method: 'notifications/initialized' })
  assert.equal(notif, null)

  const ping = await rpc('ping')
  assert.deepEqual(ping.result, {})

  const tools = await rpc('tools/list')
  assert.equal(tools.result.tools.length, 11)

  const resources = await rpc('resources/list')
  assert.equal(resources.result.resources.length, 5)

  const spec = await rpc('resources/read', { uri: 'pulso://protocol/spec' })
  assert.equal(spec.result.contents[0].mimeType, 'application/json')
  assert.ok(JSON.parse(spec.result.contents[0].text).cryptography.curve === 'P-256')

  const prompts = await rpc('prompts/list')
  assert.equal(prompts.result.prompts.length, 3)

  const prompt = await rpc('prompts/get', {
    name: 'cobrar_comercio',
    arguments: { llave: '@cafeavila', monto_bs: '90.00' },
  })
  assert.ok(prompt.result.messages[0].content.text.includes('@cafeavila'))
})

test('Llave Pulso resuelve titular enmascarado y permite portabilidad de banco', async () => {
  const resolved = await rpc('tools/call', {
    name: 'pulso_resolve_key',
    arguments: { key: '@cafeavila' },
  })
  assert.equal(resolved.result.isError, false)
  assert.equal(resolved.result.structuredContent.bank.code, '0102')
  assert.ok(resolved.result.structuredContent.holderMasked.includes('*'))
  assert.ok(!resolved.result.structuredContent.phoneMasked.includes('1234567'))

  const created = await rpc('tools/call', {
    name: 'pulso_register_key',
    arguments: {
      key: '@panaderiaprueba',
      holder: 'Panadería Sol C.A.',
      bankCode: '0134',
      phone: '04149998877',
      documentType: 'J',
      documentId: '405556667',
    },
  })
  assert.equal(created.result.structuredContent.action, 'registered')
  assert.equal(created.result.structuredContent.entry.bank.code, '0134')

  const ported = await rpc('tools/call', {
    name: 'pulso_register_key',
    arguments: {
      key: '@panaderiaprueba',
      holder: 'Panadería Sol C.A.',
      bankCode: '0191',
      phone: '04149998877',
      documentType: 'J',
      documentId: '405556667',
    },
  })
  assert.equal(ported.result.structuredContent.action, 'ported')
  assert.equal(ported.result.structuredContent.previousBankCode, '0134')
  assert.equal(ported.result.structuredContent.entry.bank.code, '0191')
  assert.equal(ported.result.structuredContent.entry.portabilityCount, 1)
})

test('MCP crea cobro C1 y verifica recibo P1 real (aceptando válido y rechazando manipulado)', async () => {
  const created = await rpc('tools/call', {
    name: 'pulso_create_charge_intent',
    arguments: { merchantKey: '@cafeavila', merchantName: 'Café Ávila', amountBs: 75.5 },
  })
  assert.equal(created.result.isError, false)
  assert.equal(created.result.structuredContent.amountCents, 7550)
  assert.equal(created.result.structuredContent.humanApprovalRequired, true)

  const charge = created.result.structuredContent.charge
  const issuer = await keypair()
  const buyer = await keypair()
  const issuerPub = await publicId(issuer.publicKey)
  const buyerPub = await publicId(buyer.publicKey)
  const cert = await issue(issuer.privateKey, buyerPub, 200000)
  const payment = await pay(buyer.privateKey, cert, charge)

  const valid = await rpc('tools/call', {
    name: 'pulso_verify_offline_receipt',
    arguments: { receipt: payment, expectedCharge: charge, issuerPublicKey: issuerPub },
  })
  assert.equal(valid.result.structuredContent.valid, true)
  assert.equal(valid.result.structuredContent.amountCents, 7550)

  // Intento de reutilizar el recibo en otro cobro (ataque replay / capture viejo)
  const otherCharge = request(uid(), 'Café Ávila', 7550)
  const replay = await rpc('tools/call', {
    name: 'pulso_verify_offline_receipt',
    arguments: { receipt: payment, expectedCharge: otherCharge, issuerPublicKey: issuerPub },
  })
  assert.equal(replay.result.structuredContent.valid, false)
})

test('MCP prepara SMS BDV 2661 y Banesco 2846 desde Llave Pulso, calcula riesgo y simula doble gasto', async () => {
  const bdvSms = await rpc('tools/call', {
    name: 'pulso_prepare_sms_draft',
    arguments: { sender: 'Banco de Venezuela', recipientKey: '@cafeavila', amount: '125,00' },
  })
  assert.equal(bdvSms.result.isError, false)
  assert.equal(bdvSms.result.structuredContent.to, '2661')
  assert.equal(bdvSms.result.structuredContent.text, 'PAGAR 0102 04141234567 401234567 125,00')

  const directBdv = draft({
    sender: 'Banco de Venezuela',
    bank: '0105',
    phone: '04141234567',
    documentType: 'V',
    documentId: '12345678',
    amount: '150.00',
  })
  assert.deepEqual(directBdv, { to: '2661', text: 'PAGAR 0105 04141234567 12345678 150,00' })

  const sms = await rpc('tools/call', {
    name: 'pulso_prepare_sms_draft',
    arguments: { sender: 'Banesco', recipientKey: '@cafeavila', amount: '125,00' },
  })
  assert.equal(sms.result.isError, false)
  assert.equal(sms.result.structuredContent.to, '2846')
  assert.equal(sms.result.structuredContent.text, '0102 04141234567 J 401234567 125,00')
  assert.equal(sms.result.structuredContent.humanApprovalRequired, true)

  const rates = await getBcvRates(async (url) => ({
    ok: true,
    status: 200,
    json: async () => ({
      promedio: url.includes('euros') ? 1000.5 : 940.77,
      fechaActualizacion: '2026-12-18T00:00:00-04:00',
    }),
  }))
  assert.equal(rates.usd, 940.77)
  assert.equal(rates.eur, 1000.5)

  const riskStd = await rpc('tools/call', {
    name: 'pulso_calculate_risk_limit',
    arguments: { settledCount: 6, blocked: false },
  })
  assert.equal(riskStd.result.structuredContent.feeBps, 50)
  assert.equal(riskStd.result.structuredContent.offlineLimitCents, 200000)

  const sim = await rpc('tools/call', {
    name: 'pulso_simulate_double_spend',
    arguments: {},
  })
  assert.deepEqual(sim.result.structuredContent.outcomes, ['settled', 'covered'])
  assert.equal(sim.result.structuredContent.blocked, true)
})

test('MCP retorna errores JSON-RPC estándar y funciona por transporte STDIO real', async () => {
  const unknownMethod = await rpc('unknown/method')
  assert.equal(unknownMethod.error.code, -32601)

  const missingResource = await rpc('resources/read', { uri: 'pulso://nope' })
  assert.equal(missingResource.error.code, -32002)

  // Real STDIO roundtrip test against mcp/server.js
  const child = spawn(process.execPath, ['mcp/server.js'], { stdio: ['pipe', 'pipe', 'pipe'] })
  const response = await new Promise((resolve, reject) => {
    let buffer = ''
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      if (buffer.includes('\n')) {
        resolve(JSON.parse(buffer.trim().split('\n')[0]))
        child.kill()
      }
    })
    child.on('error', reject)
    child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'initialize', params: {} }) + '\n',
    )
  })
  assert.equal(response.id, 42)
  assert.equal(response.result.serverInfo.name, 'pulso-mcp')
})
