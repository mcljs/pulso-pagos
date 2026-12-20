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
import { draft } from '../packages/shared/sms.js'
import { risk, scenario } from './ledger.js'
import {
  VENEZUELAN_BANKS,
  findBank,
  listKeys,
  registerOrPortKey,
  resolveKey,
  resolveKeyRouting,
} from './directory.js'
import { probe as probeVippo } from '../api/vippo.js'
import { getBcvRates } from './bcv.js'

export const MCP_PROTOCOL_VERSION = '2025-03-26'

export const SERVER_INFO = {
  name: 'pulso-mcp',
  version: '1.0.0',
  title: 'Pulso MCP · Pagos Resilientes y Llaves Interoperables (Venezuela)',
}

export const SERVER_INSTRUCTIONS = [
  'Servidor MCP oficial de Pulso para finanzas agénticas en Venezuela.',
  'Combina un Directorio de Llaves Interoperables (estilo Bre-B adaptado a la banca venezolana), verificación criptográfica offline (ECDSA P-256), cobros QR/sonido, borradores SMS bancarios y evaluación de riesgo.',
  'Regla Zero-Trust: ninguna herramienta ejecuta débitos bancarios autónomos ni solicita claves temporales (OTP). El agente resuelve llaves, prepara intenciones y verifica firmas; el humano siempre autoriza el pago en su dispositivo o app de Mensajes.',
].join(' ')

const ZERO_TRUST_POLICY = {
  model: 'Zero-Trust / Human-in-the-Loop',
  guarantees: [
    'Ninguna herramienta MCP ejecuta débitos automáticos ni custodia fondos bancarios.',
    'Las intenciones de cobro (C1) vencen en 15 minutos y requieren firma ECDSA P-256 del dispositivo del comprador.',
    'Los borradores SMS para Banesco (2846) y Mercantil (24024) jamás solicitan ni almacenan claves temporales (OTP).',
    'El directorio de llaves devuelve titulares, teléfonos y documentos enmascarados para prevenir errores y filtración de PII.',
    'Las firmas verifican criptográficamente el monto, el comercio y el nonce único, bloqueando captures falsos y ataques de repetición.',
  ],
  regulatoryAlignment: {
    country: 'Venezuela',
    framework: ['BCV (Pago Móvil Interbancario)', 'SUDEBAN Resolución N.° 001-21 (ITFB)'],
    productionPath:
      'Integración como SDK/módulo emisor dentro de un banco aliado (banca pública o privada) sobre rieles Suiche 7B / Conexus.',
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
    { id: 'qr', description: 'Códigos QR compactos JSON-array (< 450 bytes)' },
    {
      id: 'audio',
      description: 'Transmisión acústica ggwave (48 kHz) con cifrado ECDH P-256 + AES-GCM para cobros diferidos',
    },
    {
      id: 'sms',
      description: 'Borradores oficiales Pago Móvil SMS (BDV 2661 / Banesco 2846 / Mercantil 24024)',
    },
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
    throw new Error('Escribe el monto en bolívares con hasta 2 decimales (ej. 125.50).')
  }
  return Math.round(Number(clean) * 100)
}

export const TOOLS = [
  {
    name: 'pulso_resolve_key',
    title: 'Resolver Llave Pulso (estilo Bre-B Venezuela)',
    description:
      'Resuelve una llave única (@alias, teléfono 04xx, cédula/RIF o correo) hacia su banco venezolano destino, devolviendo el titular enmascarado y los canales disponibles antes de pagar.',
    inputSchema: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: 'Llave Pulso a consultar. Ejemplos: @cafeavila, @areperacentral, 04141234567',
        },
      },
      required: ['key'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_register_key',
    title: 'Registrar o portar Llave Pulso',
    description:
      'Registra una nueva Llave Pulso o ejecuta portabilidad bancaria (cambia el banco receptor conservando el mismo @alias, teléfono o documento).',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Llave a registrar o portar (ej. @mipanaderia)' },
        holder: { type: 'string', description: 'Nombre del titular o comercio (2 a 40 caracteres)' },
        bankCode: { type: 'string', description: 'Código SUDEBAN de 4 dígitos (ej. 0102, 0105, 0134, 0191)' },
        phone: { type: 'string', description: 'Teléfono afiliado de 11 dígitos iniciando en 04' },
        documentType: { type: 'string', enum: ['V', 'E', 'J'], description: 'Tipo de documento' },
        documentId: { type: 'string', description: 'Número de cédula o RIF (5 a 10 dígitos)' },
      },
      required: ['key', 'holder', 'bankCode', 'phone', 'documentType', 'documentId'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_list_banks',
    title: 'Listar bancos de Venezuela',
    description:
      'Lista los bancos venezolanos con código SUDEBAN de 4 dígitos y soporte de Pago Móvil por SMS. Opcionalmente consulta el sandbox público de ViPPO.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Filtro opcional por nombre o código (ej. Banesco, 0102)' },
        onlySmsSupported: {
          type: 'boolean',
          description: 'Si es true, filtra solo los bancos con formateo oficial SMS en Pulso.',
        },
        liveVippo: {
          type: 'boolean',
          description: 'Si es true, consulta también el catálogo en vivo del sandbox público de ViPPO.',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: 'pulso_create_charge_intent',
    title: 'Crear intención de cobro offline (C1)',
    description:
      'Genera una orden de cobro Pulso C1 válida por 15 minutos (lista para QR o transmisión acústica ggwave). No debita dinero: el comprador debe revisar y firmar en su dispositivo.',
    inputSchema: {
      type: 'object',
      properties: {
        merchantName: {
          type: 'string',
          description: 'Nombre del comercio (1 a 30 caracteres). Si pasas merchantKey, se resuelve automáticamente.',
        },
        merchantKey: {
          type: 'string',
          description: 'Llave Pulso opcional del comercio (ej. @cafeavila) para enriquecer el cobro.',
        },
        merchantId: {
          type: 'string',
          description: 'Identificador opcional de caja de 16 caracteres URL-safe.',
        },
        amountBs: {
          type: ['number', 'string'],
          description: 'Monto a cobrar en bolívares (entre 0.01 y 2000.00).',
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
      'Verifica criptográficamente un comprobante P1 de Pulso (firma ECDSA P-256 del comprador + certificado B1 del emisor + vigencia + límite + correspondencia con cobro C1). Detecta captures falsos o alterados.',
    inputSchema: {
      type: 'object',
      properties: {
        receipt: {
          description: 'Comprobante P1 como JSON string o arreglo.',
        },
        expectedCharge: {
          description: 'Cobro C1 esperado (opcional, como JSON string o arreglo) para validar que no sea un pago reutilizado.',
        },
        issuerPublicKey: {
          type: 'string',
          description: 'Clave pública del emisor (87 chars). Si se omite, usa el emisor activo del servidor Pulso.',
        },
      },
      required: ['receipt'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_prepare_sms_draft',
    title: 'Preparar borrador de Pago Móvil por SMS',
    description:
      'Construye el texto oficial de Pago Móvil por SMS para Banco de Venezuela (2661), Banesco (2846) o Mercantil (24024), sin manejar OTP ni ejecutar el envío. Puede resolver el destino automáticamente desde una Llave Pulso.',
    inputSchema: {
      type: 'object',
      properties: {
        sender: {
          type: 'string',
          enum: ['Banco de Venezuela', 'Banesco', 'Mercantil'],
          description: 'Banco emisor del cliente',
        },
        recipientKey: {
          type: 'string',
          description: 'Llave Pulso destino (ej. @cafeavila). Si se indica, completa banco, teléfono y documento automáticamente.',
        },
        bank: { type: 'string', description: 'Código de 4 dígitos del banco destino (ej. 0102)' },
        phone: { type: 'string', description: 'Teléfono destino (11 dígitos iniciando en 04)' },
        documentType: { type: 'string', enum: ['V', 'E', 'J'], description: 'Tipo de documento destino' },
        documentId: { type: 'string', description: 'Número de documento destino' },
        amount: { type: 'string', description: 'Monto en Bs (ej. 125,50 para BDV/Banesco o 125 para Mercantil)' },
        owner: { type: 'string', description: 'Solo Mercantil: cédula del pagador con letra (ej. V12345678)' },
        account: {
          type: 'string',
          enum: ['CA1', 'CA2', 'CC1', 'CC2'],
          description: 'Solo Mercantil: cuenta a debitar (CA1/CA2/CC1/CC2)',
        },
      },
      required: ['sender', 'amount'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'pulso_bcv_rate',
    title: 'Consultar tasa oficial BCV (USD/EUR) y convertir montos',
    description:
      'Consulta en vivo la tasa oficial del Banco Central de Venezuela (USD y EUR) y convierte opcionalmente un monto en USD, EUR o VES para preparar cobros exactos.',
    inputSchema: {
      type: 'object',
      properties: {
        amount: { type: 'number', exclusiveMinimum: 0, description: 'Monto opcional a convertir' },
        currency: {
          type: 'string',
          enum: ['USD', 'EUR', 'VES'],
          description: 'Moneda de entrada si indicas amount (por defecto USD)',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: 'pulso_calculate_risk_limit',
    title: 'Calcular límite offline y riesgo actuarial',
    description:
      'Calcula el cupo máximo offline recomendado, la comisión dinámica (1,0% o 0,5%) y la exposición al fondo de garantía según el historial de pagos liquidados.',
    inputSchema: {
      type: 'object',
      properties: {
        settledCount: { type: 'integer', minimum: 0, description: 'Número de pagos offline liquidados sin incidencias' },
        blocked: { type: 'boolean', description: 'Indica si la billetera tiene bloqueo por doble gasto' },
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
      'Ejecuta una simulación real con claves ECDSA P-256 frescas donde un comprador intenta gastar Bs 1.500 y Bs 800 sobre un cupo de Bs 2.000, mostrando el bloqueo y la cobertura del fondo de garantía.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'pulso_validate_vippo_sandbox',
    title: 'Consultar entorno sandbox bancario ViPPO',
    description:
      'Consulta en vivo el entorno público de integración de ViPPO (catálogo bancario, cuentas de prueba BDV y prueba de validación de referencia Banesco).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: 'pulso_security_policy',
    title: 'Consultar política Zero-Trust y marco regulatorio',
    description:
      'Devuelve las garantías de ciberseguridad para agentes IA (Human-in-the-Loop, anti prompt-injection) y la alineación con BCV y SUDEBAN (Resolución 001-21).',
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
    uri: 'pulso://banks/venezuela',
    name: 'Bancos de Venezuela (SUDEBAN)',
    description: 'Catálogo estructurado de bancos venezolanos con códigos de 4 dígitos y soporte SMS.',
    mimeType: 'application/json',
  },
  {
    uri: 'pulso://directory/keys',
    name: 'Directorio de Llaves Pulso (enmascarado)',
    description: 'Listado público enmascarado de Llaves Pulso registradas para resolución tipo Bre-B.',
    mimeType: 'application/json',
  },
  {
    uri: 'pulso://protocol/spec',
    name: 'Especificación del Protocolo Pulso',
    description: 'Esquema criptográfico ECDSA P-256, mensajes C1/B1/P1, QR, sonido ggwave y ventanas de liquidación.',
    mimeType: 'application/json',
  },
  {
    uri: 'pulso://security/zero-trust',
    name: 'Política Zero-Trust y Cumplimiento Venezuela',
    description: 'Controles de seguridad para agentes IA y alineación con BCV y SUDEBAN Res. 001-21.',
    mimeType: 'application/json',
  },
  {
    uri: 'pulso://rates/bcv',
    name: 'Tasa oficial BCV (USD y EUR)',
    description: 'Tipo de cambio oficial del Banco Central de Venezuela actualizado en tiempo real.',
    mimeType: 'application/json',
  },
]

export const PROMPTS = [
  {
    name: 'cobrar_comercio',
    description: 'Flujo para que un agente de comercio cobre con Llave Pulso y verifique firmas sin aceptar captures.',
    arguments: [
      { name: 'llave', description: 'Llave Pulso del comercio (ej. @cafeavila)', required: true },
      { name: 'monto_bs', description: 'Monto a cobrar en bolívares (ej. 125.00)', required: true },
    ],
  },
  {
    name: 'conciliar_sin_internet',
    description: 'Decide el canal resiliente óptimo según conectividad (QR offline, sonido ggwave o SMS Banesco/Mercantil).',
    arguments: [
      { name: 'conectividad', description: 'Estado actual: sin_senal | solo_sms | con_datos', required: true },
    ],
  },
  {
    name: 'auditar_riesgo_offline',
    description: 'Audita límites offline, comisión dinámica y resiliencia ante doble gasto con simulación criptográfica.',
    arguments: [
      { name: 'pagos_previos', description: 'Cantidad de pagos liquidados sin incidencias del usuario', required: false },
    ],
  },
]

function toolOk(summary, data) {
  return {
    content: [
      {
        type: 'text',
        text: `${summary}\n\n${JSON.stringify(data, null, 2)}`,
      },
    ],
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
          `No existe la llave "${args.key}" en el directorio. Prueba @cafeavila, @areperacentral, @farmaciabolivar o 04141234567, o regístrala con pulso_register_key.`,
        )
      }
      return toolOk(
        `Llave ${result.key} resuelta: ${result.holderMasked} · ${result.bank.name} (${result.bank.code}).`,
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
        `Llave ${result.entry.key} ${verb} (${result.entry.holderMasked} · ${result.entry.bank.name}).`,
        result,
      )
    }

    case 'pulso_list_banks': {
      const q = String(args.query ?? '').trim().toLowerCase()
      let banks = VENEZUELAN_BANKS
      if (q) {
        banks = banks.filter(
          (b) =>
            b.code.includes(q) ||
            b.name.toLowerCase().includes(q) ||
            b.short.toLowerCase().includes(q),
        )
      }
      if (args.onlySmsSupported) banks = banks.filter((b) => Boolean(b.sms))
      let vippo = null
      if (args.liveVippo) {
        try {
          vippo = await probeVippo()
        } catch {
          vippo = { error: 'Sandbox ViPPO temporalmente no disponible.' }
        }
      }
      return toolOk(`Catálogo bancario venezolano (${banks.length} entidades).`, {
        count: banks.length,
        banks,
        ...(vippo ? { liveVippo: vippo } : {}),
      })
    }

    case 'pulso_create_charge_intent': {
      const cents = parseAmountToCents(args.amountBs)
      let resolved = null
      if (args.merchantKey) {
        resolved = resolveKey(args.merchantKey)
        if (!resolved) return toolErr(`Llave de comercio "${args.merchantKey}" no encontrada.`)
      }
      const merchantName = String(args.merchantName ?? resolved?.key ?? 'Comercio Pulso').trim()
      const merchantId = args.merchantId ? String(args.merchantId) : uid()
      const charge = request(merchantId, merchantName.slice(0, 30), cents)
      const expiresAt = new Date(charge[5] + TTL).toISOString()
      const data = {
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
        `Intención de cobro ${charge[1]} creada por ${data.amountFormatted} para ${charge[3]} (válida 15 min; requiere firma humana).`,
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
        return toolErr('Falta issuerPublicKey y no se encontró clave de emisor local.')
      }
      try {
        const verified = await verify(payment, issuer, expected)
        const [, q, cert, signedAt] = verified
        const data = {
          valid: true,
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
          `Comprobante criptográfico VÁLIDO por ${data.amountFormatted} para ${data.merchantName} (cobro ${data.chargeId}).`,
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
          return toolErr(`Llave destino "${args.recipientKey}" no encontrada en el directorio.`)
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
        sender: args.sender,
        to: sms.to,
        text: sms.text,
        smsUri: `sms:${sms.to}?&body=${encodeURIComponent(sms.text)}`,
        destinationBank: bankInfo ? `${bankInfo.name} (${bankInfo.code})` : bank,
        ...(resolved ? { recipientMasked: resolved.holderMasked, recipientKey: resolved.key } : {}),
        humanApprovalRequired: true,
        securityNote:
          'Borrador preparado localmente. Pulso nunca envía SMS automáticamente ni solicita claves temporales (OTP).',
      }
      return toolOk(`Borrador SMS listo para ${args.sender} (número corto ${sms.to}).`, data)
    }

    case 'pulso_bcv_rate': {
      const rates = await getBcvRates()
      let conversion = null
      if (args.amount !== undefined) {
        const amt = Number(args.amount)
        if (!Number.isFinite(amt) || amt <= 0) return toolErr('Indica un monto positivo para convertir.')
        const currency = String(args.currency ?? 'USD').toUpperCase()
        if (currency === 'USD') {
          const ves = Math.round(amt * rates.usd * 100) / 100
          conversion = { from: `${amt} USD`, toVes: ves, formattedVes: formatBs(Math.round(ves * 100)) }
        } else if (currency === 'EUR') {
          if (!rates.eur) return toolErr('Tasa EUR no disponible en este momento.')
          const ves = Math.round(amt * rates.eur * 100) / 100
          conversion = { from: `${amt} EUR`, toVes: ves, formattedVes: formatBs(Math.round(ves * 100)) }
        } else if (currency === 'VES') {
          const usd = Math.round((amt / rates.usd) * 100) / 100
          const eur = rates.eur ? Math.round((amt / rates.eur) * 100) / 100 : null
          conversion = { from: formatBs(Math.round(amt * 100)), toUsd: usd, toEur: eur }
        } else {
          return toolErr('Moneda no soportada. Usa USD, EUR o VES.')
        }
      }
      const data = { ...rates, ...(conversion ? { conversion } : {}) }
      const note = conversion
        ? ` Conversión: ${conversion.from} → ${conversion.formattedVes ?? `$${conversion.toUsd} USD`}.`
        : ''
      return toolOk(
        `Tasa oficial BCV: 1 USD = Bs ${rates.usd.toFixed(2)}${rates.eur ? ` · 1 EUR = Bs ${rates.eur.toFixed(2)}` : ''}.${note}`,
        data,
      )
    }

    case 'pulso_calculate_risk_limit': {
      const count = Number(args.settledCount ?? 0)
      if (!Number.isSafeInteger(count) || count < 0) {
        return toolErr('settledCount debe ser un entero mayor o igual a 0.')
      }
      const blocked = Boolean(args.blocked)
      const score = risk({ count, blocked })
      const data = {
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
        `Evaluación de riesgo: cupo ${data.offlineLimitFormatted}, comisión ${data.feePercent} (${data.tier}).`,
        data,
      )
    }

    case 'pulso_simulate_double_spend': {
      const result = await scenario()
      const data = {
        ...result,
        claimsFormatted: formatBs(result.claims),
        fundRemainingFormatted: formatBs(result.fund),
        summary:
          'Sobre un cupo de Bs 2.000,00, el primer comercio cobró Bs 1.500,00 (liquidado) y un segundo comercio presentó Bs 800,00 (detectado como doble gasto, billetera bloqueada y cubierto por el fondo).',
      }
      return toolOk(
        `Simulación criptográfica completada: outcomes=${result.outcomes.join(', ')}, bloqueada=${result.blocked}, fondo restante=${data.fundRemainingFormatted}.`,
        data,
      )
    }

    case 'pulso_validate_vippo_sandbox': {
      const result = await probeVippo()
      return toolOk(
        `Consulta en vivo a ViPPO Sandbox completada (${result.catalog?.count ?? 0} bancos en catálogo).`,
        result,
      )
    }

    case 'pulso_security_policy':
      return toolOk('Política Zero-Trust / Human-in-the-Loop y marco regulatorio de Pulso.', ZERO_TRUST_POLICY)

    default:
      throw Object.assign(new Error(`Herramienta desconocida: ${name}`), { code: -32601 })
  }
}

async function readResource(uri) {
  if (uri === 'pulso://rates/bcv') {
    const rates = await getBcvRates()
    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify(rates, null, 2),
        },
      ],
    }
  }
  const map = {
    'pulso://banks/venezuela': { count: VENEZUELAN_BANKS.length, banks: VENEZUELAN_BANKS },
    'pulso://directory/keys': { count: listKeys().length, keys: listKeys() },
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
      const llave = args.llave || '@cafeavila'
      const monto = args.monto_bs || '125.00'
      return {
        description: 'Flujo seguro de cobro para comercio con Llave Pulso y verificación criptográfica.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Resuelve la llave ${llave} con pulso_resolve_key, genera una intención de cobro C1 por Bs ${monto} con pulso_create_charge_intent y explica al comercio que jamás debe aceptar captures: debe validar la firma P1 con pulso_verify_offline_receipt.`,
            },
          },
        ],
      }
    }
    case 'conciliar_sin_internet': {
      const estado = args.conectividad || 'sin_senal'
      return {
        description: 'Selección del canal resiliente de Pulso según estado de red.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `El comercio tiene conectividad "${estado}". Recomienda el canal óptimo de Pulso: sin_senal -> QR o sonido ggwave con firma P1/vales; solo_sms -> pulso_prepare_sms_draft para Banesco (2846) o Mercantil (24024); con_datos -> sincronización y validación bancaria (pulso_validate_vippo_sandbox).`,
            },
          },
        ],
      }
    }
    case 'auditar_riesgo_offline': {
      const prev = args.pagos_previos ?? '0'
      return {
        description: 'Auditoría de límites offline y resiliencia frente a doble gasto.',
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

  // JSON-RPC notifications have no id and expect no response body.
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
