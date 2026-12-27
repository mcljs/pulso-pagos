import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

// Catálogo ilustrativo de entidades aliadas de ejemplo y directorio experimental de Llaves Pulso.
// Ninguna entidad aquí listada representa afiliación bancaria real.

export const EXAMPLE_BANKS = [
  { code: '0001', name: 'Banco Aliado A (ejemplo)', short: 'Aliado A', sms: 'SIM-01' },
  { code: '0002', name: 'Banco Aliado B (ejemplo)', short: 'Aliado B', sms: 'SIM-02' },
  { code: '0003', name: 'Banco Aliado C (ejemplo)', short: 'Aliado C', sms: 'SIM-03' },
  { code: '0004', name: 'Entidad Financiera D (ejemplo)', short: 'Entidad D', sms: null },
]

export const VENEZUELAN_BANKS = EXAMPLE_BANKS

const bankIndex = new Map(EXAMPLE_BANKS.map((b) => [b.code, b]))

export function findBank(code) {
  return bankIndex.get(String(code ?? '').trim()) ?? null
}

export function normalizeKey(raw) {
  const clean = String(raw ?? '').trim().toLowerCase()
  if (!clean) throw new Error('Indica una llave Pulso de ejemplo (alias, teléfono de prueba o correo).')
  if (clean.startsWith('@')) {
    if (!/^@[a-z0-9._-]{3,24}$/.test(clean)) {
      throw new Error('El alias debe tener entre 3 y 24 caracteres alfanuméricos después de @.')
    }
    return { key: clean, type: 'alias' }
  }
  const digits = clean.replace(/[\s-]/g, '')
  if (/^04\d{9}$/.test(digits)) return { key: digits, type: 'phone' }
  if (/^[vej]\d{5,10}$/i.test(digits)) return { key: digits.toUpperCase(), type: 'document' }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) && clean.length <= 64) {
    return { key: clean, type: 'email' }
  }
  throw new Error(
    'Formato de llave no reconocido. Usa @alias, teléfono de ejemplo (04000000000), documento (V00000000) o correo.',
  )
}

export function maskHolder(name) {
  return String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word.length <= 2) return word[0] + '*'
      return word[0] + '*'.repeat(Math.min(4, word.length - 2)) + word.at(-1)
    })
    .join(' ')
}

export function maskPhone(phone) {
  return phone.slice(0, 4) + '••••' + phone.slice(-3)
}

export function maskDocument(documentType, documentId) {
  return `${documentType}-•••${documentId.slice(-3)}`
}

const initialEntries = [
  {
    key: '@cafe-ejemplo',
    type: 'alias',
    holder: 'Café Ávila (Ejemplo)',
    bankCode: '0001',
    phone: '04000000001',
    documentType: 'J',
    documentId: '000000001',
    channels: ['qr_offline', 'audio_ggwave', 'sms_simulado'],
    portabilityCount: 0,
    updatedAt: '2026-12-27T00:00:00.000Z',
  },
  {
    key: '@comercio-demo',
    type: 'alias',
    holder: 'Comercio Demo Central',
    bankCode: '0002',
    phone: '04000000002',
    documentType: 'J',
    documentId: '000000002',
    channels: ['qr_offline', 'audio_ggwave', 'sms_simulado'],
    portabilityCount: 1,
    updatedAt: '2026-12-27T00:00:00.000Z',
  },
  {
    key: '@abasto-ejemplo',
    type: 'alias',
    holder: 'Abasto Piloto Ejemplo',
    bankCode: '0003',
    phone: '04000000003',
    documentType: 'J',
    documentId: '000000003',
    channels: ['qr_offline', 'audio_ggwave', 'sms_simulado'],
    portabilityCount: 0,
    updatedAt: '2026-12-27T00:00:00.000Z',
  },
]

const DIRECTORY_FILE = '.data/directory.json'
const persistLocally = () =>
  !process.env.VERCEL && process.env.PULSO_TEST !== '1' && !process.env.NODE_TEST_CONTEXT

function loadDirectory() {
  const map = new Map(initialEntries.map((entry) => [entry.key, { ...entry }]))
  if (persistLocally() && existsSync(DIRECTORY_FILE)) {
    try {
      const saved = JSON.parse(readFileSync(DIRECTORY_FILE, 'utf8'))
      if (Array.isArray(saved)) {
        for (const item of saved) {
          if (item?.key && findBank(item.bankCode)) map.set(item.key, item)
        }
      }
    } catch {
      // Ignore corrupt local cache and fall back to seed entries.
    }
  }
  return map
}

function saveDirectory(map) {
  if (!persistLocally()) return
  try {
    mkdirSync('.data', { recursive: true })
    writeFileSync(DIRECTORY_FILE + '.next', JSON.stringify([...map.values()], null, 2), {
      mode: 0o600,
    })
    renameSync(DIRECTORY_FILE + '.next', DIRECTORY_FILE)
  } catch {
    // Ignore read-only filesystem errors.
  }
}

const directory = loadDirectory()

export function publicView(entry, { includeRouting = false } = {}) {
  const bank = findBank(entry.bankCode)
  const base = {
    key: entry.key,
    keyType: entry.type,
    holderMasked: maskHolder(entry.holder),
    bank: {
      code: entry.bankCode,
      name: bank?.name ?? entry.bankCode,
      short: bank?.short ?? entry.bankCode,
      smsShortcode: bank?.sms ?? null,
    },
    phoneMasked: maskPhone(entry.phone),
    documentMasked: maskDocument(entry.documentType, entry.documentId),
    channels: entry.channels,
    portabilityCount: entry.portabilityCount,
    updatedAt: entry.updatedAt,
    verifiedDirectory: true,
    sandboxNotice: 'Directorio experimental de demostración con datos sintéticos. Sin dinero real.',
  }
  if (!includeRouting) return base
  return {
    ...base,
    routing: {
      bank: entry.bankCode,
      phone: entry.phone,
      documentType: entry.documentType,
      documentId: entry.documentId,
    },
  }
}

export function resolveKey(rawKey) {
  const { key } = normalizeKey(rawKey)
  const entry = directory.get(key)
  if (!entry) return null
  return publicView(entry)
}

export function resolveKeyRouting(rawKey) {
  const { key } = normalizeKey(rawKey)
  const entry = directory.get(key)
  if (!entry) return null
  return publicView(entry, { includeRouting: true })
}

export function listKeys() {
  return [...directory.values()].map((entry) => publicView(entry))
}

export function registerOrPortKey({ key: rawKey, holder, bankCode, phone, documentType, documentId }) {
  const { key, type } = normalizeKey(rawKey)
  const bank = findBank(bankCode)
  if (!bank) throw new Error('Código de banco de ejemplo inválido. Consulta pulso_list_banks.')
  const cleanHolder = String(holder ?? '').trim()
  if (!/^[\p{L}\p{M}\d .&'_-]{2,40}$/u.test(cleanHolder)) {
    throw new Error('El nombre del titular debe tener entre 2 y 40 caracteres válidos.')
  }
  const cleanPhone = String(phone ?? '').replace(/[\s-]/g, '')
  if (!/^04\d{9}$/.test(cleanPhone)) {
    throw new Error('El teléfono de ejemplo debe tener 11 dígitos y comenzar por 04.')
  }
  const cleanDocType = String(documentType ?? '').trim().toUpperCase()
  const cleanDocId = String(documentId ?? '').replace(/\D/g, '')
  if (!['V', 'E', 'J'].includes(cleanDocType) || !/^\d{5,10}$/.test(cleanDocId)) {
    throw new Error('Documento de ejemplo inválido. Usa V, E o J y entre 5 y 10 dígitos.')
  }

  const prev = directory.get(key)
  const ported = Boolean(prev && prev.bankCode !== bank.code)
  const entry = {
    key,
    type,
    holder: cleanHolder,
    bankCode: bank.code,
    phone: cleanPhone,
    documentType: cleanDocType,
    documentId: cleanDocId,
    channels: ['qr_offline', 'audio_ggwave', 'sms_simulado'],
    portabilityCount: prev ? prev.portabilityCount + (ported ? 1 : 0) : 0,
    updatedAt: new Date().toISOString(),
  }
  directory.set(key, entry)
  saveDirectory(directory)
  return {
    action: prev ? (ported ? 'ported' : 'updated') : 'registered',
    previousBankCode: prev?.bankCode ?? null,
    entry: publicView(entry),
  }
}
