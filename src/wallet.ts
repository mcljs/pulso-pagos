import { openDB, type DBSchema } from 'idb'
import { useSyncExternalStore } from 'react'
import {
  keypair,
  sign,
  publicId,
  uid,
  pay,
  verify,
  request,
  validateCert,
  validateRequest,
  type Payment,
  type Charge,
  type Cert,
} from '../packages/shared/protocol.js'

type Status = 'pending' | 'settled' | 'covered' | 'review' | 'rejected'
type Settlement = { at: number; credited: number; fee: number }
export type Entry = {
  settlement?: Settlement
  payment: Payment
  direction: 'in' | 'out'
  status: Status
  verifiedMs?: number
}
type Report = {
  revision: number
  issuer: string
  cert: Cert | null
  funds: {
    balance: number
    available: number
    held: number
    closing: number
    releaseAt: number | null
    credited: number
    fees: number
    sales: number
  }
  blocked: boolean
  mode: 'temporary' | 'neon' | 'local'
  stats: {
    settled: number
    alerts: number
    fund: number
    fees: number
    claims: number
    target: number
    limit: number
    feeBps: number
  }
}
type Wallet = {
  id: string
  merchant: string
  name: string
  key: CryptoKey
  entries: Entry[]
  reserves: Cert[]
  charge?: Charge
  report?: Report
  lastSync?: number
}
interface Schema extends DBSchema {
  wallet: { key: string; value: Wallet }
}
export type OfflineState = 'checking' | 'ready' | 'needs-reload' | 'unsupported'
let current: Wallet | undefined
let problem = '',
  loading = false,
  online = navigator.onLine,
  installed = false
let offlineState: OfflineState =
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator && isSecureContext
    ? 'checking'
    : 'unsupported'
let paused = localStorage.getItem('pulso-pause') === '1'
function labelForOffline(state: OfflineState) {
  if (state === 'ready') return 'Lista sin internet'
  if (state === 'needs-reload') return 'Recarga con red para guardar'
  if (state === 'unsupported') return 'Sin caché offline en esta ventana'
  return 'Verificando modo sin internet…'
}
let snapshot = {
  current,
  problem,
  loading,
  online,
  installed,
  offlineState,
  offlineLabel: labelForOffline(offlineState),
  paused,
} as {
  current?: Wallet
  problem: string
  loading: boolean
  online: boolean
  installed: boolean
  offlineState: OfflineState
  offlineLabel: string
  paused: boolean
}
const listeners = new Set<() => void>()
const subscribe = (notify: () => void) => {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pulso') : null
function emit() {
  snapshot = {
    current,
    problem,
    loading,
    online,
    installed,
    offlineState,
    offlineLabel: labelForOffline(offlineState),
    paused,
  }
  listeners.forEach((fn) => fn())
}
export const useWallet = () => useSyncExternalStore(subscribe, () => snapshot)
const database = () =>
  openDB<Schema>('pulso', 1, {
    upgrade(db) {
      db.createObjectStore('wallet')
    },
  })
let db: Awaited<ReturnType<typeof database>>
async function update(change: (state: Wallet) => void) {
  const tx = db.transaction('wallet', 'readwrite')
  const state = (await tx.store.get('main'))!
  change(state)
  await tx.store.put(state, 'main')
  await tx.done
  current = state
  emit()
  channel?.postMessage('updated')
}
export async function init() {
  try {
    if (!isSecureContext || !crypto.subtle)
      throw Error('Abre Pulso por HTTPS o en localhost para activar las firmas.')
    db = await database()
    current = await db.get('wallet', 'main')
    if (!current) {
      const keys = await keypair()
      const id = await publicId(keys.publicKey)
      const tx = db.transaction('wallet', 'readwrite')
      current = (await tx.store.get('main')) ?? {
        id,
        merchant: uid(),
        name: 'Mi comercio',
        key: keys.privateKey,
        entries: [],
        reserves: [],
      }
      await tx.store.put(current, 'main')
      await tx.done
    }
    if (channel)
      channel.onmessage = async () => {
        current = await db.get('wallet', 'main')
        emit()
      }
    if ('serviceWorker' in navigator && isSecureContext) {
      const checkOffline = async () => {
        try {
          const reg = await navigator.serviceWorker.getRegistration()
          const cacheNames = 'caches' in window ? await caches.keys() : []
          const hasCache = cacheNames.some((n) => n.includes('workbox') || n.includes('pulso'))
          if (navigator.serviceWorker.controller || (reg?.active && hasCache)) {
            installed = true
            offlineState = 'ready'
            emit()
            return true
          }
          if (reg?.active) {
            installed = true
            offlineState = 'ready'
            emit()
            return true
          }
        } catch {
          // Ignore service worker inspection errors in restricted contexts.
        }
        return false
      }
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        installed = true
        offlineState = 'ready'
        emit()
      })
      void checkOffline()
      void navigator.serviceWorker.ready.then(() => {
        installed = true
        offlineState = 'ready'
        emit()
      })
      window.setTimeout(async () => {
        if (installed) return
        const ok = await checkOffline()
        if (!ok) {
          offlineState = navigator.onLine ? 'needs-reload' : 'unsupported'
          emit()
        }
      }, 5000)
    } else {
      offlineState = 'unsupported'
      emit()
    }
    window.addEventListener('offline', () => {
      online = false
      emit()
    })
    window.addEventListener('online', () => {
      online = true
      emit()
      void synchronize()
    })
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void synchronize()
    })
    setInterval(() => {
      emit()
      if (
        !document.hidden &&
        online &&
        (!current?.lastSync || Date.now() - current.lastSync > 60000 || pending(current).length)
      )
        void synchronize()
    }, 15000)
    emit()
    await synchronize()
  } catch (err) {
    problem = err instanceof Error ? err.message : 'No se pudo abrir la billetera.'
    emit()
  }
}

export function balance(w: Wallet) {
  const c = w.report?.cert
  if (!c || w.report?.blocked || c[5] <= Date.now()) return 0
  const local = w.entries.reduce(
    (n, e) => (e.direction === 'out' && e.payment[2][1] === c[1] ? n - e.payment[1][4] : n),
    c[3],
  )
  const funds = w.report?.funds
  return Math.max(0, funds ? Math.min(local, funds.held - funds.closing) : local)
}
export const pending = (w: Wallet) => w.entries.filter((e) => e.status === 'pending')
export async function post(body: unknown) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)
  try {
    const res = await fetch('/api/bank', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    })
    if (res.status === 403) throw Error('Actualiza Pulso y revisa la hora de tu dispositivo.')
    if (!res.ok) throw Error('No se pudo consultar el banco de prueba.')
    return await res.json()
  } finally {
    clearTimeout(timeout)
  }
}
export function canReserve(w: Wallet) {
  const r = w.report
  return (
    !!r?.funds &&
    !r.blocked &&
    r.funds.available > 0 &&
    (!r.cert || r.cert[5] <= Date.now() || r.funds.held === r.funds.closing)
  )
}
export async function reserveBalance(cents: number) {
  if (!current || !canReserve(current) || paused || !navigator.onLine || loading)
    throw Error('Conéctate al banco y actualiza tu saldo antes de reservar.')
  const error = await synchronize([current.report?.cert?.[1] ?? null, cents])
  if (error) throw Error(error)
}
export async function synchronize(reserve: [string | null, number] | null = null) {
  if (
    location.hash.startsWith('#/sonido') ||
    location.hash.startsWith('#/vales') ||
    paused ||
    loading ||
    !current ||
    !navigator.onLine
  )
    return
  loading = true
  emit()
  try {
    const batch = [
      ...new Map(
        pending(current)
          .reverse()
          .map((e) => [e.payment[1][1], e.payment]),
      ).values(),
    ].slice(0, 50)
    const { id: wallet, key, merchant } = current
    const at = Date.now()
    const signature = await sign(key, ['sync2', wallet, merchant, batch, reserve, at])
    const {
      results,
      details,
      reserveError,
      ...report
    }: Report & {
      results: Record<string, Status>
      details: Record<string, Settlement>
      reserveError: string | null
    } = await post({ wallet, merchant, payments: batch, reserve, at, signature })
    if (!report.funds || !report.issuer || (report.cert && report.cert[2] !== wallet)) throw Error()
    if (report.cert) await validateCert(report.cert, report.issuer, report.cert[4])
    await update((w) => {
      for (const entry of pending(w)) {
        const result = results[entry.payment[1][1]]
        if (result) {
          entry.status = result
          entry.settlement = details[entry.payment[1][1]]
        }
      }
      if (report.cert && !w.reserves.some((c) => c[1] === report.cert?.[1]))
        w.reserves.unshift(report.cert)
      // A slower tab may return after another one has already reserved or settled.
      if (w.report?.issuer === report.issuer && w.report.revision > report.revision) return
      w.report = report
      w.lastSync = Date.now()
    })
    problem = ''
    return reserveError
  } catch (err) {
    problem =
      err instanceof Error && err.message.startsWith('Actualiza Pulso')
        ? err.message
        : 'Banco de prueba sin respuesta. Los movimientos se conservan en este equipo.'
    return reserve ? 'No se confirmó la reserva. Actualiza el saldo antes de reintentar.' : problem
  } finally {
    loading = false
    emit()
  }
}
export async function createCharge(cents: number, name: string) {
  const q = request(current!.merchant, name.trim(), cents)
  await update((w) => {
    w.charge = q
    w.name = q[3]
  })
  return q
}
export async function cancelCharge(q: Charge) {
  await update((w) => {
    if (w.charge?.[1] === q[1]) delete w.charge
  })
}
export async function purchase(q: Charge) {
  const w = current!,
    report = w.report!
  validateRequest(q)
  if (!report?.cert) throw Error('Primero reserva saldo con tu banco de prueba.')
  await validateCert(report.cert, report.issuer, Date.now())
  const payment = await pay(w.key, report.cert, q)
  await verify(payment, report.issuer, q)
  await update((state) => {
    if (state.entries.some((e) => e.direction === 'out' && e.payment[1][1] === q[1]))
      throw Error('Este cobro ya se pagó. Puedes abrir el QR en Actividad.')
    if (state.report?.cert?.[1] !== payment[2][1] || q[4] > balance(state))
      throw Error('Saldo insuficiente o certificado inactivo.')
    state.entries.unshift({ payment, direction: 'out', status: 'pending' })
  })
  void synchronize()
  return payment
}
export async function receive(raw: unknown, q: Charge) {
  const start = performance.now()
  const payment = await verify(raw, current!.report!.issuer, q)
  const verifiedMs = Math.ceil(performance.now() - start)
  const entry: Entry = { payment, direction: 'in', status: 'pending', verifiedMs }
  await update((w) => {
    if (
      w.charge?.[1] !== q[1] ||
      w.entries.some((e) => e.direction === 'in' && e.payment[1][1] === q[1])
    )
      throw Error('Cobro cerrado o ya verificado.')
    w.entries.unshift(entry)
    delete w.charge
  })
  void synchronize()
  return entry
}

export function pauseBank(value: boolean) {
  localStorage.setItem('pulso-pause', value ? '1' : '0')
  paused = value
  emit()
  if (!value) void synchronize()
}
