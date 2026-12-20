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
    title: 'Resolver @cafeavila',
    subtitle: 'Llave Pulso → titular enmascarado y BDV',
    tool: 'pulso_resolve_key',
    args: { key: '@cafeavila' },
  },
  {
    title: 'Portar @areperacentral',
    subtitle: 'Portabilidad de llave hacia Mercantil (0105)',
    tool: 'pulso_register_key',
    args: {
      key: '@areperacentral',
      holder: 'Arepera Central Caracas',
      bankCode: '0105',
      phone: '04241987654',
      documentType: 'J',
      documentId: '309876543',
    },
  },
  {
    title: 'Crear cobro C1 (Bs 125)',
    subtitle: 'Intención offline QR/sonido válida 15 min',
    tool: 'pulso_create_charge_intent',
    args: { merchantKey: '@cafeavila', merchantName: 'Café Ávila', amountBs: 125 },
  },
  {
    title: 'Tasa oficial BCV (USD/EUR)',
    subtitle: 'Tipo de cambio oficial en vivo y conversión $10 → Bs',
    tool: 'pulso_bcv_rate',
    args: { amount: 10, currency: 'USD' },
  },
  {
    title: 'SMS BDV 2661 desde @cafeavila',
    subtitle: 'Resuelve llave → borrador PagomóvilBDV sin OTP',
    tool: 'pulso_prepare_sms_draft',
    args: { sender: 'Banco de Venezuela', recipientKey: '@cafeavila', amount: '125,00' },
  },
  {
    title: 'SMS Banesco 2846 (@cafeavila)',
    subtitle: 'Resuelve llave → SMS al 2846 sin OTP',
    tool: 'pulso_prepare_sms_draft',
    args: { sender: 'Banesco', recipientKey: '@cafeavila', amount: '125,00' },
  },
  {
    title: 'Simular doble gasto',
    subtitle: 'Firma ECDSA real + bloqueo + fondo de garantía',
    tool: 'pulso_simulate_double_spend',
    args: {},
  },
  {
    title: 'Sandbox ViPPO en vivo',
    subtitle: 'Consulta catálogo real y validación bancaria',
    tool: 'pulso_validate_vippo_sandbox',
    args: {},
  },
  {
    title: 'Listar 24 bancos VE',
    subtitle: 'Códigos SUDEBAN y canales SMS activos',
    tool: 'pulso_list_banks',
    args: {},
  },
  {
    title: 'Política Zero-Trust',
    subtitle: 'Human-in-the-Loop y marco BCV / SUDEBAN',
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
        loadError: 'Conéctate a internet para consultar el servidor MCP en vivo.',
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
      ? JSON.stringify(
          {
            mcpServers: {
              pulso: {
                url: endpoint,
              },
            },
          },
          null,
          2,
        )
      : JSON.stringify(
          {
            mcpServers: {
              pulso: {
                command: 'node',
                args: ['mcp/server.js'],
              },
            },
          },
          null,
          2,
        )

  async function copyConfig() {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  }

  return (
    <section className="panel mcpCard">
      <h2>
        <Terminal />
        Conectar desde tu agente IA
      </h2>
      <p>
        Compatible con Claude Desktop, Cursor, Windsurf, VS Code y clientes MCP estándar (JSON-RPC
        2.0).
      </p>
      <div className="mcpTabs">
        <button aria-pressed={mode === 'http'} onClick={() => setMode('http')}>
          HTTP remoto (Vercel)
        </button>
        <button aria-pressed={mode === 'stdio'} onClick={() => setMode('stdio')}>
          STDIO local (Node 24)
        </button>
      </div>
      <pre className="mcpCode">{snippet}</pre>
      <button className="btn outline" onClick={() => void copyConfig()}>
        {copied ? <Check /> : <Copy />}
        {copied ? 'Configuración copiada' : 'Copiar JSON de configuración'}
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
        Capacidades expuestas
      </h2>
      <div className="mcpTabs">
        <button aria-pressed={tab === 'tools'} onClick={() => setTab('tools')}>
          Tools ({catalog?.tools.length ?? 11})
        </button>
        <button aria-pressed={tab === 'resources'} onClick={() => setTab('resources')}>
          Resources ({catalog?.resources.length ?? 5})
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
  const [keyInput, setKeyInput] = useState('@cafeavila')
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
      // Ignore clipboard failures in restricted contexts.
    }
  }

  return (
    <div className="mcpPage">
      <div className="creditTop">
        <Link to="/" className="textBtn">
          <ArrowLeft />
          Pulso
        </Link>
        <span className="network">
          <ShieldCheck />
          MCP {catalog?.protocolVersion ?? '2025-03-26'} · Zero-Trust
        </span>
      </div>

      <section className="mcpHero">
        <span className="mcpHeroTag">
          <Cpu />
          Model Context Protocol · Finanzas agénticas
        </span>
        <h1>Pulso MCP para Venezuela</h1>
        <p>
          Conecta asistentes de IA, bots comerciales y sistemas de caja con Llaves Pulso (estilo
          Bre-B con titular enmascarado y portabilidad), cobros offline ECDSA P-256, borradores SMS
          y validación bancaria ViPPO, sin permitir débitos autónomos.
        </p>
        <div className="mcpEndpoint">
          <code>{endpoint}</code>
          <button className="mcpCopyBtn" onClick={() => void copyEndpoint()}>
            {copiedUrl ? <Check /> : <Copy />}
            {copiedUrl ? 'Copiado' : 'Copiar URL MCP'}
          </button>
        </div>
      </section>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <section className="panel mcpCard">
        <h2>
          <KeyRound />
          Probar herramientas MCP en vivo
        </h2>
        <form
          className="mcpSearch"
          onSubmit={(e) => {
            e.preventDefault()
            void runTool('pulso_resolve_key', 'pulso_resolve_key', { key: keyInput })
          }}
        >
          <input
            aria-label="Llave Pulso"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="Ej. @cafeavila, @farmaciabolivar o 04141234567"
          />
          <button className="btn primary" type="submit" disabled={busy || !keyInput.trim()}>
            <Play />
            Resolver llave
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
                <strong>QR real generado por MCP (escanéalo con la app Pulso)</strong>
                <Code data={output.charge} />
              </div>
            )}
            <div className="mcpConsole" role="status">
              <div className="mcpConsoleHead">
                <span>JSON-RPC 2.0 · {output.label}</span>
                <span>{output.ms} ms</span>
              </div>
              <pre>{JSON.stringify({ request: output.request, response: output.response }, null, 2)}</pre>
            </div>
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
