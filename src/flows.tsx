import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  CircleCheck,
  Copy,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react'
import {
  balance,
  cancelCharge,
  createCharge,
  pauseBank,
  purchase,
  receive,
  synchronize,
  useWallet,
  type Entry,
} from './wallet'
import {
  parse,
  validateRequest,
  TTL,
  SETTLEMENT_GRACE,
  type Charge,
  type Payment,
  type Cert,
} from '../packages/shared/protocol.js'
import { bs, date, labels, money, time } from './format'
import { Reservation } from './reservation'
import { Sms } from './sms'
import { Present, ReadBank } from './bank-audio'

export type Flow =
  | { kind: 'authorize' | 'help' | 'sms' | 'network' | 'new' | 'scan' | 'practice' | 'certificate' }
  | { kind: 'charge' | 'confirm' | 'read'; q: Charge; solo?: boolean }
  | { kind: 'signed'; payment: Payment; solo?: boolean }
  | { kind: 'receipt'; entry: Entry }
  | { kind: 'reserve'; cert: Cert }
type Open = (flow: Flow) => void

function Dialog({
  title,
  close,
  children,
  back,
}: {
  title: string
  close: () => void
  children: ReactNode
  back?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog ref={ref} onCancel={close} aria-labelledby="heading">
      <div className="sheet">
        <div className="dialogTitle">
          {back && (
            <button className="round" aria-label="Volver" onClick={back}>
              <ArrowLeft />
            </button>
          )}
          <h2 id="heading">{title}</h2>
          <button className="round" onClick={close} aria-label="Cerrar">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="line">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  )
}
function Amount({ solo, open }: { solo: boolean; open: Open }) {
  const { current: w } = useWallet()
  const [input, setInput] = useState(solo ? '125' : '')
  const [name, setName] = useState(solo ? 'Café Ávila' : w!.name)
  const [error, setError] = useState('')
  const cents = money(input)
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          if (!cents || cents > 200000)
            throw Error('Escribe un monto entre Bs 0,01 y Bs 2.000,00, sin separador de miles.')
          if (!name.trim()) throw Error('Escribe el nombre del comercio.')
          open({ kind: 'charge', q: await createCharge(cents, name), solo })
        } catch (err) {
          setError((err as Error).message)
        }
      }}
    >
      <p>
        {solo
          ? 'Harás de comercio y comprador. Usa tu saldo de prueba sin necesidad de cámara.'
          : 'El comprador verá este monto y el nombre del comercio antes de firmar.'}
      </p>
      <label htmlFor="amount">Monto a cobrar</label>
      <div className="amount">
        <span>Bs</span>
        <input
          id="amount"
          inputMode="decimal"
          required
          placeholder="0,00"
          value={input}
          maxLength={7}
          onChange={(e) => setInput(e.target.value)}
        />
      </div>
      <div className="quick">
        {[50, 100, 200, 500].map((n) => (
          <button type="button" key={n} onClick={() => setInput(String(n))}>
            Bs {n}
          </button>
        ))}
      </div>
      <label htmlFor="shop">Nombre del comercio</label>
      <input required id="shop" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
      {w?.charge && w.charge[5] + TTL > Date.now() && (
        <p className="hint">Al generar este QR se reemplazará tu cobro abierto.</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn primary">
        Generar QR de cobro <ArrowRight />
      </button>
    </form>
  )
}
function ReceiptSettlement({ e }: { e: Entry }) {
  const q = e.payment[1]
  if (!e.settlement) return null
  return (
    <>
      <Line label="Procesado">{date(e.settlement.at)}</Line>
      {e.status === 'settled' && <Line label="Débito al comprador">{bs(q[4])}</Line>}
      {e.settlement.credited > 0 && (
        <>
          <Line label="Comisión del comercio">{bs(e.settlement.fee)}</Line>
          <Line label="Abono neto al comercio">{bs(e.settlement.credited)}</Line>
        </>
      )}
    </>
  )
}

function ReceiptStatusNote({ e }: { e: Entry }) {
  if (e.status === 'pending') {
    return (
      <p>
        El comercio aún no tiene un abono confirmado. Sincroniza antes del{' '}
        {date(e.payment[2][5] + SETTLEMENT_GRACE)}.
      </p>
    )
  }
  if (e.status === 'review') {
    return (
      <p className="error">
        El banco de prueba detectó un conflicto y el fondo no pudo cubrirlo. No hay abono confirmado.
      </p>
    )
  }
  if (e.status === 'covered') {
    return (
      <p className="hint">El fondo de prueba cubrió el abono. No se volvió a debitar al comprador.</p>
    )
  }
  if (e.status === 'rejected') {
    return (
      <p className="error">
        El banco de prueba rechazó este pago. Revisa el plazo de liquidación, el emisor y la
        referencia del cobro.
      </p>
    )
  }
  return null
}

function Receipt({ entry }: { entry: Entry }) {
  const { current: w } = useWallet()
  const [copied, setCopied] = useState(false)
  const e =
    w!.entries.find(
      (row) => row.payment[1][1] === entry.payment[1][1] && row.direction === entry.direction,
    ) ?? entry
  const incoming = e.direction === 'in',
    q = e.payment[1]

  async function copySummary() {
    const lines = [
      'Pulso · Comprobante de prueba (ECDSA P-256 · sin dinero real)',
      `Comercio: ${q[3]}`,
      `Monto: ${bs(q[4])}`,
      `Referencia: ${q[1]}`,
      `Estado: ${labels[e.status]}`,
      `Fecha de firma: ${date(e.payment[3])}`,
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  }

  return (
    <>
      {incoming && (e.status === 'settled' || e.status === 'covered') && (
        <div className="success">
          <Check />
        </div>
      )}
      <div className="sum">{bs(q[4])}</div>
      <div className="center">{q[3]}</div>
      {incoming ? (
        <p className="hint">
          <ShieldCheck />
          Firmas verificadas en {e.verifiedMs} ms en este equipo.
        </p>
      ) : (
        <Present data={e.payment} />
      )}
      <Line label="Banco de prueba">{labels[e.status]}</Line>
      <ReceiptSettlement e={e} />
      <Line label="Fecha de firma">{date(e.payment[3])}</Line>
      <Line label="Referencia">{q[1]}</Line>
      <button type="button" className="btn outline" onClick={() => void copySummary()}>
        {copied ? <Check /> : <Copy />}
        {copied ? 'Comprobante copiado' : 'Copiar resumen verificable'}
      </button>
      <ReceiptStatusNote e={e} />
    </>
  )
}

function HelpBody({ close }: { close: () => void }) {
  return (
    <>
      <p className="warn" role="note">
        <b>Esto es una simulación.</b> Todos los saldos, códigos QR, señales de sonido y borradores
        SMS son de prueba. No se enviará ningún SMS ni se moverá dinero real.
      </p>
      <h3>Demostración con teclado</h3>
      <p>
        Usa Mayús + D para probar en un solo equipo. Mayús + Intro activa el botón principal de cada
        paso, incluida la firma del pago de prueba.
      </p>
      <h3>Antes de quedarte sin red</h3>
      <p>
        Abre el mismo enlace en ambos equipos. En iPhone usa Compartir → Agregar a inicio. En Android
        abre el menú de Chrome → Instalar aplicación. Abre la app instalada con internet, reserva
        saldo de prueba en el comprador y espera «Lista sin internet» (o «Lista para cobrar» en la
        caja).
      </p>
      <h3>Con los teléfonos en modo avión</h3>
      <p>1. El comercio toca Cobrar, escribe el monto y muestra el QR o emite el sonido.</p>
      <p>2. El comprador toca Pagar, lee el cobro, revisa el monto y firma localmente.</p>
      <p>
        3. El comercio toca Verificar pago y lee la firma del comprador. En esta simulación la firma
        solo vale para ese cobro; la verificación local no garantiza saldo en otros equipos hasta
        sincronizar.
      </p>
      <p>
        Al reconectar, abre Pulso para liquidar en el banco de prueba. Si borras los datos del
        navegador perderás tu clave y los registros locales.
      </p>
      <a href="#/prueba" className="btn outline" onClick={close}>
        Comprobar este dispositivo
      </a>
      <a href="#/terminos" className="btn outline" onClick={close}>
        Términos de uso
      </a>
      <a href="#/privacidad" className="btn outline" onClick={close}>
        Política de privacidad
      </a>
      <a href="#/mcp" className="btn outline" onClick={close}>
        Línea futura / experimental (MCP)
      </a>
      <a href="/presentacion/" className="btn outline" onClick={close}>
        Ver presentación y video
      </a>
      <button className="btn primary" onClick={close}>
        Entendido
      </button>
    </>
  )
}

function NetworkBody({ open, close }: { open: Open; close: () => void }) {
  const { current, offlineLabel, paused, online, loading } = useWallet()
  const report = current?.report
  return (
    <>
      <Line label="Red del dispositivo">{online ? 'Con conexión' : 'Sin conexión'}</Line>
      <Line label="Estado sin internet">{offlineLabel}</Line>
      <Line label="Última sincronización">{current?.lastSync ? date(current.lastSync) : 'Pendiente'}</Line>
      <p>
        {online
          ? 'En esta demo pública todas las operaciones son simuladas y no mueven dinero real.'
          : 'Sin señal puedes probar los cobros firmados por QR o sonido.'}{' '}
        También puedes ver una simulación de respaldo por SMS (sin envío real).
      </p>
      <button className="btn outline" onClick={() => open({ kind: 'sms' })}>
        Simular respaldo por SMS <ChevronRight />
      </button>
      <p>
        Pausa el acceso al banco de prueba para ensayar en un solo equipo. También puedes desconectar
        el wifi y los datos una vez guardada la app.
      </p>
      <button
        className="btn primary"
        disabled={loading || !report}
        onClick={() => {
          pauseBank(!paused)
          close()
        }}
      >
        {paused ? 'Reanudar conexión' : 'Pausar conexión al banco'}
      </button>
      <button
        className="btn outline"
        disabled={!online || paused || loading}
        onClick={() => synchronize()}
      >
        {loading ? 'Sincronizando…' : 'Sincronizar ahora'}
      </button>
    </>
  )
}

function CertificateBody({ cert, open }: { cert: Cert; open: Open }) {
  return (
    <>
      <div className="success">
        <ShieldCheck />
      </div>
      <div className="sum">{bs(cert[3])}</div>
      <p>
        El banco de prueba apartó este monto en tu cuenta. Cuando se agote o venza, podrás autorizar
        otra reserva con internet.
      </p>
      <Line label="Emitido">{date(cert[4])}</Line>
      <Line label="Vencimiento">{date(cert[5])}</Line>
      <Line label="Límite para liquidar">{date(cert[5] + SETTLEMENT_GRACE)}</Line>
      <Line label="Certificado">{cert[1]}</Line>
      <Line label="Firma">ECDSA P-256</Line>
      <button className="btn outline" onClick={() => open({ kind: 'network' })}>
        Conexión y sincronización <ChevronRight />
      </button>
    </>
  )
}

function ChargeBody({
  q,
  solo,
  open,
  close,
  run,
}: {
  q: Charge
  solo?: boolean
  open: Open
  close: () => void
  run: (fn: () => Promise<void>) => Promise<void>
}) {
  return (
    <>
      <div className="sum">{bs(q[4])}</div>
      <div className="center">{q[3]}</div>
      {!solo && <Line label="Cobro">{q[1]}</Line>}
      <Present data={q} solo={solo} />
      <p className="center">
        {solo ? 'Ahora toma el rol de comprador.' : 'Comparte el cobro y verifica la respuesta.'}{' '}
        Válido hasta las {time(q[5] + TTL)}.
      </p>
      <button
        className="btn primary"
        onClick={() => open(solo ? { kind: 'confirm', q, solo: true } : { kind: 'read', q })}
      >
        <ScanLine />
        {solo ? 'Continuar como comprador' : 'Verificar pago'}
      </button>
      <button
        className="textBtn cancel"
        onClick={() =>
          run(async () => {
            await cancelCharge(q)
            close()
          })
        }
      >
        Cancelar cobro
      </button>
    </>
  )
}

function ConfirmBody({
  q,
  solo,
  busy,
  open,
  run,
}: {
  q: Charge
  solo?: boolean
  busy: boolean
  open: Open
  run: (fn: () => Promise<void>) => Promise<void>
}) {
  const { current } = useWallet()
  const avail = balance(current!)
  const lack = q[4] > avail
  return (
    <>
      <div className="sum">{bs(q[4])}</div>
      <div className="center">a {q[3]}</div>
      <Line label="Saldo disponible">{bs(avail)}</Line>
      <Line label="Comercio">{q[2].slice(-8)}</Line>
      <Line label="Cobro">{q[1]}</Line>
      <p className={lack ? 'error' : 'hint'}>
        {lack
          ? 'Saldo de prueba insuficiente.'
          : 'Al firmar se descontará el monto de tu saldo de prueba. Podrás volver a mostrar el QR en Actividad.'}
      </p>
      <button
        disabled={busy || lack}
        className="btn primary"
        onClick={() =>
          run(async () => open({ kind: 'signed', payment: await purchase(q), solo }))
        }
      >
        <LockKeyhole />
        Firmar pago
      </button>
    </>
  )
}

function SignedBody({
  payment,
  solo,
  busy,
  open,
  close,
  run,
}: {
  payment: Payment
  solo?: boolean
  busy: boolean
  open: Open
  close: () => void
  run: (fn: () => Promise<void>) => Promise<void>
}) {
  return (
    <>
      <div className="sum">{bs(payment[1][4])}</div>
      <div className="center">{payment[1][3]}</div>
      <Present data={payment} solo={solo} />
      <p className="center">
        {solo
          ? 'Vuelve al rol de comercio para comprobar ambas firmas.'
          : 'Comparte este pago firmado con el comercio.'}
      </p>
      <button
        className="btn primary"
        disabled={busy}
        onClick={() =>
          solo
            ? run(async () => open({ kind: 'receipt', entry: await receive(payment, payment[1]) }))
            : close()
        }
      >
        {solo ? 'Verificar como comercio' : 'Listo'}
        <CircleCheck />
      </button>
    </>
  )
}

function modalSpec(
  f: Flow,
  opts: {
    reportCert?: Cert
    busy: boolean
    open: Open
    close: () => void
    run: (fn: () => Promise<void>) => Promise<void>
  },
): { title: string; content: ReactNode; back?: () => void } {
  const { reportCert, busy, open, close, run } = opts
  switch (f.kind) {
    case 'authorize':
      return { title: 'Reservar saldo', content: <Reservation close={close} /> }
    case 'help':
      return { title: 'Cómo usar Pulso', content: <HelpBody close={close} /> }
    case 'sms':
      return { title: 'Simulación de respaldo SMS', content: <Sms /> }
    case 'network':
      return { title: 'Conexión y sincronización', content: <NetworkBody open={open} close={close} /> }
    case 'reserve':
    case 'certificate':
      return {
        title: 'Saldo apartado',
        content: <CertificateBody cert={f.kind === 'reserve' ? f.cert : reportCert!} open={open} />,
      }
    case 'new':
    case 'practice':
      return {
        title: f.kind === 'new' ? 'Cobrar con QR' : 'Prueba en este equipo',
        content: <Amount open={open} solo={f.kind === 'practice'} />,
      }
    case 'charge':
      return {
        title: 'Cobro de prueba',
        content: <ChargeBody q={f.q} solo={f.solo} open={open} close={close} run={run} />,
      }
    case 'scan':
      return {
        title: 'Pagar con saldo reservado',
        content: (
          <>
            <p>Escanea el QR del comercio o escucha su cobro.</p>
            <button className="textBtn smsLink" onClick={() => open({ kind: 'sms' })}>
              Ver simulación de respaldo por SMS (sin envío real)
            </button>
            <ReadBank
              onRead={async (text) => {
                const q = validateRequest(parse(text))
                open({ kind: 'confirm', q })
              }}
            />
          </>
        ),
      }
    case 'confirm':
      return {
        title: 'Confirmar pago',
        content: <ConfirmBody q={f.q} solo={f.solo} busy={busy} open={open} run={run} />,
        back: () => open(f.solo ? { kind: 'charge', q: f.q, solo: true } : { kind: 'scan' }),
      }
    case 'signed':
      return {
        title: 'Pago firmado',
        content: <SignedBody payment={f.payment} solo={f.solo} busy={busy} open={open} close={close} run={run} />,
      }
    case 'read':
      return {
        title: 'Verificar pago',
        content: (
          <>
            <p>
              Recibe el pago firmado del comprador por <b>{bs(f.q[4])}</b>.
            </p>
            <ReadBank
              q={f.q}
              onRead={async (text) => open({ kind: 'receipt', entry: await receive(parse(text), f.q) })}
            />
          </>
        ),
        back: () => open({ kind: 'charge', q: f.q }),
      }
    case 'receipt':
      return {
        title: f.entry.direction === 'in' ? 'Firma verificada' : 'Pago firmado',
        content: (
          <>
            <Receipt entry={f.entry} />
            <button className="btn primary" onClick={close}>
              Listo
            </button>
          </>
        ),
      }
  }
}

export function Modal({ flow: f, open, close }: { flow: Flow; open: Open; close: () => void }) {
  const { current } = useWallet()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const { title, content, back } = modalSpec(f, {
    reportCert: current?.report?.cert ?? undefined,
    busy,
    open,
    close,
    run,
  })
  return (
    <Dialog title={title} close={close} back={back}>
      {content}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Dialog>
  )
}
