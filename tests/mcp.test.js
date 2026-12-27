import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { handleMcpRequest, MCP_PROTOCOL_VERSION } from '../server/mcp-core.js'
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
  assert.equal(tools.result.tools.length, 9)

  const resources = await rpc('resources/list')
  assert.equal(resources.result.resources.length, 4)

  const spec = await rpc('resources/read', { uri: 'pulso://protocol/spec' })
  assert.equal(spec.result.contents[0].mimeType, 'application/json')
  assert.equal(JSON.parse(spec.result.contents[0].text).cryptography.curve, 'P-256')

  const prompts = await rpc('prompts/list')
  assert.equal(prompts.result.prompts.length, 3)

  const prompt = await rpc('prompts/get', {
    name: 'cobrar_comercio',
    arguments: { llave: '@cafe-ejemplo', monto_bs: '125.00' },
  })
  assert.ok(prompt.result.messages[0].content.text.includes('@cafe-ejemplo'))
})

test('Llave de ejemplo resuelve titular enmascarado y permite portabilidad simulada', async () => {
  const resolved = await rpc('tools/call', {
    name: 'pulso_resolve_key',
    arguments: { key: '@cafe-ejemplo' },
  })
  assert.equal(resolved.result.isError, false)
  assert.equal(resolved.result.structuredContent.bank.code, '0001')
  assert.ok(resolved.result.structuredContent.holderMasked.includes('*'))

  const created = await rpc('tools/call', {
    name: 'pulso_register_key',
    arguments: {
      key: '@panaderia-demo',
      holder: 'Panadería Demo',
      bankCode: '0002',
      phone: '04000000088',
      documentType: 'J',
      documentId: '000000088',
    },
  })
  assert.equal(created.result.structuredContent.action, 'registered')
  assert.equal(created.result.structuredContent.entry.bank.code, '0002')

  const ported = await rpc('tools/call', {
    name: 'pulso_register_key',
    arguments: {
      key: '@panaderia-demo',
      holder: 'Panadería Demo',
      bankCode: '0003',
      phone: '04000000088',
      documentType: 'J',
      documentId: '000000088',
    },
  })
  assert.equal(ported.result.structuredContent.action, 'ported')
  assert.equal(ported.result.structuredContent.previousBankCode, '0002')
  assert.equal(ported.result.structuredContent.entry.bank.code, '0003')
  assert.equal(ported.result.structuredContent.entry.portabilityCount, 1)
})

test('MCP crea cobro C1 y verifica recibo P1 real (aceptando válido y rechazando manipulado)', async () => {
  const created = await rpc('tools/call', {
    name: 'pulso_create_charge_intent',
    arguments: { merchantKey: '@cafe-ejemplo', merchantName: 'Café Ávila', amountBs: 125 },
  })
  assert.equal(created.result.isError, false)
  assert.equal(created.result.structuredContent.amountCents, 12500)
  assert.equal(created.result.structuredContent.humanApprovalRequired, true)

  const charge = created.result.structuredContent.charge
  const issuer = await keypair()
  const buyer = await keypair()
  const issuerPub = await publicId(issuer.publicKey)
  const buyerPub = await publicId(buyer.publicKey)
  const cert = await issue(issuer.privateKey, buyerPub, 50000)
  const payment = await pay(buyer.privateKey, cert, charge)

  const valid = await rpc('tools/call', {
    name: 'pulso_verify_offline_receipt',
    arguments: { receipt: payment, expectedCharge: charge, issuerPublicKey: issuerPub },
  })
  assert.equal(valid.result.structuredContent.valid, true)
  assert.equal(valid.result.structuredContent.amountCents, 12500)

  const otherCharge = request(uid(), 'Café Ávila', 12500)
  const replay = await rpc('tools/call', {
    name: 'pulso_verify_offline_receipt',
    arguments: { receipt: payment, expectedCharge: otherCharge, issuerPublicKey: issuerPub },
  })
  assert.equal(replay.result.structuredContent.valid, false)
})

test('MCP genera vista previa SMS simulada, calcula riesgo y simula doble gasto', async () => {
  const sms = await rpc('tools/call', {
    name: 'pulso_prepare_sms_draft',
    arguments: {
      sender: 'Banco Aliado A (ejemplo)',
      recipientKey: '@cafe-ejemplo',
      amount: '125,00',
    },
  })
  assert.equal(sms.result.isError, false)
  assert.equal(sms.result.structuredContent.simulated, true)
  assert.equal(sms.result.structuredContent.to, 'SIM-01')
  assert.equal(sms.result.structuredContent.text, '0001 04000000001 J 000000001 125,00')

  const directB = draft({
    sender: 'Banco Aliado B (ejemplo)',
    bank: '0002',
    phone: '04000000002',
    documentType: 'V',
    documentId: '12345678',
    amount: '150.00',
  })
  assert.equal(directB.to, 'SIM-02')
  assert.equal(directB.text, 'PAGAR 0002 04000000002 12345678 150,00')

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
