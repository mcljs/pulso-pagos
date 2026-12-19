import * as v from './credit'
const encode = (s: string) => new TextEncoder().encode(s)
const decode = (a: Uint8Array) => new TextDecoder().decode(a)
const from64 = (s: string) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const to64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

// Each device already has the previous signed balance. Rebuild the original
// signed object exactly and pass it through the same verifier as the QR.
export function soundNote(n: v.Note) {
  if (n.delta >= 0) throw Error('Primero registra el anticipo por QR.')
  const data = new Uint8Array(102)
  data[0] = n.kind === 'cobro1' ? 0x53 : 0x54
  data[1] = n.mode === 'ensayo' ? 0 : 1
  data.set(encode(n.shop.slice(-12)), 2)
  data.set(from64(n.nonce), 14)
  const view = new DataView(data.buffer)
  view.setUint32(26, -n.delta)
  view.setFloat64(30, n.time)
  data.set(from64(n.sig), 38)
  return data
}
export function recoverNote(book: v.Book, bytes: Uint8Array, kind: v.Note['kind']) {
  if (bytes.length !== 102 || bytes[0] !== (kind === 'cobro1' ? 0x53 : 0x54) || bytes[1] > 1)
    throw Error('Se esperaba otro tipo de señal.')
  const mode = bytes[1] === 0 ? 'ensayo' : 'anticipo'
  const suffix = decode(bytes.slice(2, 14))
  const prev = book.receipts.find((n) => n.shop.endsWith(suffix) && n.mode === mode)
  if (!prev) throw Error('Primero escanea el saldo inicial de esta caja.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const amount = view.getUint32(26)
  const nonce = to64(bytes.slice(14, 26))
  if (
    kind === 'saldo1' &&
    (!book.pending ||
      book.pending.order.nonce !== nonce ||
      book.pending.order.delta !== -amount ||
      !v.sameAccount(prev, book.pending.order))
  )
    throw Error('El recibo no coincide con tu compra pendiente.')
  return JSON.stringify({
    kind,
    shop: prev.shop,
    buyer: book.id,
    name: prev.name,
    mode,
    version: prev.version + 1,
    balance: prev.balance - amount,
    delta: -amount,
    nonce,
    time: view.getFloat64(30),
    sig: to64(bytes.slice(38)),
  })
}
export function soundApproval(a: v.Approval) {
  return Uint8Array.of(0x55, ...from64(a[1]), ...from64(a[2]))
}
export function recoverApproval(bytes: Uint8Array) {
  if (bytes.length !== 77 || bytes[0] !== 0x55) throw Error('Se esperaba la autorización del cliente.')
  return JSON.stringify(['acepto1', to64(bytes.slice(1, 13)), to64(bytes.slice(13))])
}
