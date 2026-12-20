import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

// Catálogo de bancos venezolanos (códigos SUDEBAN) y directorio de Llaves Pulso
// inspirado en llaves interoperables tipo Bre-B, con enmascaramiento de titular y portabilidad.

export const VENEZUELAN_BANKS = [
  { code: '0102', name: 'Banco de Venezuela', short: 'BDV', sms: '2661' },
  { code: '0104', name: 'Venezolano de Crédito', short: 'BVC', sms: null },
  { code: '0105', name: 'Mercantil Banco', short: 'Mercantil', sms: '24024' },
  { code: '0108', name: 'BBVA Provincial', short: 'Provincial', sms: null },
  { code: '0114', name: 'Bancaribe', short: 'Bancaribe', sms: null },
  { code: '0115', name: 'Banco Exterior', short: 'Exterior', sms: null },
  { code: '0128', name: 'Banco Caroní', short: 'Caroní', sms: null },
  { code: '0134', name: 'Banesco', short: 'Banesco', sms: '2846' },
  { code: '0137', name: 'Banco Sofitasa', short: 'Sofitasa', sms: null },
  { code: '0138', name: 'Banco Plaza', short: 'Plaza', sms: null },
  { code: '0146', name: 'Bangente', short: 'Bangente', sms: null },
  { code: '0151', name: 'BFC Banco Fondo Común', short: 'BFC', sms: null },
  { code: '0156', name: '100% Banco', short: '100% Banco', sms: null },
  { code: '0157', name: 'DelSur', short: 'DelSur', sms: null },
  { code: '0163', name: 'Banco del Tesoro', short: 'Tesoro', sms: null },
  { code: '0166', name: 'Banco Agrícola de Venezuela', short: 'BAV', sms: null },
  { code: '0168', name: 'Bancrecer', short: 'Bancrecer', sms: null },
  { code: '0169', name: 'R4 Banco Microfinanciero', short: 'R4', sms: null },
  { code: '0171', name: 'Banco Activo', short: 'Activo', sms: null },
  { code: '0172', name: 'Bancamiga', short: 'Bancamiga', sms: null },
  { code: '0174', name: 'Banplus', short: 'Banplus', sms: null },
  { code: '0175', name: 'Banco Digital de los Trabajadores', short: 'BDT', sms: null },
  { code: '0177', name: 'BANFANB', short: 'BANFANB', sms: null },
  { code: '0191', name: 'Banco Nacional de Crédito', short: 'BNC', sms: null },
]

const bankIndex = new Map(VENEZUELAN_BANKS.map((b) => [b.code, b]))

export function findBank(code) {
  return bankIndex.get(String(code ?? '').trim()) ?? null
}

export function normalizeKey(raw) {
  const clean = String(raw ?? '').trim().toLowerCase()
  if (!clean) throw new Error('Indica una llave Pulso (alias, teléfono, documento o correo).')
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
    'Formato de llave no reconocido. Usa @alias, teléfono (04141234567), documento (V12345678) o correo.',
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
    key: '@cafeavila',
    type: 'alias',
    holder: 'Café Ávila C.A.',
    bankCode: '0102',
    phone: '04141234567',
    documentType: 'J',
    documentId: '401234567',
    channels: ['qr_offline', 'audio_ggwave', 'pago_movil_sms'],
    portabilityCount: 0,
    updatedAt: '2026-12-19T12:00:00.000Z',
  },
  {
    key: '@areperacentral',
    type: 'alias',
    holder: 'Arepera Central Caracas',
    bankCode: '0134',
    phone: '04241987654',
    documentType: 'J',
    documentId: '309876543',
    channels: ['qr_offline', 'audio_ggwave', 'pago_movil_sms'],
    portabilityCount: 1,
    updatedAt: '2026-12-19T12:00:00.000Z',
  },
  {
    key: '@farmaciabolivar',
    type: 'alias',
    holder: 'Farmacia Bolívar C.A.',
    bankCode: '0105',
    phone: '04127654321',
    documentType: 'J',
    documentId: '501122334',
    channels: ['qr_offline', 'audio_ggwave', 'pago_movil_sms'],
    portabilityCount: 0,
    updatedAt: '2026-12-19T12:00:00.000Z',
  },
  {
    key: '04141234567',
    type: 'phone',
    holder: 'María Elena Rodríguez',
    bankCode: '0191',
    phone: '04141234567',
    documentType: 'V',
    documentId: '18452910',
    channels: ['qr_offline', 'audio_ggwave', 'pago_movil_sms'],
    portabilityCount: 0,
    updatedAt: '2026-12-19T12:00:00.000Z',
  },
]

const DIRECTORY_FILE = '.data/directory.json'
const persistLocally = () => !process.env.VERCEL && process.env.PULSO_TEST !== '1' && !process.env.NODE_TEST_CONTEXT

function loadDirectory() {
  const map = new Map(initialEntries.map((entry) => [entry.key, { ...entry }]))
  if (persistLocally() && existsSync(DIRECTORY_FILE)) {
    try {
      const saved = JSON.parse(readFileSync(DIRECTORY_FILE, 'utf8'))
      if (Array.isArray(saved)) {
        for (const item of saved) {
          if (item?.key && item?.bankCode) map.set(item.key, item)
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
    writeFileSync(DIRECTORY_FILE + '.next', JSON.stringify([...map.values()], null, 2), { mode: 0o600 })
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
    sandboxNotice: 'Directorio demostrativo de Llaves Pulso (sin custodia ni débito real).',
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
  if (!bank) throw new Error('Código de banco venezolano inválido. Consulta pulso_list_banks.')
  const cleanHolder = String(holder ?? '').trim()
  if (!/^[\p{L}\p{M}\d .&'_-]{2,40}$/u.test(cleanHolder)) {
    throw new Error('El nombre del titular debe tener entre 2 y 40 caracteres válidos.')
  }
  const cleanPhone = String(phone ?? '').replace(/[\s-]/g, '')
  if (!/^04\d{9}$/.test(cleanPhone)) {
    throw new Error('El teléfono debe tener 11 dígitos y comenzar por 04.')
  }
  const cleanDocType = String(documentType ?? '').trim().toUpperCase()
  const cleanDocId = String(documentId ?? '').replace(/\D/g, '')
  if (!['V', 'E', 'J'].includes(cleanDocType) || !/^\d{5,10}$/.test(cleanDocId)) {
    throw new Error('Documento inválido. Usa V, E o J y entre 5 y 10 dígitos.')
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
    channels: ['qr_offline', 'audio_ggwave', 'pago_movil_sms'],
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
