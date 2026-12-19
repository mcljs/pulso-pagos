import { useState } from 'react'
import { AudioLines, QrCode } from 'lucide-react'
import { AudioControl } from './audio-control'
import { Scanner, Code } from './qr'
import { DAY, type Charge, type Payment } from '../packages/shared/protocol.js'

const bytes = (s: string) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const id = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

// Preserve every signed field. The receiving register already has the full
// charge, which is bound to the payment by its signature.
function encode(data: Charge | Payment) {
  if (data[0] === 'C1') {
    const name = new TextEncoder().encode(data[3])
    if (name.length > 103) return
    const b = new Uint8Array(37 + name.length)
    const v = new DataView(b.buffer)
    b[0] = 0x61
    b.set(bytes(data[1]), 1)
    b.set(bytes(data[2]), 13)
    v.setUint32(25, data[4])
    v.setFloat64(29, data[5])
    b.set(name, 37)
    return b
  }
  const c = data[2]
  const b = new Uint8Array(225)
  const v = new DataView(b.buffer)
  b.set(bytes(c[1]), 0)
  b.set(bytes(c[2]), 12)
  v.setUint32(77, c[3])
  v.setFloat64(81, c[4])
  b.set(bytes(c[6]), 89)
  v.setFloat64(153, data[3])
  b.set(bytes(data[4]), 161)
  const nonce = bytes(data[1][1])
  return [
    Uint8Array.of(0x62, ...nonce, ...b.slice(0, 113)),
    Uint8Array.of(0x63, ...nonce, ...b.slice(113)),
  ]
}
function collectPayment(q: Charge) {
  let first: Uint8Array | undefined
  return (b: Uint8Array) => {
    if (id(b.slice(1, 13)) !== q[1]) throw Error('Esta señal corresponde a otro cobro.')
    if (b[0] === 0x62 && b.length === 126) {
      first = b.slice(13)
      return
    }
    if (!first || b[0] !== 0x63 || b.length !== 125)
      throw Error('Señal incompleta. Repite el pago firmado sin volver a firmar.')
    return Uint8Array.of(...first, ...b.slice(13))
  }
}
function decode(b: Uint8Array, q?: Charge) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (!q) {
    if (b[0] !== 0x61 || b.length < 38) throw Error('Se esperaba un cobro de la billetera.')
    return [
      'C1',
      id(b.slice(1, 13)),
      id(b.slice(13, 25)),
      new TextDecoder('utf-8', { fatal: true }).decode(b.slice(37)),
      v.getUint32(25),
      v.getFloat64(29),
    ]
  }
  if (b.length !== 225) throw Error('Falta parte del pago.')
  const at = v.getFloat64(81)
  const cert = [
    'B1',
    id(b.slice(0, 12)),
    id(b.slice(12, 77)),
    v.getUint32(77),
    at,
    at + DAY,
    id(b.slice(89, 153)),
  ]
  return ['P1', q, cert, v.getFloat64(153), id(b.slice(161))]
}

function Switch({ sound, toggle }: { sound: boolean; toggle: () => void }) {
  return (
    <button className="textBtn switchAudio" onClick={toggle}>
      {sound ? <QrCode /> : <AudioLines />}
      {sound ? 'Usar QR' : 'Usar sonido'}
    </button>
  )
}
export function Present({ data, solo }: { data: Charge | Payment; solo?: boolean }) {
  const [sound, setSound] = useState(false)
  const frames = solo ? undefined : encode(data)
  return (
    <>
      {frames && <Switch sound={sound} toggle={() => setSound(!sound)} />}
      {sound && frames ? (
        <>
          <p>
            Activa la escucha en el otro equipo y acerca los teléfonos. Los tonos se pueden grabar. Usa
            datos de prueba.
          </p>
          <AudioControl label={data[0] === 'C1' ? 'Emitir cobro' : 'Emitir pago'} data={frames} />
        </>
      ) : (
        <Code data={data} />
      )}
    </>
  )
}
export function ReadBank({ q, onRead }: { q?: Charge; onRead: (text: string) => Promise<void> }) {
  const [sound, setSound] = useState(false)
  return (
    <>
      <Switch sound={sound} toggle={() => setSound(!sound)} />
      {sound ? (
        <>
          <p>
            {q
              ? 'Espera las dos partes de la señal antes de verificar el pago.'
              : 'Comprueba el monto, el comercio y la referencia con la caja antes de firmar.'}
          </p>
          <AudioControl
            label={q ? 'Escuchar pago' : 'Escuchar cobro'}
            collector={q ? () => collectPayment(q) : undefined}
            onRead={async (b) => onRead(JSON.stringify(decode(b, q)))}
          />
        </>
      ) : (
        <Scanner onRead={onRead} />
      )}
    </>
  )
}
