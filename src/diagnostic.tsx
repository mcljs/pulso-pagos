import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import QRCode from 'qrcode'
import { Check, CircleX, RefreshCw } from 'lucide-react'
import {
  issue,
  keypair,
  parse,
  pay,
  publicId,
  request,
  uid,
  validateRequest,
  verify,
} from '../packages/shared/protocol.js'
import { read } from './read-qr'
import { bs } from './format'

// This isolated loop never signs with the user's key or touches the bank.
async function roundTrip(value: unknown) {
  const image = document.createElement('canvas')
  await QRCode.toCanvas(image, JSON.stringify(value), {
    width: 820,
    margin: 4,
    errorCorrectionLevel: 'M',
  })
  const data = await read(image, image.width, image.height)
  if (!data) throw Error('No se pudo decodificar la imagen.')
  return parse(data)
}
async function diagnose(step: (s: string) => void) {
  const [bank, device] = await Promise.all([keypair(), keypair()])
  const [issuer, wallet] = await Promise.all([publicId(bank.publicKey), publicId(device.publicKey)])
  const cert = await issue(bank.privateKey, wallet, 200000)
  step('Certificado temporal de Bs 2.000,00')
  const qr = validateRequest(await roundTrip(request(uid(), 'Café Ávila', 12500)))
  step('QR de cobro leído desde una imagen')
  const payment = await roundTrip(await pay(device.privateKey, cert, qr))
  step('Pago de ' + bs(qr[4]) + ' firmado y QR leído')
  const start = performance.now()
  await verify(payment, issuer, qr)
  step('Firmas verificadas en ' + Math.ceil(performance.now() - start) + ' ms')
  try {
    await verify(payment, issuer, request(qr[2], qr[3], qr[4]))
  } catch (e) {
    if (e instanceof Error && e.message.includes('otro cobro')) {
      step('QR anterior rechazado en otro cobro')
      return
    }
    throw e
  }
  throw Error('Falló la comprobación del cobro.')
}
export function Diagnostic() {
  const [steps, setSteps] = useState<string[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void diagnose((s) => {
      if (active) setSteps((list) => [...list, s])
    }).catch((err) => {
      if (active) setError(err.message)
    })
    return () => {
      active = false
    }
  }, [])
  return (
    <section className="panel diagnostic">
      <h2>
        {error
          ? 'Prueba interrumpida'
          : steps.length === 5
            ? 'Prueba local superada'
            : 'Comprobando el dispositivo…'}
      </h2>
      <p>
        Ensayo automático con claves temporales y dos imágenes QR. No usa la cámara, el banco ni tu
        saldo.
      </p>
      <div aria-live="polite">
        {steps.map((s) => (
          <div className="checked" key={s}>
            <Check />
            {s}
          </div>
        ))}
        {error && (
          <p className="error">
            <CircleX />
            {error}
          </p>
        )}
      </div>
      <button className="btn outline" onClick={() => location.reload()}>
        <RefreshCw />
        Repetir prueba
      </button>
      <Link className="btn primary" to="/">
        Volver a la billetera
      </Link>
    </section>
  )
}
