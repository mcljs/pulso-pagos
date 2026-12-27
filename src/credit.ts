import { openDB, type DBSchema } from 'idb'
import {
  check,
  importPublic,
  keypair,
  parse,
  publicId,
  sign,
  TTL,
  uid,
} from '../packages/shared/protocol.js'

export type Mode = 'ensayo' | 'anticipo'
export const receivers = [
  'Banco Aliado A (ejemplo)',
  'Banco Aliado B (ejemplo)',
  'Banco Aliado C (ejemplo)',
] as const
export type MobileCredit = { bank: (typeof receivers)[number]; reference: string; date: string }
const caracasDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Caracas' })
export function localDate() {
  return caracasDate.format(new Date())
}
function validCredit(c: MobileCredit) {
  return (
    receivers.includes(c.bank) &&
    /^\d{6,24}$/.test(c.reference) &&
    !/^0+$/.test(c.reference) &&
    /^\d{4}-\d{2}-\d{2}$/.test(c.date) &&
    c.date <= localDate() &&
    Number.isFinite(Date.parse(c.date)) &&
    new Date(c.date).toISOString().slice(0, 10) === c.date
  )
}
type Fields = {
  funding?: { bank: MobileCredit['bank']; last4: string; date: string }
  kind: 'saldo1' | 'cobro1'
  shop: string
  buyer: string
  name: string
  mode: Mode
  version: number
  balance: number
  delta: number
  nonce: string
  time: number
}
export type Note = Fields & { sig: string }
export type Approval = ['acepto1', string, string]
type RecordEntry = { mobile?: MobileCredit; note: Note; order?: Note; approval?: Approval }
export type Book = {
  id: string
  key: CryptoKey
  sales: RecordEntry[]
  receipts: Note[]
  order?: Note
  pending?: { order: Note; approval: Approval }
}
interface Schema extends DBSchema {
  books: { key: string; value: Book }
}
function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
export async function freshBook(): Promise<Book> {
  const keys = await keypair()
  return { id: await publicId(keys.publicKey), key: keys.privateKey, sales: [], receipts: [] }
}
const database = () =>
  openDB<Schema>('pulso-vales', 1, {
    upgrade(db) {
      db.createObjectStore('books')
    },
  })
let connection: ReturnType<typeof database> | undefined
// Only synchronous state transitions inside this transaction. All signatures are
// computed before locking, then the exact order and ledger version are rechecked.
export async function commit(change?: (book: Book) => void): Promise<Book> {
  const db = await (connection ??= database())
  const existing = await db.get('books', 'local')
  if (existing && !change) return existing
  const candidate = existing ? undefined : await freshBook()
  const tx = db.transaction('books', 'readwrite')
  const book = (await tx.store.get('local')) ?? candidate
  ensure(book, 'Vuelve a abrir la caja.')
  change?.(book)
  await tx.store.put(book, 'local')
  await tx.done
  return book
}
export const shortId = (id: string) => id.slice(-8)
export const card = (book: Book) => ['cliente1', book.id]
export async function readCard(text: string) {
  const value = parse(text)
  ensure(
    Array.isArray(value) &&
      value.length === 2 &&
      value[0] === 'cliente1' &&
      typeof value[1] === 'string' &&
      value[1].length === 87,
    'Escanea el QR del cliente.',
  )
  try {
    const canonical = await publicId(await importPublic(value[1]))
    ensure(canonical === value[1], 'Identificador inválido.')
    return canonical
  } catch {
    throw Error('QR de cliente inválido.')
  }
}
export const sameAccount = (a: Note, b: Note) =>
  a.shop === b.shop && a.buyer === b.buyer && a.mode === b.mode
export function latest(notes: Note[]) {
  return notes.filter((note, index) => notes.findIndex((n) => sameAccount(note, n)) === index)
}
const validName = (name: string) =>
  typeof name === 'string' && /^[\p{L}\p{M}\d .&'_-]{1,30}$/u.test(name) && !!name.trim()
const validAmount = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 999999
const seal = async (b: Book, fields: Fields): Promise<Note> => ({
  ...fields,
  sig: await sign(b.key, fields),
})
function timely(order: Note) {
  const now = Date.now()
  ensure(
    order.time <= now + 60000 && now < order.time + TTL,
    'Cobro vencido o reloj incorrecto. La caja debe cancelar y generar otro QR.',
  )
}
async function verifyNote(book: Book, text: string, kind: Fields['kind']) {
  const note = parse(text) as Note
  ensure(
    note?.kind === kind,
    kind === 'saldo1' ? 'Escanea el saldo o recibo de la caja.' : 'Escanea el cobro de la caja.',
  )
  const { sig, ...data } = note
  ensure(data.buyer === book.id, 'Este QR pertenece a otro cliente.')
  ensure(
    typeof data.shop === 'string' &&
      data.shop.length === 87 &&
      validName(data.name) &&
      (data.mode === 'ensayo' || data.mode === 'anticipo') &&
      Number.isSafeInteger(data.version) &&
      data.version > 0 &&
      Number.isSafeInteger(data.balance) &&
      data.balance >= 0 &&
      validAmount(Math.abs(data.delta)) &&
      typeof data.nonce === 'string' &&
      /^[A-Za-z0-9_-]{16}$/.test(data.nonce) &&
      Number.isSafeInteger(data.time) &&
      (!('funding' in data) ||
        (data.funding &&
          data.kind === 'saldo1' &&
          data.delta > 0 &&
          data.mode === 'anticipo' &&
          receivers.includes(data.funding.bank) &&
          /^\d{4}$/.test(data.funding.last4) &&
          typeof data.funding.date === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(data.funding.date))) &&
      typeof sig === 'string' &&
      (await check(data.shop, data, sig)),
    'Datos o firma de caja inválidos.',
  )
  return note
}
export async function deposit(
  book: Book,
  buyer: string,
  name: string,
  amount: number,
  mode: Mode,
  mobile?: MobileCredit,
) {
  if (mobile)
    ensure(
      mode === 'anticipo' && validCredit(mobile),
      'Revisa el banco receptor, la fecha y la referencia completa de 6 a 24 dígitos.',
    )
  ensure(buyer !== book.id, 'Usa otro equipo como cliente.')
  ensure(validName(name), 'Escribe un nombre de comercio de hasta 30 caracteres.')
  ensure(validAmount(amount), 'Ingresa entre Bs 0,01 y Bs 9.999,99.')
  const previous = book.sales.find((r) => r.note.buyer === buyer && r.note.mode === mode)?.note
  return seal(book, {
    kind: 'saldo1',
    ...(mobile
      ? { funding: { bank: mobile.bank, last4: mobile.reference.slice(-4), date: mobile.date } }
      : {}),
    shop: book.id,
    buyer,
    name: previous?.name ?? name,
    mode,
    version: (previous?.version ?? 0) + 1,
    balance: (previous?.balance ?? 0) + amount,
    delta: amount,
    nonce: uid(),
    time: Date.now(),
  })
}
export function register(book: Book, note: Note, mobile?: MobileCredit) {
  ensure(!!note.funding === !!mobile, 'Falta la referencia del anticipo.')
  if (mobile) {
    ensure(
      note.mode === 'anticipo' &&
        validCredit(mobile) &&
        note.funding?.bank === mobile.bank &&
        note.funding.date === mobile.date &&
        note.funding.last4 === mobile.reference.slice(-4),
      'Los datos del anticipo cambiaron.',
    )
    const key = mobile.reference.replace(/^0+/, '')
    ensure(
      !book.sales.some(
        (r) => r.mobile?.bank === mobile.bank && r.mobile.reference.replace(/^0+/, '') === key,
      ),
      'La caja ya registró esa referencia de Pago Móvil. No se sumó saldo.',
    )
  }
  const previous = book.sales.find((r) => sameAccount(r.note, note))?.note
  ensure(
    !book.order && book.id === note.shop && note.version === (previous?.version ?? 0) + 1,
    'La caja cambió. Revisa el saldo antes de continuar.',
  )
  book.sales.unshift({ note, mobile })
}
export async function receiveNote(book: Book, text: string) {
  return verifyNote(book, text, 'saldo1')
}
export function saveNote(book: Book, note: Note) {
  const previous = book.receipts.find((n) => sameAccount(n, note))
  ensure(
    note.buyer === book.id && (!previous || previous.version < note.version),
    'Saldo anterior o recibo ya guardado.',
  )
  if (
    book.pending &&
    sameAccount(book.pending.order, note) &&
    note.version >= book.pending.order.version
  )
    delete book.pending
  book.receipts.unshift(note)
}
export async function invoice(book: Book, previous: Note, amount: number) {
  ensure(validAmount(amount), 'Ingresa entre Bs 0,01 y Bs 9.999,99.')
  ensure(amount <= previous.balance, 'Saldo insuficiente en este vale.')
  const { buyer, name, mode, balance, version } = previous
  return seal(book, {
    kind: 'cobro1',
    shop: book.id,
    buyer,
    name,
    mode,
    version: version + 1,
    balance: balance - amount,
    delta: -amount,
    nonce: uid(),
    time: Date.now(),
  })
}
function checkBalance(note: Note | undefined, order: Note) {
  ensure(
    note &&
      order.delta < 0 &&
      note.name === order.name &&
      note.version + 1 === order.version &&
      note.balance + order.delta === order.balance &&
      order.balance >= 0,
    'Primero lee el último saldo firmado de esta caja.',
  )
}
export function openOrder(book: Book, order: Note) {
  ensure(!book.order && book.id === order.shop, 'Revisa el cobro que está abierto.')
  checkBalance(book.sales.find((r) => sameAccount(r.note, order))?.note, order)
  book.order = order
}
export async function readOrder(book: Book, text: string) {
  const order = await verifyNote(book, text, 'cobro1')
  timely(order)
  checkBalance(
    book.receipts.find((n) => sameAccount(n, order)),
    order,
  )
  return order
}
export async function approve(book: Book, order: Note): Promise<Approval> {
  timely(order)
  return ['acepto1', order.nonce, await sign(book.key, ['acepto1', order])]
}
export function remember(book: Book, order: Note, approval: Approval) {
  checkBalance(
    book.receipts.find((n) => sameAccount(n, order)),
    order,
  )
  ensure(!book.pending || book.pending.order.nonce === order.nonce, 'Revisa la autorización pendiente.')
  book.pending = { order, approval }
}
export async function redeem(book: Book, order: Note, text: string): Promise<RecordEntry> {
  const approval = parse(text) as Approval
  ensure(
    Array.isArray(approval) &&
      approval.length === 3 &&
      approval[0] === 'acepto1' &&
      approval[1] === order.nonce,
    'La autorización corresponde a otro cobro o ya se usó.',
  )
  timely(order)
  ensure(
    typeof approval[2] === 'string' && (await check(order.buyer, ['acepto1', order], approval[2])),
    'La firma del cliente no es válida.',
  )
  const { sig: _, ...fields } = order
  const note = await seal(book, { ...fields, kind: 'saldo1', time: Date.now() })
  return { note, order, approval }
}
export function closeOrder(book: Book, entry: RecordEntry) {
  const { order, note } = entry
  ensure(
    order && book.id === order.shop && book.order?.sig === order.sig,
    'Cobro cancelado o ya pagado.',
  )
  timely(order)
  checkBalance(book.sales.find((r) => sameAccount(r.note, order))?.note, order)
  book.sales.unshift(entry)
  delete book.order
  return note
}
