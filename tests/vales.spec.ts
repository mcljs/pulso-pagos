import { test, expect, type Page } from '@playwright/test'

const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
async function qr(p: Page) {
  const code = p.locator('canvas')
  await expect.poll(() => code.evaluate((c) => (c as HTMLCanvasElement).width)).toBeGreaterThan(700)
  return Buffer.from(
    (await code.evaluate((c) => (c as HTMLCanvasElement).toDataURL())).split(',')[1],
    'base64',
  )
}
async function scan(p: Page, buffer: Buffer) {
  await p.locator('input[type=file]').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer })
}
async function start(p: Page) {
  await p.goto('/#/vales')
  await expect(p.getByText('Lista sin internet', { exact: true })).toBeVisible()
  await p.context().setOffline(true)
  await p.reload()
  await expect(p.getByText('Sin conexión', { exact: true })).toBeVisible()
  expect(await p.evaluate(() => navigator.onLine)).toBe(false)
}
test('vale con dos dispositivos sin red, saldo persistido y autorización de un solo uso', async ({
  browser,
}, info) => {
  const opts = { viewport: { width: 390, height: 844 } }
  const a = await browser.newContext(opts),
    b = await browser.newContext(opts)
  const buyer = await a.newPage(),
    shop = await b.newPage()
  const requests: string[] = []
  for (const p of [buyer, shop])
    p.on('request', (r) => {
      if (['fetch', 'xhr'].includes(r.resourceType())) requests.push(r.url())
    })
  let frame = 0
  const capture = async () => {
    frame++
    for (const [index, p] of [buyer, shop].entries()) {
      await p.evaluate(async () => {
        await document.fonts.ready
        window.scrollTo(0, 0)
      })
      expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await p.screenshot({ path: info.outputPath('pair-' + frame + '-' + index + '.png') })
    }
  }
  await Promise.all([start(buyer), start(shop)])
  await capture()
  await click(buyer, 'Soy cliente')
  await click(buyer, 'Mostrar mi QR')
  const identity = await qr(buyer)
  await click(shop, 'Soy comercio')
  await click(shop, 'Registrar saldo')
  await scan(shop, identity)
  await shop.getByLabel('Nombre del comercio').fill('Café del Parque')
  await shop.getByLabel('Monto a sumar').fill('100')
  await capture()
  await click(shop, 'Crear saldo de ensayo')
  const initial = await qr(shop)
  await click(buyer, 'Leer saldo o recibo')
  await scan(buyer, initial)
  await click(buyer, 'Volver a mis vales')
  await expect(buyer.locator('.creditBalance strong')).toHaveText('Bs 100,00')
  await capture()
  await click(shop, 'Volver a la caja')
  await click(shop, 'Cobrar')
  await shop.getByLabel('Monto de la compra').fill('100,01')
  await click(shop, 'Crear cobro')
  await expect(shop.getByRole('alert')).toContainText('Saldo insuficiente')
  await shop.getByLabel('Monto de la compra').fill('35')
  await click(shop, 'Crear cobro')
  const order = await qr(shop)
  await click(buyer, 'Pagar con vale')
  await scan(buyer, order)
  await expect(buyer.getByText('Autorizar compra')).toBeVisible()
  await capture()
  await click(buyer, 'Autorizar compra')
  await qr(buyer)
  await buyer.reload()
  await click(buyer, 'Soy cliente')
  await click(buyer, 'Ver autorización pendiente')
  const response = await qr(buyer)
  await shop.reload()
  await click(shop, 'Soy comercio')
  await click(shop, 'Retomar cobro de Bs 35,00')
  await qr(shop)
  await capture()
  await click(shop, 'Leer autorización')
  await scan(shop, response)
  const receipt = await qr(shop)
  await expect(shop.getByText('Compra de ensayo')).toBeVisible()
  await click(buyer, 'Leer recibo')
  await scan(buyer, receipt)
  await expect(buyer.getByText(/Firma de la caja verificada/)).toBeVisible()
  await capture()
  await Promise.all([buyer.reload(), shop.reload()])
  await click(buyer, 'Soy cliente')
  await click(shop, 'Soy comercio')
  await expect(buyer.locator('.creditBalance strong')).toHaveText('Bs 65,00')
  await expect(shop.locator('.account')).toContainText('Bs 65,00')
  await capture()
  await click(buyer, 'Leer saldo o recibo')
  await scan(buyer, initial)
  await expect(buyer.getByRole('alert')).toContainText('Saldo anterior')
  await click(shop, 'Cobrar')
  await shop.getByLabel('Monto de la compra').fill('35')
  await click(shop, 'Crear cobro')
  await click(shop, 'Leer autorización')
  await scan(shop, response)
  await expect(shop.getByRole('alert')).toContainText('otro cobro')
  expect(requests).toEqual([])
  await Promise.all([a.close(), b.close()])
})
test('ensayo individual sin red y sin contaminar los vales', async ({ page }) => {
  await start(page)
  await click(page, 'Ensayar en este equipo')
  await click(page, 'Registrar Bs 100,00')
  await page.getByLabel('Precio de la compra').fill('28,50')
  await click(page, 'Generar cobro')
  await click(page, 'Firmar como cliente')
  await click(page, 'Verificar como comercio')
  await expect(page.locator('.creditBalance strong')).toHaveText('Bs 71,50')
  await click(page, 'Volver')
  await click(page, 'Soy comercio')
  await expect(page.locator('.account')).toHaveCount(0)
})

test('anticipo de prueba en almacenamiento aislado, otro cliente y dos pestañas de caja', async ({
  browser,
}) => {
  const buyer = await browser.newPage(),
    shop = await (await browser.newContext()).newPage(),
    other = await browser.newPage()
  await Promise.all([start(buyer), start(shop), start(other)])
  await click(buyer, 'Soy cliente')
  await click(buyer, 'Mostrar mi QR')
  const identity = await qr(buyer)
  await click(shop, 'Soy comercio')
  await click(shop, 'Registrar saldo')
  await scan(shop, identity)
  await click(shop, 'Anticipo recibido')
  await shop.getByLabel('Nombre del comercio').fill('Prueba local')
  await shop.getByLabel('Monto a sumar').fill('42')
  await click(shop, 'Registrar anticipo')
  await expect(shop.getByRole('checkbox')).not.toBeChecked()
  await expect(shop.locator('canvas')).toHaveCount(0)
  await shop.getByRole('checkbox').check()
  await click(shop, 'Registrar anticipo')
  const initial = await qr(shop)
  await click(other, 'Soy cliente')
  await click(other, 'Leer saldo o recibo')
  await scan(other, initial)
  await expect(other.getByRole('alert')).toContainText('otro cliente')
  await click(buyer, 'Leer saldo o recibo')
  await scan(buyer, initial)
  await click(buyer, 'Volver a mis vales')
  await click(shop, 'Volver a la caja')
  await click(shop, 'Registrar saldo')
  await scan(shop, identity)
  await shop.getByLabel('Nombre del comercio').fill('Prueba local')
  await shop.getByLabel('Monto a sumar').fill('13')
  await click(shop, 'Crear saldo de ensayo')
  await click(shop, 'Volver a la caja')
  await expect(shop.locator('.account')).toHaveCount(2)
  await shop
    .locator('.account')
    .filter({ hasText: 'Anticipo registrado' })
    .getByRole('button', { name: 'Cobrar' })
    .click()
  await shop.getByLabel('Monto de la compra').fill('42')
  await click(shop, 'Crear cobro')
  const order = await qr(shop)
  await click(buyer, 'Pagar con vale')
  await scan(buyer, order)
  await click(buyer, 'Autorizar compra')
  const signed = await qr(buyer)
  const tab = await shop.context().newPage()
  await tab.goto('/#/vales')
  await click(tab, 'Soy comercio')
  await click(tab, 'Retomar cobro de Bs 42,00')
  await Promise.all([shop, tab].map((p) => click(p, 'Leer autorización')))
  await Promise.all([shop, tab].map((p) => scan(p, signed)))
  const results = await Promise.all(
    [shop, tab].map((p) =>
      p.locator('h2:has-text("Compra pagada"), [role=alert]').innerText({ timeout: 5000 }),
    ),
  )
  expect(results.sort()).toEqual(['Cobro cancelado o ya pagado.', 'Compra pagada con vale'])
  await shop.reload()
  await click(shop, 'Soy comercio')
  await expect(shop.locator('.account').filter({ hasText: 'Anticipo registrado' })).toContainText(
    'Bs 0,00',
  )
  await expect(shop.locator('.account').filter({ hasText: 'Ensayo' })).toContainText('Bs 13,00')
  await Promise.all([shop, buyer, other].map((p) => p.context().close()))
})

test('referencia bancaria manual en una sola caja, sin conexión y sin duplicar saldo', async ({
  browser,
}) => {
  const buyer = await browser.newPage(),
    shop = await browser.newPage()
  await Promise.all([start(buyer), start(shop)])
  await click(buyer, 'Soy cliente')
  await click(buyer, 'Mostrar mi QR')
  const identity = await qr(buyer)
  await click(shop, 'Soy comercio')
  const credit = async (ref: string, first: boolean) => {
    await click(shop, 'Registrar saldo')
    await scan(shop, identity)
    await click(shop, 'Anticipo recibido')
    if (first) await shop.getByLabel('Nombre del comercio').fill('Ensayo')
    await shop.getByLabel('Monto a sumar').fill('10')
    await shop.getByLabel('Medio del anticipo').selectOption('pm')
    await shop.getByLabel('Banco receptor').selectOption('Banco de Venezuela')
    await shop.getByLabel('Referencia completa').fill(ref)
    await shop.getByRole('checkbox').check()
    await click(shop, 'Registrar anticipo')
  }
  await credit('000123456789', true)
  const receipt = await qr(shop)
  await click(buyer, 'Leer saldo o recibo')
  await scan(buyer, receipt)
  await expect(buyer.getByText(/Ref. …6789/)).toContainText('Confirmado manualmente')
  await expect(buyer.locator('main')).not.toContainText('123456789')
  await click(shop, 'Volver a la caja')
  await credit('123456789', false)
  await expect(shop.getByRole('alert')).toContainText('ya registró')
  await shop.reload()
  await click(shop, 'Soy comercio')
  await expect(shop.locator('.account')).toContainText('Bs 10,00')
  await Promise.all([buyer, shop].map((p) => p.context().close()))
})

test('prueba de ViPPO separada de los vales, conserva el resultado sin red', async ({ page }) => {
  const live = process.env.PULSO_LIVE_SANDBOX === '1'
  if (!live)
    await page.route('**/api/vippo', async (route) => {
      expect(route.request().postData()).toBeNull()
      await route.fulfill({
        json: {
          sandbox: true,
          at: Date.now(),
          catalog: {
            http: 200,
            code: 0,
            count: 3,
            banks: ['0102', '0105', '0134'],
            directory: [
              ['0102', 'Banco de Venezuela'],
              ['0105', 'Mercantil'],
              ['0134', 'Banesco'],
            ],
          },
          bdv: { http: 200, code: 0, count: 0 },
          banesco: { http: 200, code: -57 },
        },
      })
    })
  await page.goto('/#/vales')
  await expect(page.getByText('Lista sin internet', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Pago Móvil y prueba bancaria' }).click()
  await click(page, 'Consultar ViPPO')
  await expect(page.getByText(/Referencia de prueba no encontrada/)).toBeVisible({ timeout: 22000 })
  await expect(page.getByText(/entidades · Banco de Venezuela/)).toBeVisible()
  await expect(page.getByText(/Código -57/)).toBeVisible()
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.getByText(/Referencia de prueba no encontrada/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Consultar ViPPO' })).toBeDisabled()
  await page.getByText('Ver todos los bancos').click()
  await page.getByLabel('Buscar banco').fill('0134')
  await expect(page.locator('details .line')).toHaveCount(1)
  await expect(page.locator('details .line')).toContainText(/Banesco/i)
  await page.getByRole('link', { name: 'Volver a vales' }).click()
  await click(page, 'Soy comercio')
  await expect(page.locator('.account')).toHaveCount(0)
})
