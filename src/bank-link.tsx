import { useState } from 'react'
import { ArrowLeft, Landmark, MessageSquareText, RefreshCw } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { Sms } from './sms'
import { useWallet } from './wallet'
import { date } from './format'

type Result = {
  code: number | null
  http?: number
  count?: number
  banks?: string[]
  directory?: [string, string][]
}
type Report = { sandbox: true; at: number; catalog: Result; bdv: Result; banesco: Result }
const names: Record<string, string> = {
  '0102': 'Banco de Venezuela',
  '0105': 'Mercantil',
  '0134': 'Banesco',
}
const storageKey = 'pulso-vippo-report-v1'
function previousReport(): Report | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (data?.sandbox && data.catalog && data.bdv && data.banesco) return data
  } catch {
    /* The offline copy is optional. */
  }
}
function outcome(r: Result) {
  return r.code === null ? 'Sin respuesta válida' : 'HTTP ' + r.http + ' · Código ' + r.code
}
function Directory({ entries }: { entries: [string, string][] }) {
  const [filter, setFilter] = useState('')
  const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const filtered = entries.filter(([code, name]) =>
    normalize(code + ' ' + name).includes(normalize(filter.trim())),
  )
  return (
    <details>
      <summary>Ver todos los bancos</summary>
      <p>Este catálogo de prueba no acredita que cada banco admita reservas o cobros en Pulso.</p>
      <input
        type="search"
        aria-label="Buscar banco"
        placeholder="Nombre o código"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {filtered.map(([code, name]) => (
        <div key={code} className="line">
          <span>{code}</span>
          <strong>{name}</strong>
        </div>
      ))}
      {!filtered.length && <p role="status">Sin coincidencias.</p>}
    </details>
  )
}
function Results({ report }: { report: Report }) {
  const { catalog, bdv, banesco } = report
  return (
    <section className="account" aria-live="polite">
      <p className="smallPrint">Última consulta · {date(report.at)} · Datos de prueba</p>
      <h3>Catálogo de bancos</h3>
      <p>
        {catalog.code === 0
          ? catalog.count + ' entidades · ' + catalog.banks?.map((id) => names[id]).join(', ')
          : 'Catálogo no disponible'}
      </p>
      <p className="smallPrint">{outcome(catalog)}</p>
      {catalog.directory && <Directory entries={catalog.directory} />}
      <h3>Banco de Venezuela · Cuentas</h3>
      <p>
        {bdv.code === 0
          ? 'Cuentas afiliadas al comercio de prueba · ' + bdv.count
          : 'No se obtuvo el número de cuentas.'}
      </p>
      <p className="smallPrint">{outcome(bdv)}</p>
      <h3>Banesco · Pago Móvil de Bs 10,00</h3>
      <p className="warn">
        {banesco.code === -57
          ? 'Referencia de prueba no encontrada.'
          : banesco.code === -56
            ? 'Referencia ya validada.'
            : banesco.code === 0
              ? 'Coincidencia de prueba.'
              : 'Sin confirmación de pago.'}{' '}
        No se acreditó saldo.
      </p>
      <p className="smallPrint">{outcome(banesco)} · Referencia ficticia terminada en 1234</p>
    </section>
  )
}
export function BankLink() {
  const { online } = useWallet()
  const [report, setReport] = useState(previousReport)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sms, setSms] = useState(false)
  async function consult() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/vippo', {
        method: 'POST',
        headers: { 'X-Pulso-Test': 'vippo' },
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
      })
      const data = await res.json()
      if (!res.ok || data.sandbox !== true || !data.catalog || !data.bdv || !data.banesco) throw Error()
      setReport(data)
      try {
        localStorage.setItem(storageKey, JSON.stringify(data))
      } catch {
        setError('No se pudo guardar una copia de la consulta.')
      }
    } catch {
      setError(
        'ViPPO no respondió. No se acreditó saldo. Si hay una consulta anterior, se muestra con su fecha.',
      )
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
            <Landmark /> Pulso · Pago Móvil
          </span>
          <h1>Recarga antes de salir</h1>
          <p>
            El comercio comprueba el ingreso cuando tiene conexión. Luego puedes usar el vale sin señal
            en esa caja.
          </p>
        </div>
        <section className="panel creditBody">
          <span className="mode ensayo">ViPPO · Entorno de pruebas</span>
          <h2>Probar conexión bancaria</h2>
          <p>
            Consulta el catálogo, las cuentas de prueba del BDV y una referencia ficticia de Banesco. No
            se envían datos tuyos ni se mueve dinero.
          </p>
          <button className="btn primary" onClick={consult} disabled={busy || !online}>
            <RefreshCw />
            {busy ? 'Consultando…' : 'Consultar ViPPO'}
          </button>
          {!online && (
            <p className="hint">
              Sin red solo puedes consultar el último resultado guardado y usar vales existentes.
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {report && <Results report={report} />}
        </section>
        <section className="panel creditBody">
          <h2>Anticipo por Pago Móvil</h2>
          <p>
            Si ya pagaste, evita repetir la operación. El comercio debe verificar el abono en su cuenta
            y guardar la referencia en{' '}
            <b>Soy comercio → Registrar saldo → Anticipo recibido → Pago Móvil</b>.
          </p>
          <button className="btn outline" onClick={() => setSms(!sms)} aria-expanded={sms}>
            <MessageSquareText />
            {sms ? 'Cerrar borrador' : 'Preparar SMS bancario real'}
          </button>
          {sms && <Sms />}
        </section>
      </div>
    </div>
  )
}
