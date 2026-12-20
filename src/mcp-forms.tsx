import { useState } from 'react'
import { KeyRound, ShieldCheck } from 'lucide-react'

const BANK_OPTIONS = [
  ['0102', '0102 · Banco de Venezuela (BDV)'],
  ['0105', '0105 · Mercantil Banco'],
  ['0108', '0108 · BBVA Provincial'],
  ['0114', '0114 · Bancaribe'],
  ['0134', '0134 · Banesco'],
  ['0151', '0151 · BFC Fondo Común'],
  ['0163', '0163 · Banco del Tesoro'],
  ['0172', '0172 · Bancamiga'],
  ['0174', '0174 · Banplus'],
  ['0175', '0175 · Banco Digital de los Trabajadores'],
  ['0191', '0191 · Banco Nacional de Crédito (BNC)'],
]

type RunTool = (label: string, tool: string, args: Record<string, unknown>) => Promise<void>

export function RegisterKeyCard({ busy, onRun }: { busy: boolean; onRun: RunTool }) {
  const [key, setKey] = useState('@minegocio')
  const [holder, setHolder] = useState('Abasto Mi Negocio')
  const [bankCode, setBankCode] = useState('0102')
  const [phone, setPhone] = useState('04141234567')
  const [documentType, setDocumentType] = useState('J')
  const [documentId, setDocumentId] = useState('401112233')

  return (
    <section className="panel mcpCard">
      <h2>
        <KeyRound />
        Registrar o portar tu Llave Pulso
      </h2>
      <p>
        Crea una llave nueva o cambia de banco una llave existente sin modificar tu @alias ni tu
        teléfono (portabilidad estilo Bre-B).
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
            Llave (@alias, teléfono o correo)
            <input value={key} onChange={(e) => setKey(e.target.value)} required />
          </label>
          <label>
            Titular / Comercio
            <input value={holder} onChange={(e) => setHolder(e.target.value)} required />
          </label>
        </div>
        <div className="mcpFormRow">
          <label>
            Banco venezolano destino
            <select value={bankCode} onChange={(e) => setBankCode(e.target.value)}>
              {BANK_OPTIONS.map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Teléfono afiliado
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
            Cédula o RIF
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
          Guardar / Portar Llave vía MCP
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
        Pega el código JSON de cualquier pago firmado desde la PWA Pulso para verificar su firma
        ECDSA P-256 y certificado del emisor directamente vía MCP.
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
          placeholder='["P1",["C1",...],["B1",...],1797...,"firma_ecdsa"]'
        />
        <button className="btn outline" type="submit" disabled={busy || !receipt.trim()}>
          Verificar firma ECDSA P-256
        </button>
      </form>
    </section>
  )
}
