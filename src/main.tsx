import { createContext, useContext, useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
  useRouterState,
} from '@tanstack/react-router'
import {
  AudioLines,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Clock3,
  Eye,
  EyeOff,
  FlaskConical,
  History,
  Landmark,
  Pause,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Wallet,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { Statement } from './reservation'
import { balance, canReserve, init, pending, post, synchronize, useWallet } from './wallet'
import { Modal, type Flow } from './flows'
import { GuideArt, Waves } from './art'
import { bs, date, labels, time } from './format'
import { TTL } from '../packages/shared/protocol.js'
import './styles.css'
import { BankLink } from './bank-link'
import { AudioMoney } from './audio-money'
import { Vales } from './vales'
import { Diagnostic } from './diagnostic'
import { InstallBanner } from './install-pwa'
import { McpHub } from './mcp-hub'
import { NotFoundPage, PrivacyPage, TermsPage } from './legal'

function useNow(stepMs = 30000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), stepMs)
    return () => clearInterval(id)
  }, [stepMs])
  return now
}

const Context = createContext<(v: Flow) => void>(() => {})
const useOpen = () => useContext(Context)
function Header() {
  const { online, paused, problem } = useWallet()
  const open = useOpen()
  const connected = online && !problem && !paused
  const Status = paused ? Pause : connected ? Wifi : WifiOff
  return (
    <header>
      <div className="wrap bar">
        <Link className="logo" to="/">
          <img alt="" src="/icon.svg" />
          Pulso
        </Link>
        <nav aria-label="Principal">
          <Link activeOptions={{ exact: true }} to="/">
            <Wallet />
            Billetera
          </Link>
          <Link to="/actividad">
            <History />
            Actividad
          </Link>
          <Link to="/banco">
            <Landmark />
            Banco
          </Link>
        </nav>
        <div className="right">
          <button
            className={'network ' + (connected ? '' : 'offline')}
            onClick={() => open({ kind: 'network' })}
          >
            <Status />
            {paused ? 'Banco en pausa' : connected ? 'En línea' : online ? 'Sin banco' : 'Sin conexión'}
          </button>
          <button className="round" aria-label="Ayuda" onClick={() => open({ kind: 'help' })}>
            <CircleHelp />
          </button>
        </div>
      </div>
    </header>
  )
}
function describeReservation(
  w: ReturnType<typeof useWallet>['current'],
  active: boolean,
  loading: boolean,
  online: boolean,
  paused: boolean,
  now: number,
) {
  if (!w?.report) {
    return { kind: 'text' as const, label: loading ? 'Consultando saldo…' : 'Conéctate al banco' }
  }
  const cert = w.report.cert
  const left = cert ? Math.max(0, Math.floor((cert[5] - now) / 60000)) : 0
  const expiry = active
    ? 'Vence en ' + Math.floor(left / 60) + ' h ' + (left % 60) + ' min'
    : 'Validez de 24 horas'
  if (canReserve(w)) {
    return {
      kind: 'reserve' as const,
      disabled: loading || !online || paused,
      expiry: paused || !online ? 'Sin banco' : expiry,
    }
  }
  if (!cert) return { kind: 'text' as const, label: 'Sin saldo disponible' }
  const state = active
    ? 'Certificado activo'
    : now >= cert[5]
      ? 'Certificado vencido'
      : 'Saldo agotado'
  return {
    kind: 'cert' as const,
    label: w.report.blocked ? 'Billetera bloqueada' : state,
    expiry: active ? expiry : '',
  }
}

function ReservationStatus({ active, now }: { active: boolean; now: number }) {
  const { current: w, loading, online, paused } = useWallet()
  const open = useOpen()
  const view = describeReservation(w, active, loading, online, paused, now)
  if (view.kind === 'text') return <div className="valid">{view.label}</div>
  if (view.kind === 'reserve')
    return (
      <>
        <button
          className="valid activate"
          disabled={view.disabled}
          onClick={() => open({ kind: 'authorize' })}
        >
          <Landmark /> Reservar saldo <ChevronRight />
        </button>
        <div className="expiry">
          <Clock3 />
          {view.expiry}
        </div>
      </>
    )
  return (
    <>
      <button className="valid" onClick={() => open({ kind: 'certificate' })}>
        <ShieldCheck />
        {view.label}
        <ChevronRight />
      </button>
      {view.expiry && (
        <div className="expiry">
          <Clock3 />
          {view.expiry}
        </div>
      )}
    </>
  )
}
function BalanceCard({ now }: { now: number }) {
  const { current: w } = useWallet()
  const [hide, setHide] = useState(false)
  const open = useOpen()
  const bal = w ? balance(w) : 0
  const active = bal > 0
  const EyeIcon = hide ? EyeOff : Eye
  const [whole, fraction] = (w?.report ? bs(bal) : 'Bs —').split(',')
  return (
    <>
      <section className="balance">
        <Waves />
        <div className="balanceLabel">
          Saldo sin conexión (prueba)
          <button aria-label={hide ? 'Mostrar saldo' : 'Ocultar saldo'} onClick={() => setHide(!hide)}>
            <EyeIcon />
          </button>
        </div>
        <div className="total">
          {hide ? (
            '••••••'
          ) : (
            <>
              {whole}
              {fraction && <span>,{fraction}</span>}
            </>
          )}
        </div>
        <ReservationStatus active={active} now={now} />
      </section>
      <div className="actions">
        <button className="pay" disabled={!active} onClick={() => open({ kind: 'scan' })}>
          <ScanLine />
          Pagar
          <ArrowUpRight />
        </button>
        <button
          className="collect"
          disabled={!w?.report}
          onClick={() =>
            open(
              w?.charge && w.charge[5] + TTL > now
                ? { kind: 'charge', q: w.charge }
                : { kind: 'new' },
            )
          }
        >
          <QrCode />
          Cobrar
          <ArrowDownLeft />
        </button>
      </div>
      <SyncBar active={active} />
    </>
  )
}
function describeSync(
  installed: boolean,
  hasReport: boolean,
  active: boolean,
  offlineState: string,
  offlineLabel: string,
) {
  if (installed && hasReport) return active ? 'Lista sin internet' : 'Lista para cobrar'
  if (installed) return 'Lista sin internet'
  return offlineState === 'checking' ? 'Preparando modo sin internet…' : offlineLabel
}

function describeSyncAction(loading: boolean, count: number, lastSync?: number) {
  if (loading) return 'Sincronizando…'
  if (count) return count + ' por liquidar'
  return lastSync ? 'Sincronizado ' + time(lastSync) : 'Sincronizar'
}

function SyncBar({ active }: { active: boolean }) {
  const { current: w, online, paused, installed, offlineState, offlineLabel, loading } = useWallet()
  const open = useOpen()
  const count = w ? new Set(pending(w).map((e) => e.payment[1][1])).size : 0
  const statusText = describeSync(installed, !!w?.report, active, offlineState, offlineLabel)
  const actionText = describeSyncAction(loading, count, w?.lastSync)
  return (
    <div className="sync">
      <button onClick={() => open({ kind: installed ? 'network' : 'help' })}>
        <span className={installed ? 'dot' : 'dot wait'} />
        {statusText}
      </button>
      <button
        disabled={loading}
        onClick={() => (!online || paused ? open({ kind: 'network' }) : synchronize())}
      >
        <RefreshCw className={loading ? 'spin' : ''} />
        {actionText}
      </button>
    </div>
  )
}
function HistoryList({ all = false }: { all?: boolean }) {
  const { current: w } = useWallet()
  const open = useOpen()
  const [filter, setFilter] = useState('Todos')
  const items = [
    ...(w?.entries ?? []).map((e) => ({
      at: e.payment[3],
      id: e.direction + e.payment[1][1],
      dir: e.direction,
      amount: e.payment[1][4],
      name: e.payment[1][3],
      status: labels[e.status],
      flow: { kind: 'receipt', entry: e } as Flow,
    })),
    ...(w?.reserves ?? []).map((c) => ({
      at: c[4],
      id: c[1],
      dir: 'fund',
      amount: c[3],
      name: 'Saldo apartado',
      status: 'Banco de prueba',
      flow: { kind: 'reserve', cert: c } as Flow,
    })),
  ]
    .sort((a, b) => b.at - a.at)
    .filter(
      (i) =>
        !all ||
        filter === 'Todos' ||
        (filter === 'Pagos' && i.dir === 'out') ||
        (filter === 'Cobros' && i.dir === 'in') ||
        (filter === 'Por liquidar' && i.status === filter),
    )
  return (
    <section className="history">
      {all ? (
        <div className="filters">
          {['Todos', 'Pagos', 'Cobros', 'Por liquidar'].map((x) => (
            <button key={x} aria-pressed={filter === x} onClick={() => setFilter(x)}>
              {x}
            </button>
          ))}
        </div>
      ) : (
        <div className="sectionTitle">
          <h2>Actividad reciente</h2>
          <Link to="/actividad">
            Ver todo <ChevronRight />
          </Link>
        </div>
      )}
      <div className="panel list">
        {!items.length && <p className="empty">Sin movimientos para mostrar.</p>}
        {items.slice(0, all ? undefined : 4).map((i) => {
          const Icon = i.dir === 'fund' ? Landmark : i.dir === 'in' ? ArrowDownLeft : ArrowUpRight
          return (
            <button className="row" key={i.id} onClick={() => open(i.flow)}>
              <span className={'circle ' + i.dir}>
                <Icon />
              </span>
              <span className="rowlabel">
                <strong>{i.name}</strong>
                <small>{i.status}</small>
              </span>
              <span className="rowamt">
                <strong className={i.dir === 'out' ? '' : 'green'}>
                  {i.dir === 'out' ? '−' : '+'}
                  {bs(i.amount)}
                </strong>
                <small>{date(i.at)}</small>
              </span>
              <ChevronRight />
            </button>
          )
        })}
      </div>
    </section>
  )
}
function Guide() {
  const open = useOpen(),
    { current } = useWallet()
  return (
    <aside className="panel guide">
      <div className="illustration">
        <GuideArt />
      </div>
      <div className="guideBody">
        <h2>Prueba sin internet</h2>
        <ol>
          <li>
            <span>1</span>
            <div>
              <b>Reserva saldo con internet</b>
              <p>El comprador elige el monto. Luego activa el modo avión en ambos equipos.</p>
            </div>
          </li>
          <li>
            <span>2</span>
            <div>
              <b>Genera y firma el cobro</b>
              <p>Usa el QR o elige «Usar sonido» en ambos equipos.</p>
            </div>
          </li>
          <li>
            <span>3</span>
            <div>
              <b>Verifica el pago</b>
              <p>Recibe la firma en la caja y reconecta para consultar el abono.</p>
            </div>
          </li>
        </ol>
        <button
          className="btn outline"
          disabled={!current || !balance(current)}
          onClick={() => open({ kind: 'practice' })}
        >
          <Smartphone />
          Probar en este equipo
          <ArrowRight />
        </button>
      </div>
    </aside>
  )
}
function Title({ name }: { name: string }) {
  return (
    <div className="title">
      <h1>{name}</h1>
      <span className="badge">
        <FlaskConical />
        Modo de prueba
      </span>
    </div>
  )
}
function Home() {
  const { current: w } = useWallet()
  const open = useOpen()
  const now = useNow()
  return (
    <>
      <Title name="Mi billetera" />
      <InstallBanner />
      <Link className="valeLink acoustic" to="/sonido">
        <AudioLines /> Cobro diferido por sonido (simulación) <ArrowRight />
      </Link>
      <Link className="valeLink" to="/vales">
        <QrCode /> Pagar sin señal · Vale prepago <ArrowRight />
      </Link>
      <div className="grid">
        <div>
          <BalanceCard now={now} />
          {w?.charge && w.charge[5] + TTL > now && (
            <button
              className="btn outline opened"
              onClick={() => open({ kind: 'charge', q: w.charge! })}
            >
              <QrCode />
              Retomar cobro de {bs(w.charge[4])}
              <ChevronRight />
            </button>
          )}
          <HistoryList />
        </div>
        <Guide />
      </div>
    </>
  )
}
function Activity() {
  return (
    <>
      <Title name="Actividad" />
      <HistoryList all />
    </>
  )
}
function Bank() {
  const open = useOpen()
  const { current: w, online, paused } = useWallet()
  const [output, setOutput] = useState('')
  const stats = w?.report?.stats
  async function simulate() {
    setOutput('Ejecutando…')
    try {
      const result = await post({ scenario: true })
      setOutput(
        'De Bs 2.000,00, el café cobró Bs 1.500,00. El abasto presentó otros Bs 800,00. El banco ' +
          (result.blocked ? 'bloqueó la billetera' : 'revisó la billetera') +
          ' y el fondo cubrió ' +
          bs(result.claims) +
          '. Fondo restante en este ejercicio: ' +
          bs(result.fund) +
          '.',
      )
    } catch {
      setOutput('No se pudo conectar al banco. Vuelve a intentarlo.')
    }
  }
  return (
    <>
      <Title name="Mi banco" />
      <p>Estas dos cuentas simulan la compra y el abono por QR o sonido. No se mueve dinero real.</p>
      <Statement open={() => open({ kind: 'authorize' })} />
      {w?.report?.mode === 'temporary' && (
        <p className="hint">
          Servidor temporal. Los movimientos del banco pueden perderse o diferir entre instancias.
          Conecta Neon para compartir un registro persistente.
        </p>
      )}
      {stats && (
        <>
          <div className="metrics">
            <div>
              <CheckCheck />
              <span>Pagos liquidados</span>
              <b>{stats.settled}</b>
            </div>
            <div>
              <ShieldCheck />
              <span>Alertas de doble gasto</span>
              <b>{stats.alerts}</b>
            </div>
            <div>
              <Landmark />
              <span>Fondo de garantía</span>
              <b>{bs(stats.fund)}</b>
            </div>
          </div>
          <div className="bankBody">
            <section className="panel">
              <h2>Riesgo y cobertura</h2>
              <p>
                El fondo empieza con Bs 10.000. La comisión simulada es del 1 % y baja al 0,5 % tras
                cinco pagos del comprador. La comisión se descuenta del abono al comercio. La reserva
                objetivo suma ese porcentaje del límite de cada billetera sin bloqueo.
              </p>
              {Object.entries({
                'Límite de este equipo': stats.limit,
                'Comisiones acumuladas': stats.fees,
                'Pagos cubiertos': stats.claims,
                'Reserva objetivo': stats.target,
              }).map(([key, value]) => (
                <div key={key} className="line">
                  <span>{key}</span>
                  <strong>{bs(value)}</strong>
                </div>
              ))}
            </section>
            <section className="panel">
              <h2>Ensayo de doble gasto</h2>
              <p>
                Dos comercios aceptan pagos firmados que juntos superan el mismo saldo. Este ensayo usa
                una billetera y un fondo independientes.
              </p>
              <button
                className="btn primary"
                disabled={!online || paused || output === 'Ejecutando…'}
                onClick={simulate}
              >
                Simular doble gasto <ArrowRight />
              </button>
              {output && (
                <p className="hint" role="status">
                  {output}
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </>
  )
}
function App() {
  const credit = useRouterState({
    select: (s) =>
      s.location.pathname.startsWith('/vales') ||
      s.location.pathname === '/sonido' ||
      s.location.pathname === '/mcp' ||
      s.location.pathname === '/terminos' ||
      s.location.pathname === '/privacidad' ||
      s.location.pathname === '/404',
  })
  if (credit)
    return (
      <main className="wrap">
        <Outlet />
      </main>
    )
  return <WalletApp />
}
function WalletApp() {
  useEffect(() => {
    void synchronize()
  }, [])
  const [flow, setFlow] = useState<Flow | null>(null)
  const { problem, current, online, paused } = useWallet()
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || !event.shiftKey) return
      if (!flow && event.code === 'KeyD' && current && balance(current)) {
        event.preventDefault()
        setFlow({ kind: 'practice' })
      }
      if (
        event.key === 'Enter' &&
        flow &&
        (flow.kind === 'practice' || ('solo' in flow && flow.solo) || flow.kind === 'receipt')
      ) {
        event.preventDefault()
        document.querySelector<HTMLButtonElement>('dialog[open] .btn.primary')?.click()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [flow, current])
  return (
    <Context.Provider value={setFlow}>
      <Header />
      <main className="wrap">
        {problem && online && !paused && (
          <p className="hint" role="alert">
            {problem}{' '}
            <button className="textBtn" onClick={() => (current ? synchronize() : location.reload())}>
              Reintentar
            </button>
          </p>
        )}
        <Outlet />
        <footer>
          <span>
            <ShieldCheck /> Simulación bancaria · Sin dinero real
          </span>
          <div className="footerLinks">
            <Link className="footerLink" to="/terminos">
              Términos
            </Link>
            <Link className="footerLink" to="/privacidad">
              Privacidad
            </Link>
            <Link className="footerLink" to="/mcp">
              Línea futura (MCP)
            </Link>
            <a className="footerLink" href="/presentacion/">
              Presentación
            </a>
          </div>
        </footer>
      </main>
      {flow && <Modal key={flow.kind} flow={flow} open={setFlow} close={() => setFlow(null)} />}
    </Context.Provider>
  )
}

if (location.pathname === '/prueba') {
  history.replaceState(null, '', '/#/prueba')
} else if (location.pathname !== '/' && location.pathname !== '/index.html') {
  history.replaceState(null, '', '/#/404')
}
const root = createRootRoute({ component: App, notFoundComponent: NotFoundPage })
const routeTree = root.addChildren([
  createRoute({ getParentRoute: () => root, path: '/', component: Home }),
  createRoute({ getParentRoute: () => root, path: '/sonido', component: AudioMoney }),
  createRoute({ getParentRoute: () => root, path: '/mcp', component: McpHub }),
  createRoute({ getParentRoute: () => root, path: '/vales', component: Vales }),
  createRoute({ getParentRoute: () => root, path: '/vales/bancos', component: BankLink }),
  createRoute({ getParentRoute: () => root, path: '/actividad', component: Activity }),
  createRoute({ getParentRoute: () => root, path: '/prueba', component: Diagnostic }),
  createRoute({ getParentRoute: () => root, path: '/banco', component: Bank }),
  createRoute({ getParentRoute: () => root, path: '/terminos', component: TermsPage }),
  createRoute({ getParentRoute: () => root, path: '/privacidad', component: PrivacyPage }),
  createRoute({ getParentRoute: () => root, path: '/404', component: NotFoundPage }),
])
const router = createRouter({
  routeTree,
  history: createHashHistory(),
  defaultNotFoundComponent: NotFoundPage,
})
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
void init()
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />)
