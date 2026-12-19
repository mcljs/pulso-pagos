import test from 'node:test'
import assert from 'node:assert/strict'
import { keypair, publicId, sign, uid, request, pay, DAY } from '../packages/shared/protocol.js'
import { fresh, sync, authorize } from '../server/ledger.js'
const now = 1800000000000
async function fixture() {
  const issuer = await keypair(true)
  const db = fresh({
    public: await publicId(issuer.publicKey),
    private: await crypto.subtle.exportKey('jwk', issuer.privateKey),
  })
  const buyer = await keypair()
  const wallet = await publicId(buyer.publicKey)
  const merchant = uid()
  const shop = { wallet: await publicId((await keypair()).publicKey), merchant, payments: [] }
  const order = (cert, amount, time = now) =>
    pay(buyer.privateKey, cert, request(merchant, 'Panadería', amount, time), time)
  const update = (reserve = null, time = now, payments = []) =>
    sync(db, { wallet, payments, reserve }, time)
  return { db, buyer, wallet, shop, order, update }
}

test('se requiere autorización del dispositivo vinculada a la reserva, la caja, el lote y la hora', async () => {
  const { buyer, wallet } = await fixture()
  const merchant = uid()
  const reserve = [null, 50000]
  const signature = await sign(buyer.privateKey, ['sync2', wallet, merchant, [], reserve, now])
  const body = { wallet, merchant, reserve, signature, payments: [], at: now }
  assert.ok(await authorize(body, now))
  for (const change of [
    { reserve: [null, 1000] },
    { merchant: uid() },
    { payments: [[]] },
    { signature: '' },
    { at: now + 1 },
  ])
    assert.equal(await authorize({ ...body, ...change }, now), false)
  assert.equal(await authorize(body, now + 120001), false)
})
test('sin reserva automática, reintentos idempotentes, límite de fondos y sin recarga al gastar', async () => {
  const { update, order } = await fixture()
  const start = await update()
  assert.equal(start.cert, null)
  assert.equal(start.funds.available, 500000)
  for (const cents of [0, 1.5, -10, 200001]) assert.ok((await update([null, cents])).reserveError)
  const first = await update([null, 200000])
  assert.equal(first.funds.available, 300000)
  assert.equal(first.funds.held, 200000)
  const retry = await update([null, 200000])
  assert.deepEqual(retry.cert, first.cert)
  assert.ok(retry.reserveError)
  assert.ok((await update([first.cert[1], 100])).reserveError)
  const spent = await update(null, now, [await order(first.cert, 200000)])
  assert.equal(spent.funds.held, 0)
  assert.equal(spent.funds.balance, 300000)
  assert.deepEqual(spent.cert, first.cert)
  const second = await update([first.cert[1], 200000])
  assert.ok((await update([first.cert[1], 200000])).reserveError)
  await update(null, now, [await order(second.cert, 200000)])
  assert.ok((await update([second.cert[1], 100001])).reserveError)
  const final = await update([second.cert[1], 100000])
  const exhausted = await update(null, now, [await order(final.cert, 100000)])
  assert.equal(exhausted.funds.balance, 0)
  assert.ok((await update([final.cert[1], 1])).reserveError)
})
test('la caja cobra una vez, el débito equivale al abono más la comisión', async () => {
  const { db, shop, update, order } = await fixture()
  const { cert } = await update([null, 50000])
  const payment = await order(cert, 12500)
  const first = await sync(db, { ...shop, payments: [payment] }, now)
  const buyer = await update(null, now + 1, [payment])
  const retry = await sync(db, { ...shop, payments: [payment] }, now + DAY * 4)
  assert.deepEqual(first.details, retry.details)
  assert.equal(buyer.funds.balance, 487500)
  assert.equal(buyer.funds.available, 450000)
  assert.equal(buyer.funds.held, 37500)
  assert.equal(retry.funds.sales, 1)
  assert.equal(retry.funds.credited, 12375)
  assert.equal(retry.funds.fees, 125)
  assert.equal(retry.funds.credited + db.fees + buyer.funds.balance, 500000)
  await assert.rejects(
    sync(db, { ...shop, wallet: await publicId((await keypair()).publicKey) }, now),
    /registrado/,
  )
})
test('una reserva vencida conserva respaldo para pagos tardíos y libera solo el resto', async () => {
  const { update, order } = await fixture()
  const { cert } = await update([null, 50000])
  const next = await update([cert[1], 100000], now + DAY)
  assert.equal(next.funds.closing, 50000)
  assert.equal(next.funds.releaseAt, now + 3 * DAY)
  assert.equal(next.funds.available, 350000)
  const late = await update(null, now + DAY + 1, [await order(cert, 12500)])
  assert.equal(late.funds.closing, 37500)
  assert.equal(late.funds.held, 137500)
  const tooLate = await order(cert, 500)
  const closed = await update(null, now + 3 * DAY, [tooLate])
  assert.equal(closed.results[tooLate[1][1]], 'rejected')
  assert.equal(closed.funds.balance, 487500)
  assert.equal(closed.funds.available, 387500)
  assert.equal(closed.stats.settled, 1)
  assert.equal((await update(null, now + 4 * DAY)).funds.available, 487500)
})
test('el fondo cubre solo el segundo pago sin duplicar el débito del comprador', async () => {
  const { db, shop, update, order } = await fixture()
  const { cert } = await update([null, 50000])
  const p1 = await order(cert, 40000),
    p2 = await order(cert, 30000)
  const buyer = await update(null, now, [p1, p2])
  assert.equal(buyer.funds.balance, 460000)
  assert.equal(buyer.blocked, true)
  const seller = await sync(db, { ...shop, payments: [p1, p2] }, now)
  assert.equal(seller.funds.credited, 69600)
  assert.equal(seller.stats.claims, 30000)
  assert.equal(seller.stats.fund, 970400)
  assert.equal(seller.funds.credited + seller.stats.fund + buyer.funds.balance, 1500000)
})
