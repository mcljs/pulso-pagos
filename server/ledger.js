import {
  SETTLEMENT_GRACE,
  importIssuer,
  importPublic,
  issue,
  verify,
  requireValid,
  keypair,
  publicId,
  pay,
  request,
  uid,
  check,
} from '../packages/shared/protocol.js'

export const fresh = (keys) => ({
  keys,
  accounts: {},
  receipts: {},
  spent: {},
  merchants: {},
  fund: 1000000,
  fees: 0,
  claims: 0,
  alerts: 0,
})
const initialLimit = 200000
const openingBalance = 500000
export function risk(account) {
  const limit = account.blocked ? 0 : initialLimit
  const feeBps = account.count >= 5 ? 50 : 100
  return { limit, exposure: Math.round((limit * feeBps) / 10000), feeBps }
}

// Only the device holding the wallet key can request a new hold or read its statement.
export async function authorize(body, now = Date.now()) {
  const { wallet, merchant, payments, reserve, at, signature } = body
  return (
    typeof wallet === 'string' &&
    /^B[\w-]{86}$/.test(wallet) &&
    typeof merchant === 'string' &&
    /^[\w-]{16}$/.test(merchant) &&
    Number.isSafeInteger(at) &&
    Math.abs(now - at) <= 120000 &&
    Array.isArray(payments) &&
    payments.length <= 50 &&
    (reserve === null ||
      (Array.isArray(reserve) &&
        reserve.length === 2 &&
        (reserve[0] === null || (typeof reserve[0] === 'string' && /^[\w-]{16}$/.test(reserve[0]))) &&
        Number.isSafeInteger(reserve[1]) &&
        reserve[1] > 0 &&
        reserve[1] <= initialLimit)) &&
    typeof signature === 'string' &&
    /^[\w-]{86}$/.test(signature) &&
    (await check(wallet, ['sync2', wallet, merchant, payments, reserve, at], signature))
  )
}

function accountFor(db, id, now) {
  const account = (db.accounts[id] ??= { count: 0, blocked: false })
  // Migrate the last certificate issued by the previous simulator.
  if (!account.holds) {
    account.holds = {}
    account.balance = openingBalance
    if (account.cert) {
      account.holds[account.cert[1]] = account.cert
      account.balance -= db.spent[account.cert[1]] ?? 0
    }
  }
  for (const c of Object.values(account.holds)) {
    if (now >= c[5] + SETTLEMENT_GRACE || db.spent[c[1]] >= c[3]) delete account.holds[c[1]]
  }
  return account
}
function funds(db, account, now) {
  let held = 0,
    closing = 0,
    releaseAt = null
  for (const c of Object.values(account.holds)) {
    const amount = c[3] - (db.spent[c[1]] ?? 0)
    held += amount
    if (now >= c[5]) {
      closing += amount
      releaseAt = Math.min(releaseAt ?? Infinity, c[5] + SETTLEMENT_GRACE)
    }
  }
  return { balance: account.balance, available: account.balance - held, held, closing, releaseAt }
}
async function reserveFunds(db, wallet, account, [previous, cents], now) {
  // Compare against the last certificate, even after expiry. Retrying a lost
  // response or racing another tab cannot reserve a second amount.
  if ((account.cert?.[1] ?? null) !== previous) return 'La reserva cambió. Revisa el saldo actualizado.'
  if (account.blocked) return 'La billetera está bloqueada.'
  if (account.cert && now < account.cert[5] && account.holds[account.cert[1]])
    return 'Ya tienes una reserva activa.'
  if (
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    cents > initialLimit ||
    cents > funds(db, account, now).available
  )
    return 'Saldo insuficiente o monto fuera del límite.'
  account.cert = await issue(await importIssuer(db.keys.private), wallet, cents, now)
  account.holds[account.cert[1]] = account.cert
  return null
}
function merchantFor(db, id) {
  db.merchants ??= {}
  return (db.merchants[id] ??= { credited: 0, fees: 0, count: 0 })
}
export async function settle(db, payment, now = Date.now()) {
  await verify(payment, db.keys.public, null, now)
  const [, q, cert] = payment
  const [, nonce, merchant, , cents] = q
  const existing = db.receipts[nonce]
  if (existing) {
    requireValid(
      existing.body === JSON.stringify(payment.slice(0, 4)),
      'Cobro ya utilizado por otro pago.',
    )
    return existing.status
  }
  const account = accountFor(db, cert[2], now)
  const total = (db.spent[cert[1]] ?? 0) + cents
  let status = 'settled',
    fee = 0
  if (now >= cert[5] + SETTLEMENT_GRACE) {
    status = 'rejected'
  } else if (total > cert[3] || account.blocked) {
    account.blocked = true
    db.alerts++
    status = 'review'
    if (db.fund >= cents) {
      db.fund -= cents
      db.claims += cents
      status = 'covered'
    }
  } else {
    requireValid(account.holds[cert[1]] && account.balance >= cents, 'Reserva no registrada.')
    db.spent[cert[1]] = total
    account.balance -= cents
    fee = Math.round((cents * risk(account).feeBps) / 10000)
    db.fund += fee
    db.fees += fee
    account.count++
  }
  const credited = status === 'settled' || status === 'covered' ? cents - fee : 0
  if (credited) {
    const shop = merchantFor(db, merchant)
    shop.credited += credited
    shop.fees += fee
    shop.count++
  }
  db.receipts[nonce] = { body: JSON.stringify(payment.slice(0, 4)), status, fee, credited, at: now }
  return status
}
export async function sync(db, { wallet, merchant, payments, reserve }, now = Date.now()) {
  requireValid(typeof wallet === 'string' && /^B[\w-]{86}$/.test(wallet), 'Dispositivo inválido.')
  await importPublic(wallet)
  requireValid(Array.isArray(payments) && payments.length <= 50, 'Lote inválido.')
  const account = accountFor(db, wallet, now)
  if (merchant) {
    requireValid(typeof merchant === 'string' && /^[\w-]{16}$/.test(merchant), 'Comercio inválido.')
    const shop = merchantFor(db, merchant)
    requireValid(
      (!shop.owner || shop.owner === wallet) && (!account.merchant || account.merchant === merchant),
      'Comercio registrado.',
    )
    shop.owner = wallet
    account.merchant = merchant
  }
  const results = {},
    details = {}
  for (const payment of payments) {
    const key = payment?.[1]?.[1]
    requireValid(
      typeof key === 'string' && /^[\w-]{16}$/.test(key) && !Object.hasOwn(results, key),
      'Identificador inválido o repetido.',
    )
    try {
      results[key] = await settle(db, payment, now)
      const { fee, credited, at } = db.receipts[key]
      if (at) details[key] = { fee, credited, at }
    } catch {
      results[key] = 'rejected'
    }
  }
  accountFor(db, wallet, now)
  const reserveError = reserve ? await reserveFunds(db, wallet, account, reserve, now) : null
  const shop = merchant && db.merchants[merchant]
  return {
    issuer: db.keys.public,
    cert: account.cert ?? null,
    blocked: account.blocked,
    results,
    details,
    reserveError,
    funds: {
      ...funds(db, account, now),
      credited: shop?.credited ?? 0,
      fees: shop?.fees ?? 0,
      sales: shop?.count ?? 0,
    },
    stats: {
      settled: Object.values(db.receipts).filter((r) => r.status === 'settled').length,
      alerts: db.alerts,
      fund: db.fund,
      fees: db.fees,
      claims: db.claims,
      target: Object.values(db.accounts).reduce((sum, a) => sum + risk(a).exposure, 0),
      ...risk(account),
    },
  }
}
export async function scenario() {
  const bank = await keypair(true),
    buyer = await keypair()
  const db = fresh({
    public: await publicId(bank.publicKey),
    private: await crypto.subtle.exportKey('jwk', bank.privateKey),
  })
  const wallet = await publicId(buyer.publicKey)
  const { cert } = await sync(db, { wallet, payments: [], reserve: [null, initialLimit] })
  const outcomes = []
  for (const [name, cents] of [
    ['Café', 150000],
    ['Abasto', 80000],
  ]) {
    const q = request(uid(), name, cents)
    const p = await pay(buyer.privateKey, cert, q)
    await verify(p, db.keys.public, q)
    outcomes.push(await settle(db, p))
  }
  return { outcomes, blocked: db.accounts[wallet].blocked, claims: db.claims, fund: db.fund }
}
