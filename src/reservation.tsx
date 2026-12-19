import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, Landmark, LockKeyhole, RefreshCw, Store } from 'lucide-react'
import { bs, date, money } from './format'
import { canReserve, pending, reserveBalance, synchronize, useWallet } from './wallet'

export function Reservation({ close }: { close: () => void }) {
  const { current: w, loading, online, paused } = useWallet()
  const available = w?.report?.funds?.available ?? 0
  const max = Math.min(200000, available)
  const [input, setInput] = useState(() => (max / 100).toFixed(2).replace('.', ','))
  const [error, setError] = useState('')
  const cents = money(input)
  const valid = cents > 0 && cents <= max
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (!valid) return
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
        El banco de prueba apartará este monto de tu cuenta para pagar por QR o sonido durante 24 horas.
        No se moverá dinero real.
      </p>
      <div className="line">
        <span>Disponible en cuenta</span>
        <strong>{bs(available)}</strong>
      </div>
      <label htmlFor="reserveAmount">Monto a reservar</label>
      <div className="amount">
        <span>Bs</span>
        <input
          id="reserveAmount"
          inputMode="decimal"
          required
          maxLength={7}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
      </div>
      <div className="quick">
        {[100, 500, 1000, 2000].map((value) => (
          <button
            key={value}
            type="button"
            disabled={value * 100 > max}
            onClick={() => setInput(String(value))}
          >
            Bs {value}
          </button>
        ))}
      </div>
      {valid ? (
        <div className="line">
          <span>Quedará disponible</span>
          <strong>{bs(available - cents)}</strong>
        </div>
      ) : (
        <p className="error" role="alert">
          Escribe un monto entre Bs 0,01 y {bs(max)}, sin separador de miles.
        </p>
      )}
      <p className="hint">
        Solo puedes tener una reserva activa. Al vencer, el saldo sin usar seguirá apartado 48 horas
        para procesar pagos pendientes y luego volverá a estar disponible.
      </p>
      {(!online || paused) && <p role="alert">Necesitas conexión con el banco para reservar.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        className="btn primary"
        disabled={!valid || loading || !online || paused || !w || !canReserve(w)}
      >
        <LockKeyhole />
        {loading ? 'Consultando…' : 'Autorizar reserva'}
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
              Incluye {bs(f.closing)} de reservas vencidas. Próxima liberación el {date(f.releaseAt!)}.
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
        <Landmark /> Consultar bancos en ViPPO · Pruebas <ArrowRight />
      </Link>
      <h2 className="bankHeading">Resumen del banco de prueba</h2>
    </>
  )
}
