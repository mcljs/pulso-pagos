import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DAY,
  TTL,
  issue,
  keypair,
  publicId,
  pay,
  request,
  uid,
  verify,
  validateRequest,
  parse,
} from '../packages/shared/protocol.js'
import { fresh, scenario, settle, sync } from '../server/ledger.js'
const now = 1800000000000
async function fixture() {
  const bank = await keypair(true),
    buyer = await keypair()
  const wallet = await publicId(buyer.publicKey)
  const issuer = await publicId(bank.publicKey)
  const db = fresh({ public: issuer, private: await crypto.subtle.exportKey('jwk', bank.privateKey) })
  const { cert } = await sync(db, { wallet, payments: [], reserve: [null, 200000] }, now)
  const q = request(uid(), 'Café', 12025, now)
  const payment = await pay(buyer.privateKey, cert, q, now)
  return { db, bank, buyer, issuer, cert, wallet, q, payment }
}
test('comprobante válido y serialización QR', async () => {
  const { q, payment, issuer } = await fixture()
  assert.deepEqual(await verify(parse(JSON.stringify(payment)), issuer, q, now), payment)
})
test('un pago solo sirve para ese cobro y comercio', async () => {
  const { q, payment, issuer } = await fixture()
  for (const other of [request(q[2], q[3], q[4], now), request(uid(), q[3], q[4], now)]) {
    await assert.rejects(verify(payment, issuer, other, now), /otro cobro/)
  }
})
test('alterar monto, comercio, fecha o límite invalida la firma', async () => {
  const { payment, issuer } = await fixture()
  for (const edit of [(p) => p[1][4]++, (p) => (p[1][2] = uid()), (p) => p[3]++, (p) => p[2][3]--]) {
    const p = structuredClone(payment)
    edit(p)
    await assert.rejects(verify(p, issuer, p[1], now), /inválid/)
  }
})
test('otra clave no puede firmar con el certificado prestado', async () => {
  const { cert, q, issuer } = await fixture()
  const p = await pay((await keypair()).privateKey, cert, q, now)
  await assert.rejects(verify(p, issuer, q, now), /Firma/)
})
test('el comercio rechaza el QR vencido pero puede liquidar después un pago oportuno', async () => {
  const { db, payment, q, issuer } = await fixture()
  await assert.rejects(verify(payment, issuer, q, now + TTL), /vencido/)
  assert.equal(await settle(db, payment, now + DAY * 2), 'settled')
})
test('certificado vencido, monto sobre el límite y emisor diferente', async () => {
  const { q, buyer, wallet, issuer, bank, payment } = await fixture()
  for (const cert of [
    await issue(bank.privateKey, wallet, 200000, now - DAY),
    await issue(bank.privateKey, wallet, 100, now),
  ]) {
    await assert.rejects(
      verify(await pay(buyer.privateKey, cert, q, now), issuer, q, now),
      /vencido|límite/,
    )
  }
  await assert.rejects(
    verify(payment, await publicId((await keypair()).publicKey), q, now),
    /Certificado/,
  )
})
test('el mismo recibo presentado por ambos equipos solo se liquida una vez', async () => {
  const { db, payment, wallet, cert } = await fixture()
  for (let i = 0; i < 3; i++) await sync(db, { wallet, payments: [payment] }, now)
  assert.equal(db.spent[cert[1]], 12025)
  assert.equal(db.fees, 120)
  assert.equal(db.accounts[wallet].count, 1)
  assert.equal(db.alerts, 0)
})
test('un segundo pago diferente para el mismo cobro no se acredita', async () => {
  const { db, payment, q, buyer, cert } = await fixture()
  await settle(db, payment, now)
  await assert.rejects(
    settle(db, await pay(buyer.privateKey, cert, q, now + 1), now + 1),
    /ya utilizado/,
  )
})
test('la renovación al vencer conserva la identidad', async () => {
  const { db, wallet, cert } = await fixture()
  assert.deepEqual((await sync(db, { wallet, payments: [] }, now + 1)).cert, cert)
  const next = (await sync(db, { wallet, payments: [], reserve: [cert[1], 200000] }, now + DAY)).cert
  assert.notEqual(next[1], cert[1])
  assert.equal(next[2], wallet)
})
test('doble gasto activa el fondo solo una vez y bloquea esa billetera', async () => {
  assert.deepEqual(await scenario(), {
    outcomes: ['settled', 'covered'],
    blocked: true,
    claims: 80000,
    fund: 921500,
  })
  const { db, wallet, buyer, cert, payment } = await fixture()
  const other = await pay(buyer.privateKey, cert, request(uid(), 'Tienda', 195000, now), now)
  await settle(db, payment, now)
  await settle(db, other, now)
  await settle(db, other, now)
  assert.equal(db.alerts, 1)
  assert.equal(db.claims, 195000)
  assert.equal((await sync(db, { wallet, payments: [] }, now + DAY)).blocked, true)
})
test('QR malformado, sobredimensionado y montos no enteros o negativos', () => {
  for (const s of ['x', 'a'.repeat(2000)]) assert.throws(() => parse(s))
  for (const n of [0, -1, 10.4, '300', Infinity, 200001])
    assert.throws(() => validateRequest(['C1', uid(), uid(), 'Caja', n, now], now))
})
import { draft } from '../packages/shared/sms.js'
const example = {
  sender: 'Banco Aliado A (ejemplo)',
  bank: '0001',
  phone: '04000000001',
  documentType: 'V',
  documentId: '10123456',
  amount: '300',
}
test('Banco Aliado A usa formato ilustrativo con dos decimales y marca simulación', () => {
  assert.deepEqual(draft(example), {
    simulated: true,
    to: 'SIM-01',
    text: '0001 04000000001 V 10123456 300,00',
  })
  assert.match(draft({ ...example, amount: '10.1' }).text, / 10,10$/)
  for (const amount of ['-1', '1,001', '0', '1.000,00'])
    assert.throws(() => draft({ ...example, amount }))
})
test('Banco Aliado C valida cuenta de ejemplo y rechaza fracciones', () => {
  const fields = {
    ...example,
    sender: 'Banco Aliado C (ejemplo)',
    owner: 'V00000000',
    account: 'CC1',
  }
  assert.deepEqual(draft(fields), {
    simulated: true,
    to: 'SIM-03',
    text: 'PAGO V00000000 CC1 0001 04000000001 V10123456 300',
  })
  assert.throws(() => draft({ ...fields, amount: '10,50' }))
})
