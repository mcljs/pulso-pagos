import { useState } from 'react'
import { KeyRound, ShieldCheck } from 'lucide-react'

const BANK_OPTIONS = [
  ['0001', '0001 · Banco Aliado A (ejemplo)'],
  ['0002', '0002 · Banco Aliado B (ejemplo)'],
  ['0003', '0003 · Banco Aliado C (ejemplo)'],
  ['0004', '0004 · Entidad Financiera D (ejemplo)'],
]

type RunTool = (label: string, tool: string, args: Record<string, unknown>) => Promise<void>

export function RegisterKeyCard({ busy, onRun }: { busy: boolean; onRun: RunTool }) {
  const [key, setKey] = useState('@tienda-ejemplo')
  const [holder, setHolder] = useState('Tienda Ejemplo')
  const [bankCode, setBankCode] = useState('0001')
  const [phone, setPhone] = useState('04000000099')
  const [documentType, setDocumentType] = useState('J')
  const [documentId, setDocumentId] = useState('000000099')

  return (
    <section className="panel mcpCard">
      <h2>
        <KeyRound />
        Registrar o portar llave de ejemplo
      </h2>
      <p>
        Usa únicamente datos sintéticos de demostración para probar portabilidad entre entidades
        ilustrativas. No ingreses datos personales reales.
      </p>
      <form
        className="mcpForm"
        onSubmit={(e) => {
          e.preventDefault()
          void onRun('pulso_register_key', 'pulso_register_key', {
            key,
            holder,
            bankCode,
            phone,
            documentType,
            documentId,
          })
        }}
      >
        <div className="mcpFormRow">
          <label>
            Llave de ejemplo (@alias)
            <input value={key} onChange={(e) => setKey(e.target.value)} required />
          </label>
          <label>
            Comercio ilustrativo
            <input value={holder} onChange={(e) => setHolder(e.target.value)} required />
          </label>
        </div>
        <div className="mcpFormRow">
          <label>
            Banco aliado de ejemplo
            <select value={bankCode} onChange={(e) => setBankCode(e.target.value)}>
              {BANK_OPTIONS.map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Teléfono de prueba
            <input
              value={phone}
              inputMode="numeric"
              maxLength={11}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </label>
        </div>
        <div className="identity">
          <label>
            Tipo
            <select value={documentType} onChange={(e) => setDocumentType(e.target.value)}>
              <option value="V">V</option>
              <option value="E">E</option>
              <option value="J">J</option>
            </select>
          </label>
          <label>
            Documento de ejemplo
            <input
              value={documentId}
              inputMode="numeric"
              maxLength={10}
              onChange={(e) => setDocumentId(e.target.value)}
              required
            />
          </label>
        </div>
        <button className="btn primary" type="submit" disabled={busy}>
          Guardar / Portar llave de ejemplo
        </button>
      </form>
    </section>
  )
}

export function VerifyReceiptCard({ busy, onRun }: { busy: boolean; onRun: RunTool }) {
  const [receipt, setReceipt] = useState('')
  return (
    <section className="panel mcpCard">
      <h2>
        <ShieldCheck />
        Verificar comprobante firmado (P1)
      </h2>
      <p>
        Pega el código JSON de un pago firmado en la demo de Pulso para verificar su firma ECDSA
        P-256 contra el emisor de prueba.
      </p>
      <form
        className="mcpForm"
        onSubmit={(e) => {
          e.preventDefault()
          void onRun('pulso_verify_offline_receipt', 'pulso_verify_offline_receipt', {
            receipt: receipt.trim(),
          })
        }}
      >
        <textarea
          aria-label="Comprobante P1 en JSON"
          rows={4}
          value={receipt}
          onChange={(e) => setReceipt(e.target.value)}
          placeholder='["P1",["C1",...],["B1",...],...]'
        />
        <button className="btn outline" type="submit" disabled={busy || !receipt.trim()}>
          Verificar firma ECDSA P-256
        </button>
      </form>
    </section>
  )
}
