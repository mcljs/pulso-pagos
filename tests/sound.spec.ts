import { writeFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
async function start(page: Page, path: string) {
  page.on('pageerror', (err) => console.log(err.message))
  await page.addInitScript(() => {
    // Two browsers share only PCM. The sender never plays on real speakers,
    // the receiver never opens the system microphone.
    const original = AudioBufferSourceNode.prototype.start
    const cache = window as unknown as {
      wave?: string
      receive?: (b64: string) => void
      track?: MediaStreamTrack
    }
    AudioBufferSourceNode.prototype.start = function (...args) {
      this.disconnect()
      const samples = this.buffer!.getChannelData(0)
      const bytes = new Uint8Array(samples.buffer)
      let raw = ''
      for (let i = 0; i < bytes.length; i += 16384)
        raw += String.fromCharCode(...bytes.slice(i, i + 16384))
      cache.wave = btoa(raw)
      original.apply(this, args)
    }
    navigator.mediaDevices.getUserMedia = async (options) => {
      if (!options?.audio) throw Error('No camera')
      const ctx = new AudioContext({ sampleRate: 48000 })
      await ctx.resume()
      const out = ctx.createMediaStreamDestination()
      cache.track = out.stream.getAudioTracks()[0]
      cache.receive = (b64) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
        const source = ctx.createBufferSource()
        const buffer = ctx.createBuffer(1, bytes.length / 4, 48000)
        const f = new Float32Array(bytes.buffer)
        for (let i = 0; i < f.length; i++) f[i] = f[i] * 0.6 + 0.001 * Math.sin(i * 0.2)
        buffer.copyToChannel(f, 0)
        source.buffer = buffer
        source.connect(out)
        original.call(source, ctx.currentTime + 0.15)
      }
      return out.stream
    }
  })
  await page.goto('/#/' + path)
  if (!path) await expect(page.getByText('Lista para cobrar', { exact: true })).toBeVisible()
  else
    await expect(page.getByText('Lista sin internet', { exact: true })).toBeVisible({ timeout: 12000 })
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible()
}
async function capture(buyer: Page, shop: Page, frame: number) {
  if (!process.env.PULSO_FILM) return
  for (const [i, p] of [buyer, shop].entries()) {
    await p.evaluate(() => window.scrollTo(0, 0))
    await p.screenshot({ path: test.info().outputPath('pair-' + frame + '-' + i + '.png') })
  }
}
async function transfer(sender: Page, receiver: Page, what: string, frame: number) {
  await click(receiver, 'Escuchar ' + what)
  await expect(receiver.getByText(/Escuchando…/)).toBeVisible({ timeout: 6000 })
  await sender.evaluate(() => delete (window as any).wave)
  await click(sender, 'Emitir ' + what)
  await sender.waitForFunction(() => !!(window as any).wave, undefined, { timeout: 6000 })
  const pcm = await sender.evaluate(() => (window as any).wave as string)
  if (process.env.PULSO_FILM) {
    writeFileSync(test.info().outputPath('audio' + frame + '.raw'), Buffer.from(pcm, 'base64'))
    const buyerSends = ['enlace', 'autorización'].includes(what)
    await capture(buyerSends ? sender : receiver, buyerSends ? receiver : sender, frame)
  }
  await receiver.evaluate((data) => (window as any).receive(data), pcm)
  await expect
    .poll(() => receiver.evaluate(() => (window as any).track?.readyState), { timeout: 19000 })
    .toBe('ended')
  await expect(sender.getByText(/Sonido emitido/)).toBeVisible({ timeout: 5500 })
}
async function qr(from: Page, to: Page) {
  const canvas = from.locator('canvas')
  await expect.poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).width)).toBeGreaterThan(700)
  const base64 = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL().split(',')[1])
  await to
    .locator('input[type=file]')
    .setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') })
}
test('Pago Móvil por dos señales de audio sin red, persistencia y un solo borrador', async ({
  browser,
}, info) => {
  const buyer = await browser.newPage(),
    shop = await browser.newPage()
  const requests: string[] = []
  for (const page of [buyer, shop])
    page.on('request', (r) => {
      if (['xhr', 'fetch'].includes(r.resourceType())) requests.push(r.url())
    })
  await Promise.all([start(buyer, 'sonido'), start(shop, 'sonido')])
  await buyer.screenshot({ path: info.outputPath('portada.png') })
  await capture(buyer, shop, 1)
  await click(buyer, 'Soy cliente')
  await click(shop, 'Soy comercio')
  await transfer(buyer, shop, 'enlace', 2)
  await expect(shop.locator('.match strong')).toHaveText(
    await buyer.locator('.match strong').innerText(),
  )
  await shop.getByLabel('Banco receptor').selectOption('0102')
  await shop.getByLabel('Teléfono afiliado').fill('04141234567')
  await shop.getByLabel('Cédula o RIF').fill('10123456')
  await shop.getByLabel('Monto en Bs').fill('12,35')
  await shop.getByRole('checkbox').check()
  await click(shop, 'Preparar cobro cifrado')
  await transfer(shop, buyer, 'cobro', 3)
  await expect(buyer.getByText('Cobro recibido por sonido')).toBeVisible()
  await expect(buyer.locator('.match strong')).toHaveText(
    await shop.locator('.match strong').innerText(),
  )
  await buyer.screenshot({ path: info.outputPath('received.png') })
  await capture(buyer, shop, 4)
  await buyer.getByRole('checkbox').check()
  await click(buyer, 'Guardar para pagar con señal')
  await expect(buyer.getByText('Pago pendiente')).toBeVisible()
  await buyer.reload()
  await click(buyer, 'Retomar pago pendiente')
  await capture(buyer, shop, 5)
  await expect(buyer.getByRole('button', { name: 'Preparar SMS real' })).toBeDisabled()
  await buyer.getByRole('checkbox').check()
  await click(buyer, 'Preparar SMS real')
  await expect(buyer.getByRole('link', { name: 'Abrir Mensajes' })).toHaveAttribute(
    'href',
    'sms:2846?body=' + encodeURIComponent('0102 04141234567 V 10123456 12,35'),
  )
  await buyer.reload()
  await click(buyer, 'Revisar SMS preparado')
  await expect(buyer.getByRole('link', { name: 'Abrir Mensajes' })).toHaveCount(0)
  expect(requests).toEqual([])
  await Promise.all([buyer.close(), shop.close()])
})
test('vale sin red por audio con cobro, autorización y recibo firmados', async ({ browser }) => {
  test.setTimeout(65000)
  const buyer = await browser.newPage(),
    shop = await browser.newPage()
  await Promise.all([start(buyer, 'vales'), start(shop, 'vales')])
  await click(buyer, 'Soy cliente')
  await click(buyer, 'Mostrar mi QR')
  await click(shop, 'Soy comercio')
  await click(shop, 'Registrar saldo')
  await qr(buyer, shop)
  await shop.getByLabel('Nombre del comercio').fill('Tienda')
  await shop.getByLabel('Monto a sumar').fill('50')
  await click(shop, 'Crear saldo de ensayo')
  await click(buyer, 'Leer saldo o recibo')
  await qr(shop, buyer)
  await click(buyer, 'Volver a mis vales')
  await click(shop, 'Volver a la caja')
  await click(shop, 'Cobrar')
  await shop.getByLabel('Monto de la compra').fill('12,75')
  await click(shop, 'Crear cobro')
  await click(buyer, 'Pagar con vale')
  await transfer(shop, buyer, 'cobro', 6)
  await click(buyer, 'Autorizar compra')
  await click(shop, 'Leer autorización')
  await transfer(buyer, shop, 'autorización', 7)
  await expect(shop.getByText('Compra de ensayo')).toBeVisible()
  await click(buyer, 'Leer recibo')
  await transfer(shop, buyer, 'recibo', 8)
  await expect(buyer.getByText(/Firma de la caja verificada/)).toBeVisible()
  await click(buyer, 'Volver a mis vales')
  await expect(buyer.locator('.creditBalance strong')).toHaveText('Bs 37,25')
  await click(shop, 'Volver a la caja')
  await capture(buyer, shop, 9)
  await Promise.all([buyer.close(), shop.close()])
})

test('prueba local de sonido sin datos bancarios y cancelación del micrófono', async ({ page }) => {
  await start(page, 'sonido')
  await page.getByText('Probar altavoz y micrófono en este equipo').click()
  await click(page, 'Iniciar prueba de sonido')
  await page.waitForFunction(() => !!(window as any).wave, undefined, { timeout: 6000 })
  await page.evaluate(() => (window as any).receive((window as any).wave))
  await expect(page.getByText(/Prueba correcta/)).toBeVisible({ timeout: 7500 })
  expect(await page.evaluate(() => (window as any).track.readyState)).toBe('ended')
  await click(page, 'Soy comercio')
  await click(page, 'Escuchar enlace')
  await expect(page.getByText(/Escuchando…/)).toBeVisible()
  await click(page, 'Detener')
  await expect.poll(() => page.evaluate(() => (window as any).track.readyState)).toBe('ended')
  await click(page, 'Volver')
  await expect(page.getByRole('button', { name: 'Retomar pago pendiente' })).toHaveCount(0)
})

test('reserva bancaria y pago por audio entre dos equipos con abono al reconectar', async ({
  browser,
}, info) => {
  const buyer = await browser.newPage(),
    shop = await browser.newPage()
  await Promise.all([start(buyer, ''), start(shop, '')])
  await expect(shop.getByRole('button', { name: 'Pagar', exact: true })).toBeDisabled()
  await buyer.context().setOffline(false)
  await click(buyer, 'Reservar saldo')
  await buyer.getByLabel('Monto a reservar').fill('500')
  await buyer.screenshot({ path: info.outputPath('reserva.png') })
  await click(buyer, 'Autorizar reserva')
  await expect(buyer.locator('.total')).toHaveText('Bs 500,00')
  await buyer.context().setOffline(true)
  await buyer.reload()
  await click(shop, 'Cobrar')
  await shop.getByLabel('Monto a cobrar').fill('125')
  await shop.getByLabel('Nombre del comercio').fill('Café Ávila')
  await click(shop, 'Generar QR de cobro')
  await click(buyer, 'Pagar')
  for (const p of [buyer, shop]) await click(p, 'Usar sonido')
  await transfer(shop, buyer, 'cobro', 10)
  await expect(buyer.getByText('a Café Ávila')).toBeVisible()
  await click(buyer, 'Firmar pago')
  await click(shop, 'Verificar pago')
  for (const p of [buyer, shop]) await click(p, 'Usar sonido')
  await transfer(buyer, shop, 'pago', 11)
  await expect(shop.getByText('Firma verificada')).toBeVisible()
  await expect(shop.getByText(/aún no tiene un abono/)).toBeVisible()
  await shop.context().setOffline(false)
  await expect(shop.getByRole('dialog')).toContainText('Bs 123,75')
  await click(shop, 'Listo')
  await buyer.context().setOffline(false)
  await expect(buyer.getByText('Liquidado', { exact: true })).toBeVisible()
  await click(buyer, 'Listo')
  await expect(buyer.locator('.total')).toHaveText('Bs 375,00')
  for (const page of [buyer, shop]) {
    await page.getByRole('link', { name: 'Banco', exact: true }).click()
    await expect(page.locator('.bankAmount').last()).toHaveText(page === shop ? 'Bs 123,75' : 'Bs 0,00')
    await expect(page.locator('.bankAmount').first()).toHaveText(
      page === shop ? 'Bs 5.000,00' : 'Bs 4.500,00',
    )
    await page.screenshot({
      path: info.outputPath(page === shop ? 'caja.png' : 'cliente.png'),
      fullPage: true,
    })
    await page.close()
  }
})
