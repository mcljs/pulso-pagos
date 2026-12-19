import { useState } from 'react'
import { ArrowRight, RotateCcw, ShieldCheck } from 'lucide-react'
import * as v from './credit'
import { bs, money } from './format'
import { Code } from './qr'

type Session = { shop: v.Book; client: v.Book; message: unknown; step: number }
const titles = [
  'Registra el saldo',
  'Crea el cobro',
  'Autoriza la compra',
  'Verifica en caja',
  'Compra de ensayo',
]
const actions = [
  'Registrar Bs 100,00',
  'Generar cobro',
  'Firmar como cliente',
  'Verificar como comercio',
  'Repetir ensayo',
]
export function Rehearsal() {
  const [session, setSession] = useState<Session>()
  const [amount, setAmount] = useState('35,00')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const step = session?.step ?? 0
  const current = session?.shop.sales[0]?.note
  const order = session?.shop.order
  async function advance() {
    setBusy(true)
    setError('')
    try {
      if (!session) {
        const [shop, client] = await Promise.all([v.freshBook(), v.freshBook()])
        const buyer = await v.readCard(JSON.stringify(v.card(client)))
        const note = await v.deposit(shop, buyer, 'Café del Parque', 10000, 'ensayo')
        v.register(shop, note)
        v.saveNote(client, await v.receiveNote(client, JSON.stringify(note)))
        setSession({ shop, client, message: note, step: 1 })
        return
      }
      const { shop, client, message } = structuredClone(session)
      if (step === 1) {
        const q = await v.invoice(shop, shop.sales[0].note, money(amount))
        v.openOrder(shop, q)
        setSession({ shop, client, message: q, step: 2 })
      } else if (step === 2) {
        const q = await v.readOrder(client, JSON.stringify(message))
        const response = await v.approve(client, q)
        v.remember(client, q, response)
        setSession({ shop, client, message: response, step: 3 })
      } else if (step === 3) {
        const entry = await v.redeem(shop, shop.order!, JSON.stringify(message))
        const receipt = v.closeOrder(shop, entry)
        v.saveNote(client, await v.receiveNote(client, JSON.stringify(receipt)))
        setSession({ shop, client, message: receipt, step: 4 })
      } else setSession(undefined)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <span className="mode ensayo">Ensayo en un equipo · {step + 1} de 5</span>
      <h2>{titles[step]}</h2>
      {step === 0 && (
        <p>
          El Café del Parque reconoce Bs 100,00 de saldo de prueba. Este ensayo usa dos claves distintas
          y pasa los códigos entre los roles en esta pantalla. Puedes apagar la red ahora.
        </p>
      )}
      {current && (
        <div className="creditBalance">
          <span>Café del Parque · Saldo del vale</span>
          <strong>{bs(current.balance)}</strong>
          {order && (
            <span>
              Compra por {bs(-order.delta)} · Quedarán {bs(order.balance)}
            </span>
          )}
        </div>
      )}
      {step === 1 && (
        <label>
          Precio de la compra en Bs
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
      )}
      {step === 2 && <p>El cliente comprueba el monto y la firma del comercio.</p>}
      {step === 3 && <p>La caja debe verificar la autorización antes de descontar el saldo.</p>}
      {step === 4 && current && (
        <p className="hint">
          <ShieldCheck />
          Compra de {bs(-current.delta)} descontada. El cliente verificó el recibo firmado.
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button disabled={busy} className="btn primary" onClick={advance}>
        {actions[step]}
        {step === 4 ? <RotateCcw /> : <ArrowRight />}
      </button>
      {session && <Code data={session.message} />}
      <p className="smallPrint">
        Sin dinero real. Las claves y el saldo de este ensayo se descartan al salir.
      </p>
    </>
  )
}
