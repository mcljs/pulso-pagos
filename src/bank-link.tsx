import { useState } from 'react'
import { ArrowLeft, Landmark, MessageSquareText, RefreshCw, ShieldCheck } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { Sms } from './sms'
import { post, useWallet } from './wallet'
import { bs, date } from './format'

interface SimReport {
  at: number
  outcomes: string[]
  blocked: boolean
  claims: number
  fund: number
}

const DEMO_BANKS: [string, string][] = [
  ['0001', 'Banco Aliado A (ejemplo ilustrativo)'],
  ['0002', 'Banco Aliado B (ejemplo ilustrativo)'],
  ['0003', 'Banco Aliado C (ejemplo ilustrativo)'],
  ['0004', 'Entidad Financiera D (ejemplo ilustrativo)'],
]

const storageKey = 'pulso-sim-bank-report-v1'

function previousReport(): SimReport | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (data && Array.isArray(data.outcomes) && typeof data.at === 'number') return data
  } catch {
    // Offline cached report is optional.
  }
}

export function BankLink() {
  const { online } = useWallet()
  const [report, setReport] = useState<SimReport | undefined>(previousReport)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sms, setSms] = useState(false)

  async function runBankCheck() {
    setBusy(true)
    setError('')
    try {
      const result = await post({ scenario: true })
      const saved: SimReport = {
        at: Date.now(),
        outcomes: result.outcomes,
        blocked: Boolean(result.blocked),
        claims: result.claims,
        fund: result.fund,
      }
      setReport(saved)
      try {
        localStorage.setItem(storageKey, JSON.stringify(saved))
      } catch {
        // Ignore storage quota issues.
      }
    } catch {
      setError('El banco de prueba no respondió. Si hay una verificación previa, se muestra abajo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="credit">
      <div className="creditTop">
        <Link className="textBtn" to="/vales">
          <ArrowLeft />
          Volver a vales
        </Link>
        <Link className="textBtn" to="/banco">
          Banco
        </Link>
        <span className="network">{online ? 'En línea' : 'Sin conexión'}</span>
      </div>
      <div className="creditBody">
        <div className="creditHero">
          <span>
            <Landmark /> Pulso · Integración de piloto
          </span>
          <h1>Conexión con banco aliado</h1>
          <p>
            En esta demostración toda la liquidación ocurre contra un banco simulado. En un piloto,
            esta capa se conecta al banco aliado que custodia el saldo.
          </p>
        </div>

        <section className="panel creditBody">
          <span className="mode ensayo">Simulación bancaria · Sin dinero real</span>
          <h2>Probar servidor emisor de prueba</h2>
          <p>
            Ejecuta un ensayo aislado contra el servidor de prueba para comprobar firma, liquidación
            y detección de doble gasto. No envía datos personales ni consulta bancos reales.
          </p>
          <button className="btn primary" onClick={runBankCheck} disabled={busy || !online}>
            <RefreshCw />
            {busy ? 'Probando…' : 'Probar servidor de prueba'}
          </button>
          {!online && (
            <p className="hint">
              Sin conexión puedes revisar el último resultado guardado y seguir usando vales
              existentes.
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {report && (
            <section className="account" aria-live="polite">
              <p className="smallPrint">Última prueba · {date(report.at)} · Datos de ensayo</p>
              <h3>
                <ShieldCheck /> Resultado del ensayo
              </h3>
              <p>
                Liquidación simulada: {report.outcomes.join(' / ')} · Billetera de prueba{' '}
                {report.blocked ? 'bloqueada tras exceso' : 'activa'}.
              </p>
              <p className="smallPrint">
                Cobertura de prueba: {bs(report.claims)} · Fondo restante: {bs(report.fund)}
              </p>
            </section>
          )}
          <details>
            <summary>Entidades de ejemplo para piloto</summary>
            <p className="smallPrint">
              Nombres ilustrativos sin afiliación real. En un piloto cada entidad se conecta por su
              propio adaptador autorizado.
            </p>
            {DEMO_BANKS.map(([code, name]) => (
              <div key={code} className="line">
                <span>{code}</span>
                <strong>{name}</strong>
              </div>
            ))}
          </details>
        </section>

        <section className="panel creditBody">
          <h2>Simulación de respaldo por SMS</h2>
          <p>
            Muestra cómo se estructuraría un borrador de respaldo si hay señal celular sin datos. No
            envía SMS ni mueve dinero real.
          </p>
          <button className="btn outline" onClick={() => setSms(!sms)} aria-expanded={sms}>
            <MessageSquareText />
            {sms ? 'Cerrar simulación SMS' : 'Abrir simulación de respaldo SMS'}
          </button>
          {sms && <Sms />}
        </section>
      </div>
    </div>
  )
}
