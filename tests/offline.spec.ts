import { test, expect, type Page } from '@playwright/test'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function start(page: Page) {
  page.on('pageerror', (e) => console.log(e.message))
  await page.goto('/')
  if (await page.evaluate(() => navigator.onLine)) {
    await button(page, 'Reservar saldo').click()
    await button(page, 'Bs 2.000').click()
    await button(page, 'Autorizar reserva de Bs 2.000,00').click()
    await button(page, 'Confirmar reserva de Bs 2.000,00').click()
  }
  await expect(page.getByText('Lista sin internet', { exact: true })).toBeVisible({ timeout: 12000 })
  await expect(page.locator('.total')).toHaveText(/2[.]000,00/)
}
test('dos billeteras aisladas, QR reales sin red y liquidación idempotente', async ({
  browser,
}, testInfo) => {
  const view = { viewport: { width: 390, height: 844 } }
  const a = await browser.newContext(view),
    b = await browser.newContext(view)
  let buyer = await a.newPage(),
    shop = await b.newPage()
  await Promise.all([start(buyer), start(shop)])
  await buyer.screenshot({ path: testInfo.outputPath('phone.png'), fullPage: true })
  await shop.setViewportSize({ width: 1440, height: 940 })
  await shop.screenshot({ path: testInfo.outputPath('desktop.png') })
  await Promise.all([a.setOffline(true), b.setOffline(true)])
  await buyer.close()
  await shop.close()
  buyer = await a.newPage()
  shop = await b.newPage()
  await Promise.all([start(buyer), start(shop)])
  await button(shop, 'Cobrar').click()
  await shop.getByLabel('Monto a cobrar').fill('135,75')
  await shop.getByLabel('Nombre del comercio').fill('Panadería La Torre')
  await button(shop, 'Generar QR de cobro').click()
  const getQR = async (page: Page) =>
    Buffer.from(
      (await page.locator('canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL())).split(
        ',',
      )[1],
      'base64',
    )
  const read = async (page: Page, buffer: Buffer) =>
    page.locator('input[type=file]').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer })
  const charge = await getQR(shop)
  await button(buyer, 'Pagar').click()
  await read(buyer, charge)
  await button(buyer, 'Firmar pago').click()
  const payment = await getQR(buyer)
  await button(shop, 'Verificar pago').click()
  await read(shop, payment)
  await expect(shop.getByText('Firma verificada')).toBeVisible()
  await expect(shop.getByText('Por liquidar', { exact: true }).last()).toBeVisible()
  await button(shop, 'Listo').click()
  await shop.reload()
  await expect(shop.getByText('Por liquidar', { exact: true })).toBeVisible()
  await button(shop, 'Cobrar').click()
  await shop.getByLabel('Monto a cobrar').fill('135,75')
  await button(shop, 'Generar QR de cobro').click()
  await button(shop, 'Verificar pago').click()
  await read(shop, payment)
  await expect(shop.getByRole('alert')).toContainText('otro cobro')
  await button(shop, 'Cerrar').click()
  await buyer.reload()
  await expect(buyer.locator('.total')).toHaveText('Bs 1.864,25')
  await a.setOffline(false)
  await expect(buyer.getByText('Liquidado', { exact: true })).toBeVisible()
  await b.setOffline(false)
  await expect(shop.getByText('Liquidado', { exact: true })).toBeVisible()
  await a.close()
  await b.close()
})
test('ensayo en un equipo, pausa, historial y panel bancario', async ({ page }) => {
  await start(page)
  await button(page, 'En línea').click()
  await button(page, 'Pausar conexión al banco').click()
  await button(page, 'Probar en este equipo').click()
  await button(page, 'Generar QR de cobro').click()
  await button(page, 'Continuar como comprador').click()
  await button(page, 'Firmar pago').click()
  await button(page, 'Verificar como comercio').click()
  await expect(page.getByText('Firma verificada')).toBeVisible()
  await button(page, 'Listo').click()
  await button(page, 'Banco en pausa').click()
  await button(page, 'Reanudar conexión').click()
  await page.getByRole('link', { name: 'Actividad' }).click()
  await expect(page.getByText('Liquidado', { exact: true })).toHaveCount(2)
  await page.getByRole('link', { name: 'Banco', exact: true }).click()
  await button(page, 'Simular doble gasto').click()
  await expect(page.getByText(/bloqueó la billetera/)).toBeVisible()
})
test('simulación SMS sin red, sin enlaces reales y sin enviar datos al servidor', async ({
  page,
}) => {
  await start(page)
  await page.context().setOffline(true)
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await button(page, 'Sin conexión').click()
  await button(page, 'Simular respaldo por SMS').click()
  await expect(page.getByText(/Esto es una simulación/)).toBeVisible()
  await page.getByLabel('Código del banco de destino (ejemplo)').fill('0001')
  await page.getByLabel('Teléfono de prueba').fill('04000000001')
  await page.getByLabel('Cédula o RIF de ejemplo').fill('10123456')
  await page.getByLabel('Monto en bolívares (prueba)').fill('300')
  await button(page, 'Revisar borrador simulado').click()
  await expect(page.locator('code')).toHaveText('0001 04000000001 V 10123456 300,00')
  await expect(page.locator('a[href^="sms:"]')).toHaveCount(0)
  await button(page, 'Simular confirmación (sin envío real)').click()
  await expect(page.getByText('Simulación completada')).toBeVisible()
  expect(requests).toEqual([])
  await button(page, 'Cerrar').click()
  await page.goto('/#/prueba')
  await expect(page.getByText('Prueba local superada')).toBeVisible()
  await page.goto('/#/ruta-que-no-existe')
  await expect(page.getByText('Esta ruta no existe en Pulso')).toBeVisible()
  await page.goto('/#/terminos')
  await expect(page.getByText('Términos y alcance')).toBeVisible()
  await page.goto('/#/privacidad')
  await expect(page.getByText('Política de privacidad')).toBeVisible()
})
test('lector de cámara con vídeo sintético y cierre de pistas', async ({ page }) => {
  await start(page)
  await page.context().setOffline(true)
  await button(page, 'Cobrar').click()
  await button(page, 'Bs 100').click()
  await button(page, 'Generar QR de cobro').click()
  await page.locator('canvas').evaluate((node) => {
    const canvas = node as HTMLCanvasElement
    const stream = canvas.captureStream(10)
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const id = setInterval(() => {
          if (!stream.active) {
            clearInterval(id)
            document.body.dataset.stopped = 'yes'
            return
          }
          canvas.getContext('2d')!.drawImage(canvas, 0, 0)
        }, 80)
        return stream
      },
    })
  })
  await button(page, 'Cerrar').click()
  await button(page, 'Pagar').click()
  await expect(page.getByText('Confirmar pago', { exact: true })).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-stopped', 'yes')
})

test('reserva explícita con confirmación, respuesta perdida y recuperación sin repetir la retención', async ({
  page,
}) => {
  await page.goto('/')
  await expect(button(page, 'Reservar saldo')).toBeEnabled()
  await expect(button(page, 'Pagar')).toBeDisabled()
  await button(page, 'Reservar saldo').click()
  await page.getByLabel('Monto exacto a reservar').fill('2100')
  await expect(button(page, 'Autorizar reserva')).toBeDisabled()
  await page.getByLabel('Monto exacto a reservar').fill('400,50')
  await page.route('**/api/bank', async (route) => {
    if (!route.request().postDataJSON().reserve) return route.continue()
    const res = await route.fetch()
    expect(res.ok()).toBeTruthy()
    await route.abort()
  })
  await button(page, 'Autorizar reserva de Bs 400,50').click()
  await button(page, 'Confirmar reserva de Bs 400,50').click()
  await expect(page.getByRole('dialog')).toContainText('No se confirmó la reserva')
  await button(page, 'Cerrar').click()
  await page.unroute('**/api/bank')
  await page.reload()
  await expect(page.locator('.total')).toHaveText('Bs 400,50')
  await page.getByRole('link', { name: 'Banco', exact: true }).click()
  await expect(page.locator('.bankAmount').first()).toHaveText('Bs 4.599,50')
  await expect(button(page, 'Reservar saldo')).toHaveCount(0)
})
