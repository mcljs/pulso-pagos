import { useState } from 'react'
import { Copy, MessageSquareText, ArrowRight } from 'lucide-react'
import { draft } from '../packages/shared/sms.js'
export function Sms() {
  const [sender, setSender] = useState('Banesco')
  const [preview, setPreview] = useState<{ to: string; text: string }>()
  const [notice, setNotice] = useState('')
  const [opened, setOpened] = useState(false)
  const merc = sender === 'Mercantil'
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  if (opened)
    return (
      <>
        <h3>Comprueba el resultado en tu banco</h3>
        <p>
          Se solicitó abrir Mensajes. Pulso no puede saber si el SMS se envió, llegó o generó un pago.
        </p>
        <p className="warn">
          Si el iPhone indica «No entregado», revisa que la línea afiliada esté en este teléfono y tenga
          señal. Verifica los movimientos antes de repetir la operación.
        </p>
        <button
          type="button"
          className="btn outline"
          onClick={() => {
            setNotice('')
            setPreview(undefined)
            setOpened(false)
          }}
        >
          Nuevo borrador vacío
        </button>
      </>
    )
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
      <p className="warn">
        <b>Canal bancario real.</b> Enviar el SMS puede mover dinero y generar cargos. Usa el teléfono
        que tiene la SIM afiliada y comprueba que tenga señal. No lo uses para repetir un pago ya
        firmado.
      </p>
      <label>
        Banco de origen
        <select value={sender} onChange={(e) => setSender(e.target.value)}>
          <option>Banesco</option>
          <option>Mercantil</option>
        </select>
      </label>
      {merc && (
        <>
          <label>
            Tu documento con letra
            <input name="owner" maxLength={11} required placeholder="V, E o P y número" />
          </label>
          <label>
            Cuenta a debitar
            <select name="account" required defaultValue="">
              <option value="" disabled>
                Seleccionar cuenta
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
        Código del banco de destino
        <input
          name="bank"
          inputMode="numeric"
          maxLength={4}
          required
          placeholder="Ej. 0102 para Banco de Venezuela"
        />
      </label>
      <label>
        Teléfono del beneficiario
        <input name="phone" inputMode="numeric" maxLength={11} required placeholder="04XXXXXXXXX" />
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
          Cédula o RIF
          <input name="id" inputMode="numeric" maxLength={10} required placeholder="Solo números" />
        </label>
      </div>
      <label>
        Monto en bolívares
        <input
          name="amount"
          inputMode="decimal"
          maxLength={11}
          required
          placeholder={merc ? 'Enteros sin decimales' : '0,00'}
        />
      </label>
      <p className="fine">
        Pulso no guarda estos datos ni los envía al servidor. Verifica el destinatario antes de abrir
        Mensajes.
      </p>
      {merc && (
        <p>
          Solicita tu clave temporal con SCT al 24024 desde tu línea afiliada. Añádela al final del
          borrador en Mensajes, separada por un espacio. Nunca la ingreses en Pulso.
        </p>
      )}
      {!preview && (
        <button className="btn primary" type="submit">
          Revisar borrador <ArrowRight />
        </button>
      )}
      {preview && (
        <div className="preview">
          <b>SMS al {preview.to}</b>
          <code>{preview.text}</code>
          <button
            className="btn outline"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(preview.text)
                setNotice('Borrador copiado.')
              } catch {
                setNotice('Selecciona el texto del borrador para copiarlo.')
              }
            }}
          >
            <Copy />
            Copiar borrador
          </button>
          <a
            className="btn primary"
            onClick={() => window.setTimeout(() => setOpened(true), 100)}
            href={'sms:' + preview.to + (ios ? '&' : '?') + 'body=' + encodeURIComponent(preview.text)}
          >
            <MessageSquareText />
            Abrir Mensajes
          </a>
          <p className="fine">
            Si el texto no aparece, pega el borrador. Solo el banco puede confirmar el pago. Si no llega
            respuesta, revisa los movimientos antes de reintentar.
          </p>
        </div>
      )}
      {notice && (
        <p role="alert" className={preview ? 'hint' : 'error'}>
          {notice}
        </p>
      )}
      {!merc && (
        <a
          className="textBtn"
          target="_blank"
          rel="noreferrer"
          href="https://www.banesco.com/personas/banca-digital-personas/pagomovil/"
        >
          Consultar instrucciones de Banesco
        </a>
      )}
    </form>
  )
}
