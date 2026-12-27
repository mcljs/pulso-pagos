import { useState } from 'react'
import { ArrowRight, Check, Copy, ShieldCheck } from 'lucide-react'
import { SIMULATED_SENDERS, draft } from '../packages/shared/sms.js'

const EXAMPLE_BANKS = [
  ['0001', 'Banco Aliado A (ejemplo)'],
  ['0002', 'Banco Aliado B (ejemplo)'],
  ['0003', 'Banco Aliado C (ejemplo)'],
  ['0004', 'Banco Aliado D (ejemplo)'],
]

export function Sms() {
  const [sender, setSender] = useState(SIMULATED_SENDERS[0])
  const [preview, setPreview] = useState<{ to: string; text: string }>()
  const [notice, setNotice] = useState('')
  const [simulatedDone, setSimulatedDone] = useState(false)
  const needsAccount = sender === 'Banco Aliado C (ejemplo)'

  if (simulatedDone) {
    return (
      <>
        <p className="warn" role="note">
          <b>Esto es una simulación.</b> No se envió ningún SMS ni se movió dinero real.
        </p>
        <h3>Simulación completada</h3>
        <p>
          En un piloto con una entidad financiera aliada, este respaldo permitiría preparar un
          mensaje con señal celular cuando no hay datos móviles, siempre confirmado por el usuario
          fuera de Pulso.
        </p>
        <button
          type="button"
          className="btn outline"
          onClick={() => {
            setNotice('')
            setPreview(undefined)
            setSimulatedDone(false)
          }}
        >
          Nuevo borrador de ejemplo
        </button>
      </>
    )
  }

  return (
    <form
      autoComplete="off"
      onChange={() => {
        setPreview(undefined)
        setNotice('')
      }}
      onSubmit={(e) => {
        e.preventDefault()
        const value = new FormData(e.currentTarget)
        const get = (field: string) => String(value.get(field) ?? '').trim()
        try {
          setPreview(
            draft({
              sender,
              bank: get('bank'),
              phone: get('phone'),
              documentType: get('type'),
              documentId: get('id'),
              amount: get('amount'),
              owner: get('owner').toUpperCase(),
              account: get('account'),
            }),
          )
          setNotice('')
        } catch (err) {
          setNotice((err as Error).message)
        }
      }}
    >
      <p className="warn" role="note">
        <b>Esto es una simulación.</b> No se enviará ningún SMS ni se moverá dinero real. Esta vista
        muestra cómo operaría un canal de respaldo por texto en un piloto con un banco aliado.
      </p>
      <label>
        Banco de origen (ejemplo ilustrativo)
        <select value={sender} onChange={(e) => setSender(e.target.value)}>
          {SIMULATED_SENDERS.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      {needsAccount && (
        <>
          <label>
            Documento de ejemplo con letra
            <input name="owner" maxLength={11} required placeholder="Ej. V00000000" />
          </label>
          <label>
            Cuenta de ejemplo
            <select name="account" required defaultValue="">
              <option value="" disabled>
                Seleccionar cuenta de ejemplo
              </option>
              {['CC1', 'CC2', 'CA1', 'CA2'].map((a) => (
                <option key={a} value={a}>
                  {a} · {a.startsWith('CC') ? 'Corriente' : 'Ahorro'} {a.at(-1)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label>
        Código del banco de destino (ejemplo)
        <input
          name="bank"
          list="demo-banks"
          inputMode="numeric"
          maxLength={4}
          required
          placeholder="Ej. 0001 para Banco Aliado A"
        />
        <datalist id="demo-banks">
          {EXAMPLE_BANKS.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </datalist>
      </label>
      <label>
        Teléfono de prueba
        <input name="phone" inputMode="numeric" maxLength={11} required placeholder="04000000000" />
      </label>
      <div className="identity">
        <label>
          Tipo
          <select name="type">
            <option>V</option>
            <option>E</option>
            <option>J</option>
          </select>
        </label>
        <label>
          Cédula o RIF de ejemplo
          <input name="id" inputMode="numeric" maxLength={10} required placeholder="Solo números" />
        </label>
      </div>
      <label>
        Monto en bolívares (prueba)
        <input
          name="amount"
          inputMode="decimal"
          maxLength={11}
          required
          placeholder={needsAccount ? 'Enteros sin decimales' : '125,00'}
        />
      </label>
      <p className="fine">
        Pulso no guarda estos datos ni los envía al servidor. No introduzcas datos bancarios reales.
      </p>
      {!preview && (
        <button className="btn primary" type="submit">
          Revisar borrador simulado <ArrowRight />
        </button>
      )}
      {preview && (
        <div className="preview">
          <b>Vista previa simulada ({preview.to})</b>
          <code>{preview.text}</code>
          <button
            className="btn outline"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(preview.text)
                setNotice('Texto de ejemplo copiado.')
              } catch {
                setNotice('Selecciona el texto para copiarlo.')
              }
            }}
          >
            <Copy />
            Copiar texto de ejemplo
          </button>
          <button
            className="btn primary"
            type="button"
            onClick={() => setSimulatedDone(true)}
          >
            <ShieldCheck />
            Simular confirmación (sin envío real)
          </button>
          <p className="fine">
            En la demo pública este flujo está desactivado para envíos reales: no abre Mensajes ni
            inicia operaciones bancarias.
          </p>
        </div>
      )}
      {notice && (
        <p role="alert" className={preview ? 'hint' : 'error'}>
          {notice}
        </p>
      )}
    </form>
  )
}
