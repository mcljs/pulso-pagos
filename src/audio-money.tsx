import { useState, useEffect } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  AudioLines,
  Store,
  Wallet,
  MessageSquareText,
  WifiOff,
  ShieldCheck,
} from 'lucide-react'
import { draft } from '../packages/shared/sms.js'
import { bs, money, date } from './format'
import { AudioControl } from './audio-control'
import * as bank from './acoustic-payment'
import { useWallet } from './wallet'
import './sound.css'

function Compare({ code }: { code: string }) {
  return (
    <div className="match">
      <span>Comparen este código en ambas pantallas</span>
      <strong>
        {code.slice(0, 4)} {code.slice(4)}
      </strong>
      <span>Si es distinto, cancela y empieza de nuevo.</span>
    </div>
  )
}
function Summary({ text }: { text: string }) {
  const { bank: id, phone, documentType, documentId, amount } = bank.validate(text)
  return (
    <div className="creditBalance">
      <span>Por pagar desde Banesco</span>
      <strong>{bs(money(amount))}</strong>
      <h3>
        {bank.banks[id]} · {id}
      </h3>
      <span>
        {phone} · {documentType}
        {documentId}
      </span>
    </div>
  )
}
function Merchant() {
  const [peer, setPeer] = useState<bank.Peer>()
  const [charge, setCharge] = useState<bank.Peer>()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!peer)
    return (
      <>
        <h2>Recibir enlace del cliente</h2>
        <p>
          Acerca los teléfonos. Toca Escuchar enlace y pídele al cliente que emita su sonido de enlace.
        </p>
        <AudioControl
          label="Escuchar enlace"
          onRead={async (data) => setPeer(await bank.readPeer(data))}
        />
      </>
    )
  if (charge)
    return (
      <>
        <h2>Emitir el cobro</h2>
        <Summary text={text} />
        <p>Espera a que el cliente toque Escuchar cobro. Emite los tonos y compara el nuevo código.</p>
        <AudioControl label="Emitir cobro" data={charge.packet} />
        <Compare code={charge.code} />
        <p className="warn">
          Pendiente de pago. El sonido solo entrega la solicitud. Comprueba el abono en tu banco antes
          de dar la compra por pagada.
        </p>
      </>
    )
  return (
    <>
      <h2>Datos para recibir el pago</h2>
      <Compare code={peer.code} />
      <form
        autoComplete="off"
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          setBusy(true)
          setError('')
          const fields = new FormData(e.currentTarget)
          const get = (name: string) => String(fields.get(name) ?? '').trim()
          try {
            const { text } = draft({
              sender: 'Banesco',
              bank: get('bank'),
              phone: get('phone'),
              documentType: get('type'),
              documentId: get('id'),
              amount: get('amount'),
              owner: '',
              account: '',
            })
            const packet = await bank.encryptCharge(peer, text)
            setText(text)
            setCharge(packet)
          } catch (err) {
            setError((err as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          Banco receptor
          <select name="bank">
            {Object.entries(bank.banks).map(([code, name]) => (
              <option key={code} value={code}>
                {name} · {code}
              </option>
            ))}
          </select>
        </label>
        <label>
          Teléfono afiliado
          <input name="phone" required inputMode="numeric" maxLength={11} placeholder="04XXXXXXXXX" />
        </label>
        <div className="identity">
          <label>
            Tipo
            <select name="type">
              <option>V</option>
              <option>E</option>
              <option>J</option>
            </select>
          </label>
          <label>
            Cédula o RIF
            <input name="id" required inputMode="numeric" maxLength={10} />
          </label>
        </div>
        <label>
          Monto en Bs
          <input name="amount" required inputMode="decimal" placeholder="0,00" />
        </label>
        <label className="confirm">
          <input type="checkbox" required />
          El código coincide con el del cliente y quiero compartir mis datos de cobro con ese equipo.
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn primary">
          <ShieldCheck />
          Preparar cobro cifrado
        </button>
      </form>
    </>
  )
}
function Buyer({ saved }: { saved: (request: bank.Request) => void }) {
  const [pair, setPair] = useState<bank.Pair>()
  const [req, setReq] = useState<bank.Request>()
  const [error, setError] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  useEffect(() => {
    void bank
      .pair()
      .then(setPair)
      .catch(() => setError('Abre la aplicación por HTTPS o localhost para iniciar el enlace.'))
  }, [])
  if (!pair) return <p>{error || 'Creando enlace temporal…'}</p>
  if (!req)
    return (
      <>
        <h2>Enlazar con la caja</h2>
        <p>1. Cuando el comercio esté escuchando, emite el enlace y comparen el código.</p>
        <AudioControl label="Emitir enlace" data={pair.packet} />
        <Compare code={pair.code} />
        <p>2. Cuando el comercio tenga listo el cobro, escucha y pídele que lo emita.</p>
        <AudioControl
          label="Escuchar cobro"
          onRead={async (data) => setReq(await bank.decryptCharge(pair, data))}
        />
      </>
    )
  return (
    <>
      <h2>Cobro recibido por sonido</h2>
      <Summary text={req.text} />
      <Compare code={req.code} />
      <label className="confirm">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        Verifiqué el código, el beneficiario y el monto con el comercio.
      </label>
      <p className="smallPrint">
        Se guardan los datos del cobro solo en este dispositivo hasta que elimines la solicitud. El
        banco todavía no recibió el pago.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button
        className="btn primary"
        disabled={!confirmed}
        onClick={async () => {
          try {
            await bank.changeRequest(req, 'save')
            saved(req)
          } catch (e) {
            setError((e as Error).message)
          }
        }}
      >
        Guardar para pagar con señal
      </button>
    </>
  )
}
function Pending({ req, refresh }: { req: bank.Request; refresh: () => Promise<void> }) {
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [ready, setReady] = useState(false)
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const execute = async (action: 'open' | 'clear') => {
    try {
      await bank.changeRequest(req, action)
      setReady(action === 'open')
      setConfirm(false)
      await refresh()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <>
      <h2>{req.opened && !ready ? 'Comprueba tu banco' : 'Pago pendiente'}</h2>
      <Summary text={req.text} />
      <p>
        Recibido el {date(req.at)} · {req.code}
      </p>
      {req.opened && !ready ? (
        <p className="warn">
          Ya se preparó este SMS. Pulso desconoce si lo enviaste. Revisa Mensajes y tus movimientos
          antes de pagar otra vez. Si no hay débito, comprueba también si el SMS sigue pendiente de
          envío.
        </p>
      ) : (
        <>
          <p className="warn">
            Usa la línea afiliada a Banesco con señal celular. Enviar el SMS al 2846 mueve dinero si el
            banco lo aprueba y puede generar cargos. Evita pagar dos veces.
          </p>
          <div className="preview">
            <b>SMS al 2846</b>
            <code>{req.text}</code>
          </div>
          {ready ? (
            <a
              className="btn primary"
              href={'sms:2846' + (ios ? '&' : '?') + 'body=' + encodeURIComponent(req.text)}
              onClick={() => setReady(false)}
            >
              <MessageSquareText />
              Abrir Mensajes
            </a>
          ) : (
            <>
              <label className="confirm">
                <input
                  type="checkbox"
                  checked={confirm}
                  onChange={(e) => setConfirm(e.target.checked)}
                />
                Tengo señal, revisé el destino y esta compra sigue sin pagar.
              </label>
              <button disabled={!confirm} className="btn primary" onClick={() => execute('open')}>
                Preparar SMS real
              </button>
            </>
          )}
          <p className="smallPrint">
            Tú decides si lo envías en Mensajes. Si falta el texto, cópialo del borrador. Solo el banco
            confirma el resultado.
          </p>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <details>
        <summary>Eliminar solicitud local</summary>
        <p>Eliminarla no cancela un SMS ni una transferencia. Conserva el registro del banco.</p>
        <button className="btn outline" onClick={() => execute('clear')}>
          Eliminar de este equipo
        </button>
      </details>
    </>
  )
}
type SoundStep = 'home' | 'buyer' | 'pending' | 'shop'
function SoundHome({
  loaded,
  loadError,
  req,
  setStep,
}: {
  loaded: boolean
  loadError: boolean
  req?: bank.Request
  setStep: (step: SoundStep) => void
}) {
  return (
    <div className="creditBody">
      <section className="creditHero">
        <span>
          <AudioLines /> Pulso · Banesco
        </span>
        <h1>Cobrar por sonido</h1>
        <p>
          Recibe el cobro en modo avión. Cuando haya señal celular, revisa y envía el Pago Móvil por
          SMS.
        </p>
        <div className="waveform" aria-hidden="true">
          {Array.from({ length: 58 }, (_, i) => (
            <i
              key={i}
              style={{ height: 15 + Math.abs(Math.sin(i * 0.66) * Math.cos(i * 0.14)) * 85 + '%' }}
            />
          ))}
        </div>
      </section>
      <section className="panel creditBody">
        {loadError ? (
          <p className="error">
            No se pudo abrir el registro local. Revisa tus movimientos antes de continuar.
          </p>
        ) : req ? (
          <button className="btn primary" onClick={() => setStep('pending')}>
            {req.opened ? 'Revisar SMS preparado' : 'Retomar pago pendiente'}
          </button>
        ) : (
          <button className="btn primary" disabled={!loaded} onClick={() => setStep('buyer')}>
            <Wallet />
            Soy cliente
          </button>
        )}
        <button className="btn outline" onClick={() => setStep('shop')}>
          <Store />
          Soy comercio
        </button>
        <p className="smallPrint">
          Usa dos equipos cercanos, sin auriculares y con volumen moderado. El micrófono se activa al
          tocar Escuchar durante un máximo de 30 segundos. El audio se procesa aquí.
        </p>
      </section>
      <details>
        <summary>Probar altavoz y micrófono en este equipo</summary>
        <p>
          Desconecta los auriculares. La prueba emite tonos breves e intenta leerlos con el micrófono.
          No incluye datos bancarios ni genera un cobro.
        </p>
        <AudioControl diagnostic label="Iniciar prueba de sonido" />
      </details>
      <Link className="btn outline" to="/vales">
        Pagar con saldo prepago sin señal <AudioLines />
      </Link>
    </div>
  )
}
export function AudioMoney() {
  const { online, installed } = useWallet()
  const [step, setStep] = useState<SoundStep>('home')
  const [req, setReq] = useState<bank.Request>()
  const [loadError, setLoadError] = useState(false)
  const [loaded, setLoaded] = useState(false)
  async function refresh() {
    try {
      const saved = await bank.pending()
      setReq(saved)
      if (!saved) setStep((s) => (s === 'pending' ? 'home' : s))
    } catch {
      setLoadError(true)
    } finally {
      setLoaded(true)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  return (
    <div className="credit sound">
      <div className="creditTop">
        {step === 'home' ? (
          <Link className="textBtn" to="/">
            <ArrowLeft />
            Pulso
          </Link>
        ) : (
          <button
            className="textBtn"
            onClick={() => {
              setStep('home')
              void refresh()
            }}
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
      {step === 'home' ? (
        <SoundHome loaded={loaded} loadError={loadError} req={req} setStep={setStep} />
      ) : (
        <section className="panel creditBody">
          {step === 'buyer' ? (
            <Buyer
              saved={(r) => {
                setReq(r)
                setStep('pending')
              }}
            />
          ) : step === 'shop' ? (
            <Merchant />
          ) : (
            req && <Pending req={req} refresh={refresh} />
          )}
        </section>
      )}
    </div>
  )
}
