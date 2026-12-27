import type { ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCheck,
  Landmark,
  QrCode,
  ScanLine,
  ShieldCheck,
  Store,
  Wallet,
  WifiOff,
} from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { Code } from './qr'
import { AudioControl } from './audio-control'
import { soundApproval, soundNote } from './sound-vale'
import { ValeScanner } from './vale-scanner'
import { bs, date } from './format'
import * as v from './credit'

export type Screen =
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

export type ActionFn = (
  title: string,
  next: Screen,
  icon?: ReactNode,
  primary?: boolean,
) => ReactNode

export function ModeTag({ mode }: { mode: v.Mode }) {
  return (
    <span className={'mode ' + mode}>
      {mode === 'ensayo' ? 'Ensayo · Sin dinero' : 'Anticipo registrado'}
    </span>
  )
}

export function Balance({ note }: { note: v.Note }) {
  return (
    <div className="creditBalance">
      <ModeTag mode={note.mode} />
      <h3>{note.name}</h3>
      <strong>{bs(note.balance)}</strong>
      <span>Saldo del vale · Caja {v.shortId(note.shop)}</span>
    </div>
  )
}

export function ValesHistory({
  notes,
  shop,
  go,
}: {
  notes: v.Note[]
  shop: boolean
  go: (next: Screen) => void
}) {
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

export function ValesHome({
  action,
  go,
}: {
  action: ActionFn
  go: (next: Screen) => void
}) {
  return (
    <>
      <div className="creditHero">
        <span>
          <WifiOff /> Vale prepago
        </span>
        <h1>Paga sin señal</h1>
        <p>
          Deja un anticipo en tu comercio. Después, paga con ese saldo aunque los dos teléfonos estén
          en modo avión.
        </p>
      </div>
      <section className="panel creditBody">
        {action('Soy cliente', { step: 'client' }, <Wallet />)}
        {action('Soy comercio', { step: 'shop' }, <Store />, false)}
        <Link className="btn outline" to="/vales/bancos">
          <Landmark />
          Conexión con banco aliado (simulación)
        </Link>
        <button className="textBtn tryCredit" onClick={() => go({ step: 'demo' })}>
          Ensayar en este equipo <ArrowRight />
        </button>
        <p className="smallPrint">
          Usa el vale en la caja que lo emitió. El comercio confirma el anticipo. La compra por sonido
          o QR funciona sin SMS.
        </p>
      </section>
      <details>
        <summary>Cómo probar con dos teléfonos</summary>
        <p>
          Abre la app instalada en ambos con internet y espera “Lista sin internet”. Activa modo avión
          y apaga el wifi en ambos. En Cliente muestra tu QR. En Comercio elige Registrar saldo y usa
          Ensayo. El cliente lee el saldo, después el cobro y firma. La caja verifica la firma y
          muestra el recibo.
        </p>
      </details>
    </>
  )
}

export function ValesClient({
  book,
  action,
  go,
}: {
  book: v.Book
  action: ActionFn
  go: (next: Screen) => void
}) {
  const { pending } = book
  return (
    <>
      <h2>Mis vales</h2>
      <p>Cliente · {v.shortId(book.id)}</p>
      {pending && action('Ver autorización pendiente', { step: 'signed' }, <QrCode />)}
      {v.latest(book.receipts).map((n) => (
        <Balance key={n.nonce} note={n} />
      ))}
      {!book.receipts.length && (
        <p>Para empezar, muestra tu QR al comercio. Lee el saldo que te entregue la caja.</p>
      )}
      {!!book.receipts.length &&
        !pending &&
        action('Pagar con vale', { step: 'readOrder' }, <ScanLine />)}
      {action('Mostrar mi QR', { step: 'card' }, <QrCode />, !book.receipts.length)}
      {action('Leer saldo o recibo', { step: 'readBalance' }, <ScanLine />, false)}
      {pending && (
        <p className="warn">
          El saldo mostrado es el del último recibo. Falta confirmar la compra con la caja.
        </p>
      )}
      <ValesHistory notes={book.receipts} shop={false} go={go} />
    </>
  )
}

export function ValesShop({
  book,
  action,
  go,
}: {
  book: v.Book
  action: ActionFn
  go: (next: Screen) => void
}) {
  const { order } = book
  const accounts = v.latest(book.sales.map((r) => r.note))
  return (
    <>
      <h2>Mi caja</h2>
      <p>Caja · {v.shortId(book.id)}</p>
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
      <ValesHistory notes={book.sales.map((r) => r.note)} shop={true} go={go} />
    </>
  )
}

export function ValesOrderView({
  book,
  step,
  busy,
  action,
  run,
  write,
}: {
  book: v.Book
  step: 'qr' | 'collect'
  busy: boolean
  action: ActionFn
  run: (fn: () => Promise<void>) => Promise<void>
  write: (change: (b: v.Book) => void, next: Screen) => Promise<void>
}) {
  const { order } = book
  if (!order) return action('Volver a la caja', { step: 'shop' }, <ArrowLeft />, false)
  return (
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
            book={book}
            kind="acepto1"
            onRead={async (text) => {
              const entry = await v.redeem(book, order, text)
              await write((db) => v.closeOrder(db, entry), { step: 'receipt', note: entry.note })
            }}
          />
        </>
      )}
    </>
  )
}

export function ValesSignedView({
  book,
  action,
  run,
  write,
}: {
  book: v.Book
  action: ActionFn
  run: (fn: () => Promise<void>) => Promise<void>
  write: (change: (b: v.Book) => void, next: Screen) => Promise<void>
}) {
  const { pending } = book
  if (!pending) return action('Volver a mis vales', { step: 'client' }, <ArrowLeft />, false)
  return (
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
  )
}

export function ValesApproveView({
  book,
  note,
  busy,
  run,
  write,
}: {
  book: v.Book
  note: v.Note
  busy: boolean
  run: (fn: () => Promise<void>) => Promise<void>
  write: (change: (b: v.Book) => void, next: Screen) => Promise<void>
}) {
  return (
    <>
      <ModeTag mode={note.mode} />
      <h2>{note.name}</h2>
      <p>Caja · {v.shortId(note.shop)}</p>
      <div className="sum">{bs(-note.delta)}</div>
      <div className="line">
        Antes<strong>{bs(note.balance - note.delta)}</strong>
      </div>
      <div className="line">
        Después<strong>{bs(note.balance)}</strong>
      </div>
      <button
        className="btn primary"
        disabled={busy}
        onClick={() =>
          run(async () => {
            const approval = await v.approve(book, note)
            await write((db) => v.remember(db, note, approval), { step: 'signed' })
          })
        }
      >
        <ShieldCheck />
        Autorizar compra
      </button>
    </>
  )
}

export function ValesReceiptView({
  note,
  step,
  action,
}: {
  note: v.Note
  step: 'receipt' | 'saved'
  action: ActionFn
}) {
  const role = step === 'receipt' ? 'shop' : 'client'
  return (
    <>
      <ModeTag mode={note.mode} />
      <h2>
        {note.delta < 0
          ? note.mode === 'ensayo'
            ? 'Compra de ensayo'
            : 'Compra pagada con vale'
          : 'Saldo registrado'}
      </h2>
      <div className="sum">{bs(Math.abs(note.delta))}</div>
      <p className="hint">
        <CheckCheck />
        {note.name} · Saldo restante {bs(note.balance)}
      </p>
      {note.funding && (
        <p className="smallPrint">
          Pago Móvil · {note.funding.bank} · Ref. …{note.funding.last4} · {note.funding.date}
          <br />
          Confirmado manualmente por el comercio.
        </p>
      )}
      {step === 'receipt' ? (
        <>
          {note.delta < 0 && <AudioControl data={soundNote(note)} label="Emitir recibo" />}
          <p>El cliente guarda el saldo con este recibo.</p>
          <Code data={note} />
        </>
      ) : (
        <p>Firma de la caja verificada. Recibo guardado en este equipo.</p>
      )}
      <p className="smallPrint">
        {date(note.time)} · Operación {v.shortId(note.nonce)}
      </p>
      {action(
        role === 'shop' ? 'Volver a la caja' : 'Volver a mis vales',
        { step: role },
        <ArrowLeft />,
        false,
      )}
    </>
  )
}
