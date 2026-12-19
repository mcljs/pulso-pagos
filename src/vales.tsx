import { useEffect, useState, useRef, type ReactNode } from 'react'
import {
  ArrowLeft,
  Landmark,
  CheckCheck,
  QrCode,
  ScanLine,
  Store,
  Wallet,
  ArrowRight,
  ShieldCheck,
  WifiOff,
} from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { Scanner, Code } from './qr'
import { AudioControl } from './audio-control'
import { soundNote, soundApproval } from './sound-vale'
import { ValeScanner } from './vale-scanner'
import { bs, date, money } from './format'
import * as v from './credit'
import { useWallet } from './wallet'
import { Rehearsal } from './rehearsal'
import './vales.css'

type Screen =
  | {
      step:
        | 'home'
        | 'client'
        | 'shop'
        | 'card'
        | 'readBalance'
        | 'readOrder'
        | 'readCard'
        | 'demo'
        | 'qr'
        | 'collect'
        | 'signed'
    }
  | { step: 'deposit'; buyer: string }
  | { step: 'invoice' | 'approve' | 'receipt' | 'saved'; note: v.Note }

export function ModeTag({ mode }: { mode: v.Mode }) {
  return (
    <span className={'mode ' + mode}>
      {mode === 'ensayo' ? 'Ensayo · Sin dinero' : 'Anticipo registrado'}
    </span>
  )
}
function Balance({ note }: { note: v.Note }) {
  return (
    <div className="creditBalance">
      <ModeTag mode={note.mode} />
      <h3>{note.name}</h3>
      <strong>{bs(note.balance)}</strong>
      <span>Saldo del vale · Caja {v.shortId(note.shop)}</span>
    </div>
  )
}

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
  const action = (title: string, next: Screen, icon: ReactNode = <ArrowRight />, primary = true) => (
    <button
      className={primary ? 'btn primary' : 'btn outline'}
      disabled={busy}
      onClick={() => go(next)}
    >
      {icon}
      {title}
    </button>
  )
  function content(b: v.Book): ReactNode {
    const { order, pending } = b
    const { step } = screen
    const accounts = v.latest(b.sales.map((r) => r.note))
    const menu = (role: 'shop' | 'client') =>
      action(
        role === 'shop' ? 'Volver a la caja' : 'Volver a mis vales',
        { step: role },
        <ArrowLeft />,
        false,
      )
    switch (step) {
      case 'home':
        return (
          <>
            <div className="creditHero">
              <span>
                <WifiOff /> Vale prepago
              </span>
              <h1>Paga sin señal</h1>
              <p>
                Deja un anticipo en tu comercio. Después, paga con ese saldo aunque los dos teléfonos
                estén en modo avión.
              </p>
            </div>
            <section className="panel creditBody">
              {action('Soy cliente', { step: 'client' }, <Wallet />)}
              {action('Soy comercio', { step: 'shop' }, <Store />, false)}
              <Link className="btn outline" to="/vales/bancos">
                <Landmark />
                Pago Móvil y prueba bancaria
              </Link>
              <button className="textBtn tryCredit" onClick={() => go({ step: 'demo' })}>
                Ensayar en este equipo <ArrowRight />
              </button>
              <p className="smallPrint">
                Usa el vale en la caja que lo emitió. El comercio confirma el anticipo. La compra por
                sonido o QR funciona sin SMS.
              </p>
            </section>
            <details>
              <summary>Cómo probar con dos teléfonos</summary>
              <p>
                Abre la app instalada en ambos con internet y espera “Lista sin internet”. Activa modo
                avión y apaga el wifi en ambos. En Cliente muestra tu QR. En Comercio elige Registrar
                saldo y usa Ensayo. El cliente lee el saldo, después el cobro y firma. La caja verifica
                la firma y muestra el recibo.
              </p>
            </details>
          </>
        )
      case 'demo':
        return <Rehearsal />
      case 'client':
        return (
          <>
            <h2>Mis vales</h2>
            <p>Cliente · {v.shortId(b.id)}</p>
            {pending && action('Ver autorización pendiente', { step: 'signed' }, <QrCode />)}
            {v.latest(b.receipts).map((n) => (
              <Balance key={n.nonce} note={n} />
            ))}
            {!b.receipts.length && (
              <p>Para empezar, muestra tu QR al comercio. Lee el saldo que te entregue la caja.</p>
            )}
            {!!b.receipts.length &&
              !pending &&
              action('Pagar con vale', { step: 'readOrder' }, <ScanLine />)}
            {action('Mostrar mi QR', { step: 'card' }, <QrCode />, !b.receipts.length)}
            {action('Leer saldo o recibo', { step: 'readBalance' }, <ScanLine />, false)}
            {pending && (
              <p className="warn">
                El saldo mostrado es el del último recibo. Falta confirmar la compra con la caja.
              </p>
            )}
            {history(b.receipts, false)}
          </>
        )
      case 'shop':
        return (
          <>
            <h2>Mi caja</h2>
            <p>Caja · {v.shortId(b.id)}</p>
            {order
              ? action('Retomar cobro de ' + bs(-order.delta), { step: 'qr' }, <QrCode />)
              : action('Registrar saldo', { step: 'readCard' }, <ScanLine />)}
            {accounts.map((n) => (
              <section className="account" key={n.nonce}>
                <ModeTag mode={n.mode} />
                <h3>Cliente · {v.shortId(n.buyer)}</h3>
                <p>
                  {n.name} · {bs(n.balance)}
                </p>
                {!order && n.balance > 0 && action('Cobrar', { step: 'invoice', note: n }, <QrCode />)}
                {action('Mostrar saldo', { step: 'receipt', note: n }, <QrCode />, false)}
              </section>
            ))}
            <p className="warn">
              Solo este dispositivo conserva la caja. Si borras los datos o pierdes el teléfono, puedes
              perder los saldos. Conserva un registro aparte.
            </p>
            {history(
              b.sales.map((r) => r.note),
              true,
            )}
          </>
        )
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
        return order ? (
          <>
            <ModeTag mode={order.mode} />
            <h2>
              {step === 'qr' ? 'Cobro de ' : 'Verificar firma · '}
              {bs(-order.delta)}
            </h2>
            {step === 'qr' ? (
              <>
                <p>
                  El cliente toca Pagar con vale y luego Escuchar cobro o escanea el QR. Válido por 15
                  minutos.
                </p>
                <AudioControl data={soundNote(order)} label="Emitir cobro" />
                <Code data={order} />
                {action('Leer autorización', { step: 'collect' }, <ScanLine />)}
                <button
                  className="textBtn"
                  disabled={busy}
                  onClick={() =>
                    run(() =>
                      write(
                        (db) => {
                          if (db.order?.nonce === order.nonce) delete db.order
                        },
                        { step: 'shop' },
                      ),
                    )
                  }
                >
                  Cancelar cobro
                </button>
              </>
            ) : (
              <>
                <p>Escucha la autorización o lee el QR del cliente antes de entregar la compra.</p>
                <ValeScanner
                  book={b}
                  kind="acepto1"
                  onRead={async (text) => {
                    const entry = await v.redeem(b, order, text)
                    await write((db) => v.closeOrder(db, entry), { step: 'receipt', note: entry.note })
                  }}
                />
              </>
            )}
          </>
        ) : (
          menu('shop')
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
      case 'approve': {
        const n = screen.note
        return (
          <>
            <ModeTag mode={n.mode} />
            <h2>{n.name}</h2>
            <p>Caja · {v.shortId(n.shop)}</p>
            <div className="sum">{bs(-n.delta)}</div>
            <div className="line">
              Antes<strong>{bs(n.balance - n.delta)}</strong>
            </div>
            <div className="line">
              Después<strong>{bs(n.balance)}</strong>
            </div>
            <button
              className="btn primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const approval = await v.approve(b, n)
                  await write((db) => v.remember(db, n, approval), { step: 'signed' })
                })
              }
            >
              <ShieldCheck />
              Autorizar compra
            </button>
          </>
        )
      }
      case 'signed':
        return pending ? (
          <>
            <ModeTag mode={pending.order.mode} />
            <h2>Esperando a la caja</h2>
            <p>
              Muestra esta autorización por {bs(-pending.order.delta)} a {pending.order.name}. Pide el
              recibo.
            </p>
            <AudioControl data={soundApproval(pending.approval)} label="Emitir autorización" />
            <Code data={pending.approval} />
            {action('Leer recibo', { step: 'readBalance' }, <ScanLine />)}
            <details>
              <summary>¿La caja canceló el cobro?</summary>
              <p>Compruébalo en la caja. Ocultar el QR no revoca la firma.</p>
              <button
                className="btn outline"
                onClick={() =>
                  run(() =>
                    write(
                      (db) => {
                        if (db.pending?.order.nonce === pending.order.nonce) delete db.pending
                      },
                      { step: 'client' },
                    ),
                  )
                }
              >
                Ocultar autorización
              </button>
            </details>
          </>
        ) : (
          menu('client')
        )
      case 'receipt':
      case 'saved': {
        const n = screen.note
        return (
          <>
            <ModeTag mode={n.mode} />
            <h2>
              {n.delta < 0
                ? n.mode === 'ensayo'
                  ? 'Compra de ensayo'
                  : 'Compra pagada con vale'
                : 'Saldo registrado'}
            </h2>
            <div className="sum">{bs(Math.abs(n.delta))}</div>
            <p className="hint">
              <CheckCheck />
              {n.name} · Saldo restante {bs(n.balance)}
            </p>
            {n.funding && (
              <p className="smallPrint">
                Pago Móvil · {n.funding.bank} · Ref. …{n.funding.last4} · {n.funding.date}
                <br />
                Confirmado manualmente por el comercio.
              </p>
            )}
            {step === 'receipt' ? (
              <>
                {n.delta < 0 && <AudioControl data={soundNote(n)} label="Emitir recibo" />}
                <p>El cliente guarda el saldo con este recibo.</p>
                <Code data={n} />
              </>
            ) : (
              <p>Firma de la caja verificada. Recibo guardado en este equipo.</p>
            )}
            <p className="smallPrint">
              {date(n.time)} · Operación {v.shortId(n.nonce)}
            </p>
            {menu(step === 'receipt' ? 'shop' : 'client')}
          </>
        )
      }
    }
  }
  function history(notes: v.Note[], shop: boolean) {
    if (!notes.length) return null
    return (
      <details>
        <summary>Movimientos ({notes.length})</summary>
        {notes.map((n) => (
          <button
            className="line movement"
            key={n.nonce}
            onClick={() => go({ step: shop ? 'receipt' : 'saved', note: n })}
          >
            <span>
              {n.mode === 'ensayo' ? 'Ensayo' : n.name} · {v.shortId(shop ? n.buyer : n.shop)}
              <br />
              {date(n.time)}
            </span>
            <strong>
              {n.delta > 0 ? '+' : ''}
              {bs(n.delta)}
            </strong>
          </button>
        ))}
      </details>
    )
  }
  const step = screen.step
  const back =
    step === 'collect'
      ? 'qr'
      : ['shop', 'client', 'demo'].includes(step)
        ? 'home'
        : ['readCard', 'deposit', 'invoice', 'qr', 'receipt'].includes(step)
          ? 'shop'
          : 'client'
  return (
    <div className="credit">
      <div className="creditTop">
        {step === 'home' ? (
          <Link to="/" className="textBtn">
            <ArrowLeft />
            Pulso
          </Link>
        ) : (
          <button className="textBtn" disabled={busy} onClick={() => go({ step: back })}>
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
        {book ? content(book) : !error && <p>Abriendo la caja local…</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
