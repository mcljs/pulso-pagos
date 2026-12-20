import { useEffect, useState, useRef, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ScanLine, WifiOff } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { Scanner, Code } from './qr'
import { ValeScanner } from './vale-scanner'
import { bs, money } from './format'
import * as v from './credit'
import { useWallet } from './wallet'
import { Rehearsal } from './rehearsal'
import {
  Balance,
  ModeTag,
  ValesApproveView,
  ValesClient,
  ValesHome,
  ValesOrderView,
  ValesReceiptView,
  ValesShop,
  ValesSignedView,
  type ActionFn,
  type Screen,
} from './vales-views'
import './vales.css'

export { ModeTag }

function AmountForm({
  onSubmit,
  previous,
  buyer,
  busy,
  book,
}: {
  book: v.Book
  onSubmit: (value: number, name: string, mode: v.Mode, mobile?: v.MobileCredit) => void
  previous?: v.Note
  buyer?: string
  busy: boolean
}) {
  const [mode, setMode] = useState<v.Mode>('ensayo')
  const [amount, setAmount] = useState('')
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState(false)
  const [checked, setChecked] = useState(false)
  const existing = book.sales.find((r) => r.note.buyer === buyer && r.note.mode === mode)?.note
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const funding =
          mode === 'anticipo' && mobile
            ? {
                bank: String(data.get('bank')) as v.MobileCredit['bank'],
                reference: String(data.get('reference')).trim(),
                date: String(data.get('date')),
              }
            : undefined
        onSubmit(money(amount), existing?.name ?? name.trim(), mode, funding)
      }}
    >
      {previous ? (
        <Balance note={previous} />
      ) : (
        <>
          <div className="switcher">
            {(['ensayo', 'anticipo'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => {
                  setMode(m)
                  setChecked(false)
                }}
              >
                {m === 'ensayo' ? 'Ensayo' : 'Anticipo recibido'}
              </button>
            ))}
          </div>
          {existing ? (
            <Balance note={existing} />
          ) : (
            <label>
              Nombre del comercio
              <input
                required
                maxLength={30}
                value={name}
                placeholder="Ej. Café del Parque"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
        </>
      )}
      <label>
        {previous ? 'Monto de la compra' : 'Monto a sumar'} en Bs
        <input
          required
          inputMode="decimal"
          placeholder="0,00"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value)
            setChecked(false)
          }}
        />
      </label>
      {!previous &&
        (mode === 'anticipo' ? (
          <>
            <label>
              Medio del anticipo
              <select
                value={mobile ? 'pm' : 'manual'}
                onChange={(e) => {
                  setMobile(e.target.value === 'pm')
                  setChecked(false)
                }}
              >
                <option value="manual">Efectivo u otro medio</option>
                <option value="pm">Pago Móvil</option>
              </select>
            </label>
            {mobile && (
              <div className="creditBody">
                <label>
                  Banco receptor
                  <select name="bank" required defaultValue="" onChange={() => setChecked(false)}>
                    <option disabled value="">
                      Selecciona el banco
                    </option>
                    {v.receivers.map((bank) => (
                      <option key={bank}>{bank}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Fecha del abono
                  <input
                    type="date"
                    name="date"
                    required
                    max={v.localDate()}
                    defaultValue={v.localDate()}
                    onChange={() => setChecked(false)}
                  />
                </label>
                <label>
                  Referencia completa
                  <input
                    name="reference"
                    autoComplete="off"
                    inputMode="numeric"
                    required
                    minLength={6}
                    maxLength={24}
                    placeholder="De 6 a 24 dígitos"
                    onChange={() => setChecked(false)}
                  />
                </label>
                <p className="smallPrint">
                  Comprueba el abono en la cuenta receptora. La referencia completa queda en esta caja.
                  El QR incluye solo sus últimos cuatro dígitos, banco y fecha.
                </p>
              </div>
            )}
            <label className="warn confirm">
              <input
                type="checkbox"
                required
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
              />
              Ya recibí y verifiqué {bs(money(amount))} de este cliente. Acepto este saldo en mi caja.
              Pulso no comprueba depósitos.
            </label>
          </>
        ) : (
          <p className="hint">Este saldo de ensayo solo sirve para practicar.</p>
        ))}
      <button type="submit" disabled={busy} className="btn primary">
        {previous ? 'Crear cobro' : mode === 'ensayo' ? 'Crear saldo de ensayo' : 'Registrar anticipo'}
        <ArrowRight />
      </button>
    </form>
  )
}

function backStep(step: Screen['step']): 'qr' | 'home' | 'shop' | 'client' {
  if (step === 'collect') return 'qr'
  if (['shop', 'client', 'demo'].includes(step)) return 'home'
  if (['readCard', 'deposit', 'invoice', 'qr', 'receipt'].includes(step)) return 'shop'
  return 'client'
}

export function Vales() {
  const { installed, online } = useWallet()
  const [book, setBook] = useState<v.Book>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [screen, setScreen] = useState<Screen>({ step: 'home' })

  useEffect(() => {
    const refresh = () =>
      void v
        .commit()
        .then(setBook)
        .catch((e) => setError(e.message))
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  const go = (next: Screen) => {
    setError('')
    setScreen(next)
    window.scrollTo(0, 0)
  }

  const run = async (fn: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const write = async (change: (b: v.Book) => void, next: Screen) => {
    setBook(await v.commit(change))
    go(next)
  }

  const action: ActionFn = (title, next, icon = <ArrowRight />, primary = true) => (
    <button
      className={primary ? 'btn primary' : 'btn outline'}
      disabled={busy}
      onClick={() => go(next)}
    >
      {icon}
      {title}
    </button>
  )

  function renderStep(b: v.Book): ReactNode {
    switch (screen.step) {
      case 'home':
        return <ValesHome action={action} go={go} />
      case 'demo':
        return <Rehearsal />
      case 'client':
        return <ValesClient book={b} action={action} go={go} />
      case 'shop':
        return <ValesShop book={b} action={action} go={go} />
      case 'card':
        return (
          <>
            <h2>Mi QR de cliente</h2>
            <p>En la caja, toca Registrar saldo y escanea este código.</p>
            <Code data={v.card(b)} />
            <p>Cliente · {v.shortId(b.id)}</p>
            {action('Leer saldo o recibo', { step: 'readBalance' }, <ScanLine />)}
          </>
        )
      case 'readCard':
        return (
          <>
            <h2>Leer QR del cliente</h2>
            <p>El cliente debe abrir Mostrar mi QR.</p>
            <Scanner onRead={async (text) => go({ step: 'deposit', buyer: await v.readCard(text) })} />
          </>
        )
      case 'deposit':
        return (
          <>
            <h2>Registrar saldo</h2>
            <p>Cliente · {v.shortId(screen.buyer)}</p>
            <AmountForm
              book={b}
              busy={busy}
              buyer={screen.buyer}
              onSubmit={(amount, name, mode, mobile) =>
                run(async () => {
                  const note = await v.deposit(b, screen.buyer, name, amount, mode, mobile)
                  await write((db) => v.register(db, note, mobile), { step: 'receipt', note })
                })
              }
            />
          </>
        )
      case 'invoice':
        return (
          <>
            <h2>Cobrar con vale</h2>
            <p>Cliente · {v.shortId(screen.note.buyer)}</p>
            <AmountForm
              book={b}
              busy={busy}
              previous={screen.note}
              onSubmit={(amount) =>
                run(async () => {
                  const note = await v.invoice(b, screen.note, amount)
                  await write((db) => v.openOrder(db, note), { step: 'qr' })
                })
              }
            />
          </>
        )
      case 'qr':
      case 'collect':
        return (
          <ValesOrderView
            book={b}
            step={screen.step}
            busy={busy}
            action={action}
            run={run}
            write={write}
          />
        )
      case 'readBalance':
        return (
          <>
            <h2>Leer saldo o recibo</h2>
            <p>
              {b.pending
                ? 'Escucha el recibo de la caja o usa su QR.'
                : 'Lee el QR directamente de la caja del comercio.'}
            </p>
            <ValeScanner
              book={b}
              kind="saldo1"
              onRead={async (text) => {
                const note = await v.receiveNote(b, text)
                await write((db) => v.saveNote(db, note), { step: 'saved', note })
              }}
            />
          </>
        )
      case 'readOrder':
        return (
          <>
            <h2>Leer cobro</h2>
            <ValeScanner
              book={b}
              kind="cobro1"
              onRead={async (text) => go({ step: 'approve', note: await v.readOrder(b, text) })}
            />
          </>
        )
      case 'approve':
        return (
          <ValesApproveView book={b} note={screen.note} busy={busy} run={run} write={write} />
        )
      case 'signed':
        return <ValesSignedView book={b} action={action} run={run} write={write} />
      case 'receipt':
      case 'saved':
        return <ValesReceiptView note={screen.note} step={screen.step} action={action} />
    }
  }

  const step = screen.step
  return (
    <div className="credit">
      <div className="creditTop">
        {step === 'home' ? (
          <Link to="/" className="textBtn">
            <ArrowLeft />
            Pulso
          </Link>
        ) : (
          <button
            className="textBtn"
            disabled={busy}
            onClick={() => go({ step: backStep(step) })}
          >
            <ArrowLeft />
            Volver
          </button>
        )}
        <span className="network">
          <WifiOff />
          {!installed ? 'Preparando caché…' : online ? 'Lista sin internet' : 'Sin conexión'}
        </span>
      </div>
      <div key={step} className={step === 'home' ? 'creditBody' : 'panel creditBody'}>
        {book ? renderStep(book) : !error && <p>Abriendo la caja local…</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
