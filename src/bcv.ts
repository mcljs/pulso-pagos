import { useSyncExternalStore } from 'react'

export interface BcvRate {
  usd: number
  eur: number | null
  updatedAt: string | null
  fetchedAt: number
}

const STORAGE_KEY = 'pulso-bcv-rate-v1'
const REFRESH_MS = 30 * 60 * 1000

function readStored(): BcvRate | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed?.usd === 'number' && parsed.usd > 0) return parsed
  } catch {
    // Ignore storage access errors in restricted environments.
  }
  return null
}

let current: BcvRate | null = readStored()
let inflight: Promise<void> | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())

function refresh() {
  if (inflight || !navigator.onLine) return
  if (current && Date.now() - current.fetchedAt < REFRESH_MS) return
  inflight = fetch('/api/bcv')
    .then(async (res) => {
      if (!res.ok) return
      const data = await res.json()
      if (typeof data?.usd === 'number' && data.usd > 0) {
        current = {
          usd: data.usd,
          eur: typeof data.eur === 'number' ? data.eur : null,
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
          fetchedAt: Date.now(),
        }
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
        } catch {
          // Ignore quota errors.
        }
        emit()
      }
    })
    .catch(() => {
      // Keep last cached offline rate cleanly.
    })
    .finally(() => {
      inflight = null
    })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  refresh()
  return () => {
    listeners.delete(listener)
  }
}

export function useBcvRate() {
  return useSyncExternalStore(subscribe, () => current)
}

export function formatUsdEquiv(cents: number, rate: BcvRate | null) {
  if (!rate || !rate.usd || cents <= 0) return ''
  const usd = cents / 100 / rate.usd
  return (
    '≈ $' +
    usd.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) +
    ' BCV'
  )
}
