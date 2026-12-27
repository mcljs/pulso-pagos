import { existsSync, readFileSync } from 'node:fs'
import {
  DAY,
  SETTLEMENT_GRACE,
  TTL,
  parse,
  request,
  uid,
  verify,
} from '../packages/shared/protocol.js'
import { SIMULATED_SENDERS, draft } from '../packages/shared/sms.js'
import { risk, scenario } from './ledger.js'
import {
  EXAMPLE_BANKS,
  findBank,
  listKeys,
  registerOrPortKey,
  resolveKey,
  resolveKeyRouting,
} from './directory.js'

export const MCP_PROTOCOL_VERSION = '2025-03-26'

export const SERVER_INFO = {
  name: 'pulso-mcp',
  version: '1.0.0',
  title: 'Pulso MCP (Línea futura / experimental)',
}

export const SERVER_INSTRUCTIONS = [
  'Servidor MCP experimental de Pulso para interoperabilidad con asistentes y cajas.',
  'Opera exclusivamente con datos de simulación: directorio experimental de llaves, cobros offline ECDSA P-256, borradores SMS simulados y evaluación de riesgo.',
  'Regla Zero-Trust: ninguna herramienta ejecuta débitos bancarios, envía SMS reales ni solicita claves temporales (OTP). El usuario siempre autoriza en su dispositivo.',
].join(' ')

const ZERO_TRUST_POLICY = {
  model: 'Zero-Trust / Human-in-the-Loop (Línea futura experimental)',
  guarantees: [
    'Ninguna herramienta MCP ejecuta débitos automáticos, envía SMS reales ni custodia fondos.',
    'Las intenciones de cobro (C1) vencen en 15 minutos y requieren firma ECDSA P-256 del dispositivo del comprador.',
    'Las vistas previas de respaldo SMS son puramente ilustrativas y jamás solicitan claves temporales (OTP).',
    'El directorio experimental devuelve datos sintéticos enmascarados.',
    'La verificación criptográfica comprueba monto, comercio y nonce único, rechazando comprobantes reutilizados.',
  ],
  pilotScope: {
    status: 'Experimental / fuera del flujo principal de demostración',
    productionPath:
      'Integración prevista únicamente mediante piloto autorizado junto a una entidad financiera aliada.',
  },
}

const PROTOCOL_SPEC = {
  name: 'Pulso Offline Protocol v1',
  cryptography: {
    algorithm: 'ECDSA',
    curve: 'P-256',
    hash: 'SHA-256',
    storage: 'Web Crypto API (claves privadas no exportables en IndexedDB)',
  },
  transports: [
    { id: 'qr', description: 'Códigos QR compactos JSON-array con corrección optimizada' },
    {
      id: 'audio',
      description: 'Transmisión acústica ggwave (48 kHz) con cifrado ECDH P-256 + AES-GCM en cobros diferidos',
    },
    { id: 'sms_simulado', description: 'Simulación ilustrativa de canal de respaldo por texto (sin envío real)' },
  ],
  messages: {
    C1: ['C1', 'nonce(16)', 'merchantId(16)', 'merchantName(1..30)', 'amountCents(int)', 'issuedAtMs'],
    B1: ['B1', 'certId(16)', 'walletPubKey(87)', 'limitCents(int)', 'issuedAtMs', 'expiresAtMs', 'issuerSig(86)'],
    P1: ['P1', 'C1', 'B1', 'signedAtMs', 'buyerSig(86)'],
  },
  windowsMs: {
    chargeTtl: TTL,
    certificateTtl: DAY,
    settlementGrace: SETTLEMENT_GRACE,
  },
}

function defaultIssuerPublicKey() {
  try {
    if (existsSync('.data/deploy-key.json')) {
      return JSON.parse(readFileSync('.data/deploy-key.json', 'utf8')).public ?? null
    }
  } catch {
    // Ignore missing deploy key in stateless environments.
  }
  return null
}

function formatBs(cents) {
  return (
    'Bs ' +
    (cents / 100).toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  )
}

function parseAmountToCents(amountBs) {
  if (typeof amountBs === 'number') {
    if (!Number.isFinite(amountBs) || amountBs <= 0) throw new Error('Monto inválido.')
    return Math.round(amountBs * 100)
  }
  const clean = String(amountBs ?? '').trim().replace(',', '.')
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(clean)) {
    throw new Error('Escribe el monto en bolívares con hasta 2 decimales (ej. 125.00).')
  }
  return Math.round(Number(clean) * 100)
}

export const TOOLS = [
  {
    name: 'pulso_resolve_key',
    title: 'Resolver llave de ejemplo (experimental)',
    description:
      'Resuelve una llave sintética de demostración (@cafe-ejemplo, @comercio-demo) hacia un banco aliado ilustrativo con titular enmascarado.',
    inputSchema: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: 'Llave de demostración a consultar. Ejemplos: @cafe-ejemplo, @comercio-demo',
        },
      },
      required: ['key'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_register_key',
    title: 'Registrar o portar llave de ejemplo',
    description:
      'Registra una llave experimental o simula portabilidad entre bancos aliados de ejemplo (0001 a 0004).',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Llave de ejemplo (ej. @tienda-demo)' },
        holder: { type: 'string', description: 'Nombre ilustrativo del comercio (2 a 40 caracteres)' },
        bankCode: { type: 'string', description: 'Código ilustrativo de 4 dígitos (0001 a 0004)' },
        phone: { type: 'string', description: 'Teléfono de prueba (11 dígitos iniciando en 04)' },
        documentType: { type: 'string', enum: ['V', 'E', 'J'], description: 'Tipo de documento de ejemplo' },
        documentId: { type: 'string', description: 'Número de ejemplo (5 a 10 dígitos)' },
      },
      required: ['key', 'holder', 'bankCode', 'phone', 'documentType', 'documentId'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_list_banks',
    title: 'Listar bancos aliados de ejemplo',
    description: 'Lista las entidades financieras ilustrativas usadas en la simulación (sin afiliación real).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Filtro opcional por nombre o código (ej. 0001)' },
        onlySmsSupported: {
          type: 'boolean',
          description: 'Si es true, filtra las entidades con vista previa SMS simulada.',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_create_charge_intent',
    title: 'Crear intención de cobro offline (C1)',
    description:
      'Genera una orden de cobro de prueba Pulso C1 válida por 15 minutos (lista para QR o sonido). No debita dinero: requiere firma humana en el dispositivo.',
    inputSchema: {
      type: 'object',
      properties: {
        merchantName: {
          type: 'string',
          description: 'Nombre del comercio de prueba (1 a 30 caracteres).',
        },
        merchantKey: {
          type: 'string',
          description: 'Llave experimental opcional (ej. @cafe-ejemplo).',
        },
        merchantId: {
          type: 'string',
          description: 'Identificador opcional de caja de 16 caracteres URL-safe.',
        },
        amountBs: {
          type: ['number', 'string'],
          description: 'Monto de prueba en bolívares (entre 0.01 y 2000.00).',
        },
      },
      required: ['amountBs'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'pulso_verify_offline_receipt',
    title: 'Verificar comprobante firmado offline (P1)',
    description:
      'Verifica criptográficamente un comprobante P1 de Pulso (ECDSA P-256 + certificado B1 + vigencia + límite + correspondencia con cobro C1).',
    inputSchema: {
      type: 'object',
      properties: {
        receipt: { description: 'Comprobante P1 como JSON string o arreglo.' },
        expectedCharge: { description: 'Cobro C1 esperado (opcional) para comprobar unicidad.' },
        issuerPublicKey: {
          type: 'string',
          description: 'Clave pública del emisor (87 chars). Si se omite, usa el emisor de prueba activo.',
        },
      },
      required: ['receipt'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_prepare_sms_draft',
    title: 'Simular borrador de respaldo SMS',
    description:
      'Genera una vista previa simulada de respaldo SMS usando bancos aliados de ejemplo. No envía mensajes ni mueve dinero real.',
    inputSchema: {
      type: 'object',
      properties: {
        sender: { type: 'string', enum: SIMULATED_SENDERS, description: 'Banco aliado de ejemplo' },
        recipientKey: {
          type: 'string',
          description: 'Llave de ejemplo destino (ej. @cafe-ejemplo).',
        },
        bank: { type: 'string', description: 'Código ilustrativo de 4 dígitos (0001 a 0004)' },
        phone: { type: 'string', description: 'Teléfono de prueba (11 dígitos iniciando en 04)' },
        documentType: { type: 'string', enum: ['V', 'E', 'J'], description: 'Tipo de documento de ejemplo' },
        documentId: { type: 'string', description: 'Número de ejemplo' },
        amount: { type: 'string', description: 'Monto de prueba en Bs (ej. 125,00)' },
        owner: { type: 'string', description: 'Solo Banco Aliado C: documento de ejemplo con letra' },
        account: {
          type: 'string',
          enum: ['CA1', 'CA2', 'CC1', 'CC2'],
          description: 'Solo Banco Aliado C: cuenta de ejemplo',
        },
      },
      required: ['sender', 'amount'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_calculate_risk_limit',
    title: 'Calcular límite offline y riesgo simulado',
    description:
      'Calcula el cupo máximo offline de prueba, la comisión simulada (1,0% o 0,5%) y la exposición al fondo de garantía.',
    inputSchema: {
      type: 'object',
      properties: {
        settledCount: { type: 'integer', minimum: 0, description: 'Pagos de prueba liquidados sin incidencias' },
        blocked: { type: 'boolean', description: 'Indica si la billetera de prueba está bloqueada' },
      },
      required: ['settledCount'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_simulate_double_spend',
    title: 'Simular detección criptográfica de doble gasto',
    description:
      'Ejecuta una simulación aislada con claves ECDSA P-256 frescas donde dos comercios presentan pagos que superan el saldo reservado, mostrando el bloqueo y la cobertura del fondo de prueba.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'pulso_security_policy',
    title: 'Consultar política Zero-Trust de Pulso',
    description:
      'Devuelve las garantías de seguridad Zero-Trust / Human-in-the-Loop y el alcance experimental del servidor MCP.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
]

export const RESOURCES = [
  {
    uri: 'pulso://banks/examples',
    name: 'Bancos aliados de ejemplo (simulación)',
    description: 'Catálogo ilustrativo de entidades financieras de prueba sin afiliación real.',
    mimeType: 'application/json',
  },
  {
    uri: 'pulso://directory/keys',
    name: 'Directorio experimental de Llaves Pulso',
    description: 'Listado sintético y enmascarado de llaves de demostración.',
    mimeType: 'application/json',
  },
  {
    uri: 'pulso://protocol/spec',
    name: 'Especificación del Protocolo Pulso',
    description: 'Esquema criptográfico ECDSA P-256, mensajes C1/B1/P1, QR, sonido y ventanas de liquidación.',
    mimeType: 'application/json',
  },
  {
    uri: 'pulso://security/zero-trust',
    name: 'Política Zero-Trust de la demostración',
    description: 'Controles de seguridad para agentes y separación estricta entre simulación y piloto.',
    mimeType: 'application/json',
  },
]

export const PROMPTS = [
  {
    name: 'cobrar_comercio',
    description: 'Flujo de demostración para generar una intención C1 y verificar la firma P1 sin aceptar capturas.',
    arguments: [
      { name: 'llave', description: 'Llave de ejemplo (ej. @cafe-ejemplo)', required: true },
      { name: 'monto_bs', description: 'Monto de prueba en bolívares (ej. 125.00)', required: true },
    ],
  },
  {
    name: 'conciliar_sin_internet',
    description: 'Explica el canal de demostración según conectividad (QR offline, sonido o simulación SMS).',
    arguments: [
      { name: 'conectividad', description: 'Estado actual: sin_senal | solo_sms | con_datos', required: true },
    ],
  },
  {
    name: 'auditar_riesgo_offline',
    description: 'Audita límites de prueba, comisión simulada y detección de doble gasto con simulación criptográfica.',
    arguments: [
      { name: 'pagos_previos', description: 'Cantidad de pagos de prueba liquidados sin incidencias', required: false },
    ],
  },
]

function toolOk(summary, data) {
  return {
    content: [{ type: 'text', text: `${summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
    isError: false,
  }
}

function toolErr(message) {
  return {
    content: [{ type: 'text', text: `Error: ${message}` }],
    isError: true,
  }
}

async function executeTool(name, args = {}) {
  switch (name) {
    case 'pulso_resolve_key': {
      const result = resolveKey(args.key)
      if (!result) {
        return toolErr(
          `No existe la llave "${args.key}" en el directorio experimental. Prueba @cafe-ejemplo, @comercio-demo o @abasto-ejemplo.`,
        )
      }
      return toolOk(
        `Llave de ejemplo ${result.key} resuelta: ${result.holderMasked} · ${result.bank.name} (${result.bank.code}).`,
        result,
      )
    }

    case 'pulso_register_key': {
      const result = registerOrPortKey(args)
      const verb =
        result.action === 'ported'
          ? `portada de ${result.previousBankCode} a ${result.entry.bank.code}`
          : result.action === 'updated'
            ? 'actualizada'
            : 'registrada'
      return toolOk(
        `Llave experimental ${result.entry.key} ${verb} (${result.entry.holderMasked} · ${result.entry.bank.name}).`,
        result,
      )
    }

    case 'pulso_list_banks': {
      const q = String(args.query ?? '').trim().toLowerCase()
      let banks = EXAMPLE_BANKS
      if (q) {
        banks = banks.filter(
          (b) =>
            b.code.includes(q) ||
            b.name.toLowerCase().includes(q) ||
            b.short.toLowerCase().includes(q),
        )
      }
      if (args.onlySmsSupported) banks = banks.filter((b) => Boolean(b.sms))
      return toolOk(`Entidades de ejemplo para simulación (${banks.length}).`, {
        count: banks.length,
        simulated: true,
        banks,
      })
    }

    case 'pulso_create_charge_intent': {
      const cents = parseAmountToCents(args.amountBs)
      let resolved = null
      if (args.merchantKey) {
        resolved = resolveKey(args.merchantKey)
        if (!resolved) return toolErr(`Llave de ejemplo "${args.merchantKey}" no encontrada.`)
      }
      const merchantName = String(args.merchantName ?? resolved?.key ?? 'Comercio Ejemplo').trim()
      const merchantId = args.merchantId ? String(args.merchantId) : uid()
      const charge = request(merchantId, merchantName.slice(0, 30), cents)
      const expiresAt = new Date(charge[5] + TTL).toISOString()
      const data = {
        simulated: true,
        charge,
        qrPayload: JSON.stringify(charge),
        chargeId: charge[1],
        merchantId: charge[2],
        merchantName: charge[3],
        amountCents: cents,
        amountFormatted: formatBs(cents),
        expiresAt,
        humanApprovalRequired: true,
        supportedTransports: ['qr_offline', 'audio_ggwave'],
        ...(resolved ? { resolvedKey: resolved } : {}),
      }
      return toolOk(
        `Intención de cobro de prueba ${charge[1]} creada por ${data.amountFormatted} para ${charge[3]} (válida 15 min; requiere firma humana).`,
        data,
      )
    }

    case 'pulso_verify_offline_receipt': {
      const payment = typeof args.receipt === 'string' ? parse(args.receipt) : args.receipt
      const expected =
        args.expectedCharge == null
          ? null
          : typeof args.expectedCharge === 'string'
            ? parse(args.expectedCharge)
            : args.expectedCharge
      const issuer = args.issuerPublicKey || defaultIssuerPublicKey()
      if (!issuer) {
        return toolErr('Falta issuerPublicKey y no se encontró clave de emisor de prueba.')
      }
      try {
        const verified = await verify(payment, issuer, expected)
        const [, q, cert, signedAt] = verified
        const data = {
          valid: true,
          simulated: true,
          antiReplayChecked: Boolean(expected),
          chargeId: q[1],
          merchantId: q[2],
          merchantName: q[3],
          amountCents: q[4],
          amountFormatted: formatBs(q[4]),
          certId: cert[1],
          certLimitFormatted: formatBs(cert[3]),
          signedAt: new Date(signedAt).toISOString(),
          algorithm: 'ECDSA P-256 / SHA-256',
        }
        return toolOk(
          `Comprobante criptográfico de prueba VÁLIDO por ${data.amountFormatted} para ${data.merchantName} (cobro ${data.chargeId}).`,
          data,
        )
      } catch (err) {
        return toolOk(`Comprobante RECHAZADO: ${err.message}`, {
          valid: false,
          reason: err.message,
        })
      }
    }

    case 'pulso_prepare_sms_draft': {
      let bank = args.bank
      let phone = args.phone
      let documentType = args.documentType
      let documentId = args.documentId
      let resolved = null
      if (args.recipientKey) {
        resolved = resolveKeyRouting(args.recipientKey)
        if (!resolved) {
          return toolErr(`Llave de ejemplo "${args.recipientKey}" no encontrada en el directorio.`)
        }
        bank = bank ?? resolved.routing.bank
        phone = phone ?? resolved.routing.phone
        documentType = documentType ?? resolved.routing.documentType
        documentId = documentId ?? resolved.routing.documentId
      }
      const sms = draft({
        sender: args.sender,
        bank,
        phone,
        documentType,
        documentId,
        amount: String(args.amount),
        owner: args.owner,
        account: args.account,
      })
      const bankInfo = findBank(bank)
      const data = {
        simulated: true,
        sender: args.sender,
        to: sms.to,
        text: sms.text,
        destinationBank: bankInfo ? `${bankInfo.name} (${bankInfo.code})` : bank,
        ...(resolved ? { recipientMasked: resolved.holderMasked, recipientKey: resolved.key } : {}),
        humanApprovalRequired: true,
        securityNote:
          'Esto es una simulación. No se enviará ningún SMS ni se moverá dinero real.',
      }
      return toolOk(`Vista previa SMS simulada para ${args.sender} (${sms.to}).`, data)
    }

    case 'pulso_calculate_risk_limit': {
      const count = Number(args.settledCount ?? 0)
      if (!Number.isSafeInteger(count) || count < 0) {
        return toolErr('settledCount debe ser un entero mayor o igual a 0.')
      }
      const blocked = Boolean(args.blocked)
      const score = risk({ count, blocked })
      const data = {
        simulated: true,
        settledCount: count,
        blocked,
        offlineLimitCents: score.limit,
        offlineLimitFormatted: formatBs(score.limit),
        feeBps: score.feeBps,
        feePercent: `${(score.feeBps / 100).toFixed(2)}%`,
        fundExposureCents: score.exposure,
        fundExposureFormatted: formatBs(score.exposure),
        tier: blocked ? 'Bloqueada por doble gasto' : count >= 5 ? 'Frecuente (comisión reducida)' : 'Estándar',
      }
      return toolOk(
        `Evaluación de riesgo simulada: cupo ${data.offlineLimitFormatted}, comisión ${data.feePercent} (${data.tier}).`,
        data,
      )
    }

    case 'pulso_simulate_double_spend': {
      const result = await scenario()
      const data = {
        simulated: true,
        ...result,
        claimsFormatted: formatBs(result.claims),
        fundRemainingFormatted: formatBs(result.fund),
        summary:
          'En esta simulación, sobre un cupo de Bs 2.000,00 el primer comercio cobró Bs 1.500,00 (liquidado) y un segundo comercio presentó Bs 800,00 (detectado al sincronizar, billetera bloqueada y cubierto por el fondo de prueba).',
      }
      return toolOk(
        `Simulación criptográfica completada: outcomes=${result.outcomes.join(', ')}, bloqueada=${result.blocked}, fondo restante=${data.fundRemainingFormatted}.`,
        data,
      )
    }

    case 'pulso_security_policy':
      return toolOk('Política Zero-Trust / Human-in-the-Loop de Pulso.', ZERO_TRUST_POLICY)

    default:
      throw Object.assign(new Error(`Herramienta desconocida: ${name}`), { code: -32601 })
  }
}

async function readResource(uri) {
  const map = {
    'pulso://banks/examples': { simulated: true, count: EXAMPLE_BANKS.length, banks: EXAMPLE_BANKS },
    'pulso://directory/keys': { simulated: true, count: listKeys().length, keys: listKeys() },
    'pulso://protocol/spec': { ...PROTOCOL_SPEC, activeIssuerPublicKey: defaultIssuerPublicKey() },
    'pulso://security/zero-trust': ZERO_TRUST_POLICY,
  }
  if (!Object.hasOwn(map, uri)) {
    throw Object.assign(new Error(`Recurso no encontrado: ${uri}`), { code: -32002 })
  }
  return {
    contents: [
      {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify(map[uri], null, 2),
      },
    ],
  }
}

function getPrompt(name, args = {}) {
  switch (name) {
    case 'cobrar_comercio': {
      const llave = args.llave || '@cafe-ejemplo'
      const monto = args.monto_bs || '125.00'
      return {
        description: 'Flujo de demostración para generar una intención C1 y verificar firmas P1.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Resuelve la llave de ejemplo ${llave} con pulso_resolve_key, genera una intención de cobro C1 por Bs ${monto} con pulso_create_charge_intent y verifica cualquier comprobante P1 con pulso_verify_offline_receipt sin aceptar capturas.`,
            },
          },
        ],
      }
    }
    case 'conciliar_sin_internet': {
      const estado = args.conectividad || 'sin_senal'
      return {
        description: 'Explica el flujo de demostración según conectividad.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `El comercio tiene conectividad "${estado}". Recomienda el flujo de demostración de Pulso: sin_senal -> QR o sonido ggwave con firma P1/vales; solo_sms -> vista previa simulada pulso_prepare_sms_draft (sin envío real); con_datos -> sincronización con el banco de prueba.`,
            },
          },
        ],
      }
    }
    case 'auditar_riesgo_offline': {
      const prev = args.pagos_previos ?? '0'
      return {
        description: 'Auditoría de límites de prueba y detección de doble gasto.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Ejecuta pulso_calculate_risk_limit con settledCount=${prev}, corre pulso_simulate_double_spend para demostrar la detección criptográfica en vivo y resume la política con pulso_security_policy.`,
            },
          },
        ],
      }
    }
    default:
      throw Object.assign(new Error(`Prompt desconocido: ${name}`), { code: -32602 })
  }
}

export async function handleMcpRequest(message) {
  if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: message?.id ?? null,
      error: { code: -32600, message: 'Solicitud JSON-RPC 2.0 inválida.' },
    }
  }

  const { id, method, params } = message

  if (id === undefined && method.startsWith('notifications/')) {
    return null
  }

  try {
    let result
    switch (method) {
      case 'initialize':
        result = {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
          instructions: SERVER_INSTRUCTIONS,
        }
        break

      case 'ping':
        result = {}
        break

      case 'tools/list':
        result = { tools: TOOLS }
        break

      case 'tools/call': {
        const toolName = params?.name
        if (typeof toolName !== 'string') {
          throw Object.assign(new Error('Falta el parámetro "name" de la herramienta.'), { code: -32602 })
        }
        result = await executeTool(toolName, params?.arguments ?? {})
        break
      }

      case 'resources/list':
        result = { resources: RESOURCES }
        break

      case 'resources/read': {
        const uri = params?.uri
        if (typeof uri !== 'string') {
          throw Object.assign(new Error('Falta el parámetro "uri" del recurso.'), { code: -32602 })
        }
        result = await readResource(uri)
        break
      }

      case 'prompts/list':
        result = { prompts: PROMPTS }
        break

      case 'prompts/get': {
        const promptName = params?.name
        if (typeof promptName !== 'string') {
          throw Object.assign(new Error('Falta el parámetro "name" del prompt.'), { code: -32602 })
        }
        result = getPrompt(promptName, params?.arguments ?? {})
        break
      }

      default:
        throw Object.assign(new Error(`Método MCP no soportado: ${method}`), { code: -32601 })
    }

    return { jsonrpc: '2.0', id: id ?? null, result }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id: id ?? null,
      error: {
        code: typeof err.code === 'number' ? err.code : -32603,
        message: err.message || 'Error interno en el servidor MCP de Pulso.',
      },
    }
  }
}

export function serverMetadata() {
  return {
    ...SERVER_INFO,
    protocolVersion: MCP_PROTOCOL_VERSION,
    experimental: true,
    transport: 'streamable-http',
    endpoint: '/api/mcp',
    stdioCommand: 'node mcp/server.js',
    counts: {
      tools: TOOLS.length,
      resources: RESOURCES.length,
      prompts: PROMPTS.length,
    },
    tools: TOOLS.map((t) => ({ name: t.name, title: t.title })),
    resources: RESOURCES.map((r) => ({ uri: r.uri, name: r.name })),
    prompts: PROMPTS.map((p) => ({ name: p.name, description: p.description })),
    instructions: SERVER_INSTRUCTIONS,
  }
}
