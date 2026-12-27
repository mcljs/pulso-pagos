import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, Landmark, LockKeyhole, RefreshCw, Store } from 'lucide-react'
import { bs, date, money } from './format'
import { canReserve, pending, reserveBalance, synchronize, useWallet } from './wallet'

const PRESET_BS = [100, 500, 1000, 2000]

function submitLabel(loading: boolean, valid: boolean, confirmed: boolean, cents: number) {
  if (loading) return 'Consultando…'
  if (!valid) return 'Autorizar reserva'
  return confirmed ? `Confirmar reserva de ${bs(cents)}` : `Autorizar reserva de ${bs(cents)}`
}

export function Reservation({ close }: { close: () => void }) {
  const { current: w, loading, online, paused } = useWallet()
  const available = w?.report?.funds?.available ?? 0
  const max = Math.min(200000, available)
  const initialCents = Math.min(50000, max)
  const [input, setInput] = useState(() => (initialCents / 100).toFixed(2).replace('.', ','))
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const cents = money(input)
  const valid = cents > 0 && cents <= max
  const disconnected = !online || paused
  const submitDisabled = !valid || loading || disconnected || !w || !canReserve(w)

  function chooseAmount(next: string) {
    setInput(next)
    setConfirmed(false)
    setError('')
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (!valid) return
        if (!confirmed) {
          setConfirmed(true)
          return
        }
        setError('')
        try {
          await reserveBalance(cents)
          close()
        } catch (err) {
          setError((err as Error).message)
        }
      }}
    >
      <p>
        El banco de prueba apartará este monto de tu cuenta simulada para pagar por QR o sonido
        durante 24 horas. No se moverá dinero real.
      </p>
      <div className="line">
        <span>Disponible en cuenta de prueba</span>
        <strong>{bs(available)}</strong>
      </div>
      <div className="line">
        <span>Límite máximo por reserva</span>
        <strong>{bs(max)}</strong>
      </div>
      <label htmlFor="reserveAmount">Monto exacto a reservar</label>
      <div className="amount">
        <span>Bs</span>
        <input
          id="reserveAmount"
          inputMode="decimal"
          required
          maxLength={7}
          value={input}
          onChange={(e) => chooseAmount(e.target.value)}
        />
      </div>
      <div className="quick" role="group" aria-label="Montos rápidos">
        {PRESET_BS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={cents === value * 100}
            disabled={value * 100 > max}
            onClick={() => chooseAmount(value.toFixed(2).replace('.', ','))}
          >
            Bs {value.toLocaleString('es-VE')}
          </button>
        ))}
      </div>
      {valid ? (
        <>
          <div className="line">
            <span>Reservarás exactamente</span>
            <strong>{bs(cents)}</strong>
          </div>
          <div className="line">
            <span>Quedará disponible en cuenta</span>
            <strong>{bs(available - cents)}</strong>
          </div>
        </>
      ) : (
        <p className="error" role="alert">
          Escribe un monto entre Bs 0,01 y {bs(max)}, sin separador de miles.
        </p>
      )}
      {confirmed && valid && (
        <p className="warn" role="status">
          Confirma para apartar <b>{bs(cents)}</b> por 24 horas en esta simulación (sin dinero
          real).
        </p>
      )}
      <p className="hint">
        Solo puedes tener una reserva activa. Al vencer, el saldo sin usar seguirá apartado 48 horas
        en esta simulación para procesar pagos pendientes y luego volverá a estar disponible.
      </p>
      {disconnected && <p role="alert">Necesitas conexión con el banco para reservar.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn primary" disabled={submitDisabled}>
        <LockKeyhole />
        {submitLabel(loading, valid, confirmed, cents)}
      </button>
    </form>
  )
}

export function Statement({ open }: { open: () => void }) {
  const { current: w, loading, online, paused } = useWallet()
  const f = w?.report?.funds
  if (!w || !f) return <p className="hint">Conéctate para consultar tu cuenta de prueba.</p>
  const incoming = pending(w)
    .filter((e) => e.direction === 'in')
    .reduce((n, e) => n + e.payment[1][4], 0)
  return (
    <>
      <div className="statementTop">
        <span>Última consulta · {date(w.lastSync!)}</span>
        <button
          className="textBtn"
          disabled={!online || paused || loading}
          onClick={() => synchronize()}
        >
          <RefreshCw className={loading ? 'spin' : ''} /> Actualizar datos
        </button>
      </div>
      <div className="bankBody statement">
        <section className="panel">
          <h2>
            <Landmark /> Cuenta del comprador
          </h2>
          <p>Disponible para reservar</p>
          <strong className="bankAmount">{bs(f.available)}</strong>
          <div className="line">
            <span>Saldo total</span>
            <strong>{bs(f.balance)}</strong>
          </div>
          <div className="line">
            <span>Reservado por el banco</span>
            <strong>{bs(f.held)}</strong>
          </div>
          {f.closing > 0 && (
            <p className="hint">
              Incluye {bs(f.closing)} de reservas vencidas. Próxima liberación el{' '}
              {date(f.releaseAt!)}.
            </p>
          )}
          {canReserve(w) ? (
            <button className="btn primary" onClick={open} disabled={loading || paused || !online}>
              Reservar saldo <ArrowRight />
            </button>
          ) : (
            <Link className="btn outline" to="/">
              Ver billetera <ArrowRight />
            </Link>
          )}
        </section>
        <section className="panel">
          <h2>
            <Store /> Cuenta del comercio
          </h2>
          <p>Abonos netos a esta caja</p>
          <strong className="bankAmount">{bs(f.credited)}</strong>
          <div className="line">
            <span>Cobros acreditados</span>
            <strong>{f.sales}</strong>
          </div>
          <div className="line">
            <span>Comisiones descontadas</span>
            <strong>{bs(f.fees)}</strong>
          </div>
          <div className="line">
            <span>Cobros locales por liquidar</span>
            <strong>{bs(incoming)}</strong>
          </div>
          <Link className="textBtn" to="/actividad">
            Ver comprobantes <ArrowRight />
          </Link>
        </section>
      </div>
      <Link className="valeLink" to="/vales/bancos">
        <Landmark /> Probar conexión de piloto con banco aliado <ArrowRight />
      </Link>
      <h2 className="bankHeading">Resumen del banco de prueba</h2>
    </>
  )
}
