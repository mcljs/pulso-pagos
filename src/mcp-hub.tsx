import { useState, useSyncExternalStore } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  Check,
  Copy,
  Cpu,
  KeyRound,
  Play,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react'
import { Code } from './qr'
import { RegisterKeyCard, VerifyReceiptCard } from './mcp-forms'
import './mcp-hub.css'

interface McpTool {
  name: string
  title?: string
  description: string
}
interface McpResource {
  uri: string
  name: string
  description: string
}
interface McpPrompt {
  name: string
  description: string
}

interface CatalogState {
  protocolVersion: string
  tools: McpTool[]
  resources: McpResource[]
  prompts: McpPrompt[]
}

interface Preset {
  title: string
  subtitle: string
  tool: string
  args: Record<string, unknown>
}

const PRESETS: Preset[] = [
  {
    title: 'Resolver @cafe-ejemplo',
    subtitle: 'Llave de prueba → titular enmascarado y Banco Aliado A',
    tool: 'pulso_resolve_key',
    args: { key: '@cafe-ejemplo' },
  },
  {
    title: 'Portar @comercio-demo',
    subtitle: 'Simula portabilidad hacia Banco Aliado C (0003)',
    tool: 'pulso_register_key',
    args: {
      key: '@comercio-demo',
      holder: 'Comercio Demo Central',
      bankCode: '0003',
      phone: '04000000002',
      documentType: 'J',
      documentId: '000000002',
    },
  },
  {
    title: 'Crear cobro C1 (Bs 125)',
    subtitle: 'Intención offline QR/sonido válida 15 min',
    tool: 'pulso_create_charge_intent',
    args: { merchantKey: '@cafe-ejemplo', merchantName: 'Café Ávila', amountBs: 125 },
  },
  {
    title: 'Simular borrador SMS',
    subtitle: 'Vista previa ilustrativa (no envía SMS real)',
    tool: 'pulso_prepare_sms_draft',
    args: {
      sender: 'Banco Aliado A (ejemplo)',
      recipientKey: '@cafe-ejemplo',
      amount: '125,00',
    },
  },
  {
    title: 'Simular doble gasto',
    subtitle: 'Firma ECDSA real + bloqueo + fondo de prueba',
    tool: 'pulso_simulate_double_spend',
    args: {},
  },
  {
    title: 'Listar entidades de ejemplo',
    subtitle: 'Bancos aliados ilustrativos (sin afiliación real)',
    tool: 'pulso_list_banks',
    args: {},
  },
  {
    title: 'Calcular límite de prueba',
    subtitle: 'Riesgo y comisión simulada según historial',
    tool: 'pulso_calculate_risk_limit',
    args: { settledCount: 5, blocked: false },
  },
  {
    title: 'Política Zero-Trust',
    subtitle: 'Alcance experimental y autorización humana',
    tool: 'pulso_security_policy',
    args: {},
  },
]

let rpcSeq = 1

async function rpcCall(method: string, params?: Record<string, unknown>) {
  const payload = { jsonrpc: '2.0', id: rpcSeq++, method, ...(params ? { params } : {}) }
  const started = performance.now()
  const res = await fetch('/api/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = await res.json()
  return { payload, response: json, ms: Math.round(performance.now() - started) }
}

interface StoreSnapshot {
  catalog: CatalogState | null
  loadError: string
}

let snapshot: StoreSnapshot = { catalog: null, loadError: '' }
let inflight: Promise<void> | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())

function ensureCatalog() {
  if (snapshot.catalog || inflight) return
  inflight = Promise.all([
    rpcCall('initialize', {
      protocolVersion: '2025-03-26',
      clientInfo: { name: 'pulso-web-inspector', version: '1.0.0' },
      capabilities: {},
    }),
    rpcCall('tools/list'),
    rpcCall('resources/list'),
    rpcCall('prompts/list'),
  ])
    .then(([initRes, toolsRes, resourcesRes, promptsRes]) => {
      snapshot = {
        catalog: {
          protocolVersion: initRes.response?.result?.protocolVersion ?? '2025-03-26',
          tools: toolsRes.response?.result?.tools ?? [],
          resources: resourcesRes.response?.result?.resources ?? [],
          prompts: promptsRes.response?.result?.prompts ?? [],
        },
        loadError: '',
      }
      emit()
    })
    .catch(() => {
      snapshot = {
        catalog: null,
        loadError: 'Conéctate a internet para consultar esta interfaz experimental.',
      }
      emit()
    })
    .finally(() => {
      inflight = null
    })
}

function subscribeCatalog(listener: () => void) {
  listeners.add(listener)
  ensureCatalog()
  return () => {
    listeners.delete(listener)
  }
}

function useMcpCatalog() {
  return useSyncExternalStore(subscribeCatalog, () => snapshot)
}

function ConfigCard({ endpoint }: { endpoint: string }) {
  const [mode, setMode] = useState<'http' | 'stdio'>('http')
  const [copied, setCopied] = useState(false)

  const snippet =
    mode === 'http'
      ? JSON.stringify({ mcpServers: { pulso: { url: endpoint } } }, null, 2)
      : JSON.stringify({ mcpServers: { pulso: { command: 'node', args: ['mcp/server.js'] } } }, null, 2)

  async function copyConfig() {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard failures.
    }
  }

  return (
    <section className="panel mcpCard">
      <h2>
        <Terminal />
        Integración técnica (experimental)
      </h2>
      <p>
        Configuración de referencia para conectar herramientas externas compatibles con MCP
        (JSON-RPC 2.0) usando datos de prueba.
      </p>
      <div className="mcpTabs">
        <button aria-pressed={mode === 'http'} onClick={() => setMode('http')}>
          HTTP remoto
        </button>
        <button aria-pressed={mode === 'stdio'} onClick={() => setMode('stdio')}>
          STDIO local
        </button>
      </div>
      <pre className="mcpCode">{snippet}</pre>
      <button className="btn outline" onClick={() => void copyConfig()}>
        {copied ? <Check /> : <Copy />}
        {copied ? 'Configuración copiada' : 'Copiar configuración JSON'}
      </button>
    </section>
  )
}

function CatalogCard({ catalog }: { catalog: CatalogState | null }) {
  const [tab, setTab] = useState<'tools' | 'resources' | 'prompts'>('tools')
  return (
    <section className="panel mcpCard">
      <h2>
        <Wrench />
        Capacidades experimentales
      </h2>
      <div className="mcpTabs">
        <button aria-pressed={tab === 'tools'} onClick={() => setTab('tools')}>
          Tools ({catalog?.tools.length ?? 9})
        </button>
        <button aria-pressed={tab === 'resources'} onClick={() => setTab('resources')}>
          Resources ({catalog?.resources.length ?? 4})
        </button>
        <button aria-pressed={tab === 'prompts'} onClick={() => setTab('prompts')}>
          Prompts ({catalog?.prompts.length ?? 3})
        </button>
      </div>
      <div className="mcpItemList">
        {tab === 'tools' &&
          (catalog?.tools ?? []).map((t) => (
            <div className="mcpItem" key={t.name}>
              <code>{t.name}</code>
              <span>{t.description}</span>
            </div>
          ))}
        {tab === 'resources' &&
          (catalog?.resources ?? []).map((r) => (
            <div className="mcpItem" key={r.uri}>
              <code>{r.uri}</code>
              <span>{r.description}</span>
            </div>
          ))}
        {tab === 'prompts' &&
          (catalog?.prompts ?? []).map((p) => (
            <div className="mcpItem" key={p.name}>
              <code>{p.name}</code>
              <span>{p.description}</span>
            </div>
          ))}
      </div>
    </section>
  )
}

export function McpHub() {
  const endpoint = `${window.location.origin}/api/mcp`
  const { catalog, loadError } = useMcpCatalog()
  const [keyInput, setKeyInput] = useState('@cafe-ejemplo')
  const [busy, setBusy] = useState(false)
  const [copiedUrl, setCopiedUrl] = useState(false)
  const [callError, setCallError] = useState('')
  const [output, setOutput] = useState<{
    label: string
    ms: number
    request: unknown
    response: unknown
    charge?: unknown
  } | null>(null)

  const error = callError || loadError

  async function runTool(label: string, tool: string, args: Record<string, unknown>) {
    setBusy(true)
    setCallError('')
    try {
      const res = await rpcCall('tools/call', { name: tool, arguments: args })
      const charge =
        tool === 'pulso_create_charge_intent'
          ? res.response?.result?.structuredContent?.charge
          : undefined
      setOutput({ label, ms: res.ms, request: res.payload, response: res.response, charge })
    } catch {
      setCallError('No se pudo contactar /api/mcp. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  async function copyEndpoint() {
    try {
      await navigator.clipboard.writeText(endpoint)
      setCopiedUrl(true)
      window.setTimeout(() => setCopiedUrl(false), 1800)
    } catch {
      // Ignore clipboard failures.
    }
  }

  return (
    <div className="mcpPage">
      <div className="creditTop">
        <Link to="/" className="textBtn">
          <ArrowLeft />
          Volver a Pulso
        </Link>
        <span className="network">
          <ShieldCheck />
          Línea futura / experimental
        </span>
      </div>

      <section className="mcpHero">
        <span className="mcpHeroTag">
          <Cpu />
          Línea futura / experimental · MCP
        </span>
        <h1>Interoperabilidad con asistentes (experimental)</h1>
        <p>
          Esta sección está fuera del flujo principal de pagos sin internet. Explora cómo cajas o
          asistentes podrían consultar llaves ilustrativas y verificar firmas de prueba sin
          ejecutar débitos ni mover dinero real.
        </p>
        <div className="mcpEndpoint">
          <code>{endpoint}</code>
          <button className="mcpCopyBtn" onClick={() => void copyEndpoint()}>
            {copiedUrl ? <Check /> : <Copy />}
            {copiedUrl ? 'Copiado' : 'Copiar endpoint'}
          </button>
        </div>
      </section>

      <p className="warn" role="note">
        <b>Sección experimental con datos sintéticos.</b> Ningún banco, alias o número aquí mostrado
        corresponde a una persona o entidad real. Requiere conexión a internet para las consultas al
        servidor.
      </p>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <section className="panel mcpCard">
        <h2>
          <KeyRound />
          Probar herramientas de ejemplo
        </h2>
        <form
          className="mcpSearch"
          onSubmit={(e) => {
            e.preventDefault()
            void runTool('pulso_resolve_key', 'pulso_resolve_key', { key: keyInput })
          }}
        >
          <input
            aria-label="Llave de ejemplo"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="Ej. @cafe-ejemplo o @comercio-demo"
          />
          <button className="btn primary" type="submit" disabled={busy || !keyInput.trim()}>
            <Play />
            Resolver ejemplo
          </button>
        </form>

        <div className="mcpPresetGrid">
          {PRESETS.map((p) => (
            <button
              key={p.title}
              className="mcpPreset"
              disabled={busy}
              onClick={() => void runTool(p.tool, p.tool, p.args)}
            >
              <strong>{p.title}</strong>
              <span>{p.subtitle}</span>
            </button>
          ))}
        </div>

        {output && (
          <>
            {output.charge && (
              <div className="mcpQrBox">
                <strong>QR de cobro de prueba (escanéalo en la billetera Pulso)</strong>
                <Code data={output.charge} />
              </div>
            )}
            <details open className="mcpConsole" role="status">
              <summary className="mcpConsoleHead">
                <span>Respuesta técnica · {output.label}</span>
                <span>{output.ms} ms</span>
              </summary>
              <pre>
                {JSON.stringify({ request: output.request, response: output.response }, null, 2)}
              </pre>
            </details>
          </>
        )}
      </section>

      <div className="mcpGrid">
        <RegisterKeyCard busy={busy} onRun={runTool} />
        <VerifyReceiptCard busy={busy} onRun={runTool} />
      </div>

      <div className="mcpGrid">
        <ConfigCard endpoint={endpoint} />
        <CatalogCard catalog={catalog} />
      </div>
    </div>
  )
}
