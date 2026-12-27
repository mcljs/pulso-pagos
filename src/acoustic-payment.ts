import { openDB, type DBSchema } from 'idb'
import { draft } from '../packages/shared/sms.js'
import { money } from './format'

export const banks = {
  '0001': 'Banco Aliado A (ejemplo)',
  '0002': 'Banco Aliado B (ejemplo)',
  '0003': 'Banco Aliado C (ejemplo)',
}
const encoder = new TextEncoder()
const domain = encoder.encode('Pulso/PagoDiferido/v1')
const curve = { name: 'ECDH', namedCurve: 'P-256' }
export type Peer = { packet: Uint8Array; code: string }
export type Pair = Peer & { key: CryptoKey }
export type Request = { text: string; code: string; id: string; at: number; opened: boolean }
const idOf = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
async function digest(packet: Uint8Array) {
  return idOf(new Uint8Array(await crypto.subtle.digest('SHA-256', packet.slice())))
}
async function identify(packet: Uint8Array) {
  return { packet, code: (await digest(packet)).slice(0, 8).toUpperCase() }
}
async function keyPair() {
  return crypto.subtle.generateKey(curve, false, ['deriveKey'])
}
async function publicBytes(keys: CryptoKeyPair) {
  return new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))
}
export async function pair(): Promise<Pair> {
  const keys = await keyPair()
  const packet = Uint8Array.of(0x51, ...(await publicBytes(keys)))
  return { ...(await identify(packet)), key: keys.privateKey }
}
async function importPeer(raw: Uint8Array) {
  try {
    return await crypto.subtle.importKey('raw', raw.slice(), curve, false, [])
  } catch {
    throw Error('Señal de enlace inválida.')
  }
}
export async function readPeer(packet: Uint8Array): Promise<Peer> {
  if (packet.length !== 66 || packet[0] !== 0x51)
    throw Error('Se esperaba el sonido de enlace del cliente.')
  await importPeer(packet.slice(1))
  return identify(packet)
}
async function derive(key: CryptoKey, raw: Uint8Array) {
  const peer = await importPeer(raw)
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: peer },
    key,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export function validate(text: string) {
  const [bank, phone, documentType, documentId, amount] = text.split(' ')
  if (
    !Object.hasOwn(banks, bank) ||
    !money(amount ?? '') ||
    draft({
      sender: 'Banco Aliado A (ejemplo)',
      bank,
      phone,
      documentType,
      documentId,
      amount,
      account: '',
      owner: '',
    }).text !== text
  )
    throw Error('Datos de cobro de ejemplo inválidos.')
  return { bank: bank as keyof typeof banks, phone, documentType, documentId, amount }
}
export async function encryptCharge(peer: Peer, text: string) {
  validate(text)
  const keys = await keyPair()
  const key = await derive(keys.privateKey, peer.packet.slice(1))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const bytes = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: domain },
    key,
    encoder.encode(text),
  )
  return identify(Uint8Array.of(0x52, ...(await publicBytes(keys)), ...iv, ...new Uint8Array(bytes)))
}
export async function decryptCharge(pair: Pair, packet: Uint8Array): Promise<Request> {
  if (packet[0] !== 0x52 || packet.length < 100 || packet.length > 140)
    throw Error('Se esperaba el cobro del comercio.')
  const key = await derive(pair.key, packet.slice(1, 66))
  const bytes = await crypto.subtle
    .decrypt(
      { name: 'AES-GCM', iv: packet.slice(66, 78), additionalData: domain },
      key,
      packet.slice(78),
    )
    .catch(() => {
      throw Error('El cobro no corresponde a este enlace o llegó dañado.')
    })
  const text = new TextDecoder().decode(bytes)
  validate(text)
  const id = await digest(packet)
  return { text, id, code: id.slice(0, 8).toUpperCase(), at: Date.now(), opened: false }
}
interface Schema extends DBSchema {
  requests: { key: string; value: Request }
}
const open = () =>
  openDB<Schema>('pulso-sonido', 1, {
    upgrade(db) {
      db.createObjectStore('requests')
    },
  })
let db: ReturnType<typeof open> | undefined
const database = () => (db ??= open())
export async function pending() {
  const saved = await (await database()).get('requests', 'pending')
  if (saved) validate(saved.text)
  return saved
}
export async function changeRequest(req: Request, action: 'save' | 'open' | 'clear') {
  const tx = (await database()).transaction('requests', 'readwrite')
  const existing = await tx.store.get('pending')
  if (
    action === 'save'
      ? !!existing
      : existing?.id !== req.id || existing.text !== req.text || existing.opened !== req.opened
  )
    throw Error('La solicitud cambió en otra pestaña. Vuelve a abrir Pulso.')
  if (action === 'clear') await tx.store.delete('pending')
  else {
    if (action === 'open' && existing?.opened)
      throw Error('Ya se registró esta simulación. Revisa tu historial local.')
    validate(req.text)
    await tx.store.put({ ...req, opened: action === 'open' }, 'pending')
  }
  await tx.done
}
