import { fresh, settle, sync } from '../server/ledger.js'
import { keypair, publicId, pay, request, uid, verify } from '../packages/shared/protocol.js'

const $ = (s) => document.querySelector(s)
const lines = $('#lines')
for (let i = 0; i < 88; i++) {
  const t = i / 87
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute(
    'd',
    `M 0 ${502 + t * 116} C 230 ${572 - t * 240}, 325 ${215 + t * 512}, 528 ${354 + t * 132} S 842 ${35 + t * 468}, 1110 ${309 - t * 254}`,
  )
  p.setAttribute('stroke-width', String(0.65 + 0.65 * t))
  p.setAttribute('opacity', String(0.32 + 0.52 * t))
  lines.append(p)
}
for (let i = 0; i < 49; i++) {
  const bar = document.createElement('i')
  bar.style.height =
    7 + 88 * Math.abs(Math.sin(i * 0.84) * Math.cos(i * 0.29)) * Math.sin((Math.PI * i) / 49) + '%'
  $('#wave').append(bar)
}
const demo = $('#demo'),
  video = $('#film'),
  player = $('video'),
  next = $('#next')
const bs = (n) => 'Bs ' + (n / 100).toFixed(2).replace('.', ',')
const pages = [
  [
    'Con conexión',
    'Reserva tu saldo',
    'Tienes Bs 500 para apartar en el banco de prueba. La reserva te permitirá firmar compras durante 24 horas.',
    'Reservar Bs 500',
  ],
  [
    'Sin conexión',
    'Una compra en Café Ávila',
    'La caja te envía el cobro. En la app puedes recibirlo por QR o sonido. Revisa el monto antes de firmar.',
    'Firmar Bs 125',
  ],
  [
    'Sin conexión',
    'Firma verificada',
    'La caja verificó la firma, pero el abono sigue pendiente. Simula que vuelve la señal para presentar el comprobante al banco de prueba.',
    'Recuperar conexión',
  ],
  [
    'Conexión recuperada',
    'Pago liquidado',
    'Ambos equipos presentaron el mismo comprobante. El simulador hizo un solo débito y un solo abono.',
    'Volver a probar',
  ],
]
let session
function show(step, rows) {
  const [phase, title, story, cta] = pages[step]
  $('#phase').textContent = phase
  $('#dtitle').textContent = title
  $('#story').textContent = story
  $('#amounts').replaceChildren(
    ...rows.map(([key, value]) => {
      const row = document.createElement('div'),
        k = document.createElement('dt'),
        v = document.createElement('dd')
      k.textContent = key
      v.textContent = value
      row.append(k, v)
      return row
    }),
  )
  document.querySelectorAll('.progress i').forEach((el, i) => el.classList.toggle('done', i <= step))
  next.textContent = cta
  next.disabled = false
  session.step = step
}
function reset() {
  session = {}
  show(0, [
    ['Cuenta de prueba', 'Bs 5.000,00'],
    ['Reserva propuesta', 'Bs 500,00'],
    ['Disponible después', 'Bs 4.500,00'],
  ])
}
next.onclick = async () => {
  const s = session
  next.disabled = true
  try {
    if (s.step === 0) {
      const [bank, buyer] = await Promise.all([keypair(true), keypair()])
      s.buyer = buyer
      s.db = fresh({
        public: await publicId(bank.publicKey),
        private: await crypto.subtle.exportKey('jwk', bank.privateKey),
      })
      s.wallet = await publicId(buyer.publicKey)
      const r = await sync(s.db, { wallet: s.wallet, payments: [], reserve: [null, 50000] })
      s.cert = r.cert
      s.charge = request(uid(), 'Café Ávila', 12500)
      if (s === session)
        show(1, [
          ['Comercio', s.charge[3]],
          ['Saldo reservado', bs(s.cert[3])],
          ['Monto de la compra', bs(s.charge[4])],
        ])
    } else if (s.step === 1) {
      s.payment = await pay(s.buyer.privateKey, s.cert, s.charge)
      await verify(s.payment, s.db.keys.public, s.charge)
      if (s === session)
        show(2, [
          ['Saldo sin conexión', bs(s.cert[3] - s.charge[4])],
          ['Cobro pendiente', bs(s.charge[4])],
          ['Referencia', s.charge[1].slice(-8)],
        ])
    } else if (s.step === 2) {
      await settle(s.db, s.payment)
      const r = await sync(s.db, { wallet: s.wallet, payments: [s.payment] })
      const m = s.db.merchants[s.charge[2]]
      if (!m || m.count !== 1 || r.stats.settled !== 1) throw Error()
      if (s === session)
        show(3, [
          ['Débito al cliente', bs(s.charge[4])],
          ['Comisión de prueba', bs(m.fees)],
          ['Abono al comercio', bs(m.credited)],
          ['Saldo sin conexión', bs(r.funds.held)],
        ])
    } else reset()
  } catch {
    if (s !== session) return
    $('#story').textContent =
      'No se pudo completar la prueba. Abre la página en un navegador actualizado por HTTPS o usa el video de demostración.'
    $('#dtitle').textContent = 'Prueba interrumpida'
    next.disabled = false
    next.textContent = 'Reiniciar'
    s.step = 3
  }
}
document.querySelectorAll('[data-demo]').forEach(
  (b) =>
    (b.onclick = () => {
      reset()
      demo.showModal()
    }),
)
$('[data-video]').onclick = () => {
  video.showModal()
  player.volume = 0.22
  player.play().catch(() => {})
}
for (const d of [demo, video]) {
  d.querySelector('[data-close]').onclick = () => d.close()
  d.addEventListener('click', (e) => {
    if (e.target === d && !d.matches(':hover')) d.close()
  })
}
video.onclose = () => player.pause()
demo.onclose = () => {
  session = undefined
}

const sample = $('audio')
const listen = $('#listen')
for (let i = 0; i < 33; i++) {
  const bar = document.createElement('i')
  bar.style.height = 12 + 83 * Math.abs(Math.sin(i * 0.66) * Math.cos(i * 0.23)) + '%'
  bar.style.animationDelay = -i * 0.17 + 's'
  $('.sampleWave').append(bar)
}
function stopSample() {
  sample.pause()
  sample.currentTime = 0
  $('.listen').classList.remove('playing')
  $('#listen span').textContent = 'Escuchar un cobro'
}
listen.onclick = async () => {
  if (!sample.paused) return stopSample()
  try {
    await sample.play()
    $('.listen').classList.add('playing')
    $('#listen span').textContent = 'Detener sonido'
  } catch {
    $('#sampleNote').textContent = 'No se pudo reproducir el sonido. Prueba con el video.'
  }
}
sample.onended = stopSample
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopSample()
})
document
  .querySelectorAll('[data-video], [data-demo]')
  .forEach((el) => el.addEventListener('click', stopSample))
