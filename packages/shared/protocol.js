// Fixed-order arrays keep the signed fields unambiguous and the QR small.
// Amounts are always integer céntimos.
export const DAY = 86400000
export const SETTLEMENT_GRACE = 2 * DAY
export const TTL = 15 * 60000
const algorithm = { name: 'ECDSA', namedCurve: 'P-256' }
const signature = { name: 'ECDSA', hash: 'SHA-256' }
const pack = (value) => new TextEncoder().encode(JSON.stringify(value))
const encode = (buffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const decode = (value) =>
  Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
export const uid = () => encode(crypto.getRandomValues(new Uint8Array(12)))
export const keypair = (extractable = false) =>
  crypto.subtle.generateKey(algorithm, extractable, ['sign', 'verify'])
export const publicId = async (key) => encode(await crypto.subtle.exportKey('raw', key))
export const importPublic = (id) =>
  crypto.subtle.importKey('raw', decode(id), algorithm, true, ['verify'])
export const importIssuer = (jwk) => crypto.subtle.importKey('jwk', jwk, algorithm, false, ['sign'])
export const sign = async (key, data) => encode(await crypto.subtle.sign(signature, key, pack(data)))
export const check = async (id, data, sig) => {
  try {
    return await crypto.subtle.verify(signature, await importPublic(id), decode(sig), pack(data))
  } catch {
    return false
  }
}
export function requireValid(ok, msg) {
  if (!ok) throw new Error(msg)
}
const id = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{16}$/.test(value)
const amount = (x) => Number.isSafeInteger(x) && x > 0 && x <= 200000
const isSig = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{86}$/.test(s)
const integer = Number.isSafeInteger
const tagged = (a, tag, n) => Array.isArray(a) && a.length === n && a[0] === tag
export function parse(text) {
  try {
    if (typeof text === 'string' && text.length <= 1400) return JSON.parse(text)
  } catch {
    /* invalid QR */
  }
  throw new Error('No es un QR de Pulso.')
}
export function request(merchant, name, cents, now = Date.now()) {
  return validateRequest(['C1', uid(), merchant, name, cents, now], now)
}
export function validateRequest(q, now = Date.now()) {
  requireValid(
    tagged(q, 'C1', 6) &&
      id(q[1]) &&
      id(q[2]) &&
      typeof q[3] === 'string' &&
      /^[\p{L}\p{M}\d .&'_-]{1,30}$/u.test(q[3]) &&
      q[3].trim() &&
      amount(q[4]) &&
      integer(q[5]),
    'El QR de cobro no es válido.',
  )
  requireValid(
    q[5] <= now + 60000 && now < q[5] + TTL,
    'Cobro vencido o reloj incorrecto. Genera un nuevo QR.',
  )
  return q
}
export async function issue(key, wallet, limit, now = Date.now()) {
  const fields = ['B1', uid(), wallet, limit, now, now + DAY]
  return [...fields, await sign(key, fields)]
}
export async function validateCert(cert, issuer, when) {
  requireValid(
    tagged(cert, 'B1', 7) &&
      id(cert[1]) &&
      typeof cert[2] === 'string' &&
      cert[2].length === 87 &&
      amount(cert[3]) &&
      integer(cert[4]) &&
      cert[5] === cert[4] + DAY &&
      isSig(cert[6]) &&
      (await check(issuer, cert.slice(0, 6), cert[6])),
    'Certificado inválido. Revisa que los dos equipos usen el mismo banco de prueba.',
  )
  requireValid(
    when >= cert[4] - 60000 && when < cert[5],
    'Certificado vencido o reloj incorrecto. Conéctate para revisar tu reserva.',
  )
}
export async function pay(key, cert, q, now = Date.now()) {
  const data = ['P1', q, cert, now]
  return [...data, await sign(key, data)]
}
export async function verify(payment, issuer, expected = null, now = Date.now()) {
  requireValid(
    tagged(payment, 'P1', 5) && integer(payment[3]) && isSig(payment[4]),
    'Se necesita el QR firmado del comprador.',
  )
  const [, q, cert, at, sig] = payment
  validateRequest(q, at)
  requireValid(at <= now + 60000, 'Hora del pago incorrecta.')
  if (expected) {
    requireValid(
      JSON.stringify(q) === JSON.stringify(expected),
      'Este pago corresponde a otro cobro. Solicita el QR correcto.',
    )
    validateRequest(q, now)
  }
  // Delayed settlement is allowed for payments signed inside the validity window.
  await validateCert(cert, issuer, at)
  requireValid(q[4] <= cert[3], 'El pago supera el límite certificado.')
  requireValid(
    await check(cert[2], payment.slice(0, 4), sig),
    'Firma de pago inválida. No aceptes este comprobante.',
  )
  return payment
}
