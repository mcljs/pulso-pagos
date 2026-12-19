import { test } from 'node:test'
import assert from 'node:assert/strict'
import vippo, { probe } from '../api/vippo.js'
test('la prueba solo consulta el entorno de integración y filtra la respuesta', async () => {
  const query = async (url, options) => {
    assert.equal(options.redirect, 'error')
    if (url === 'https://developers.vippo.mobi/openapi/vippo.yaml')
      return new Response(
        'openapi: 3\nCredenciales de prueba\n| `apikey` | `demo-key` |\n| `account` | `demo-merchant` |\n| `branchCommerce` | `demo-branch` |',
      )
    assert.ok(url.startsWith('https://omi.vippo.mobi/v1/cobromovil/'))
    if (url.endsWith('/banks'))
      return Response.json({
        rtncode: 0,
        result: {
          banks: [
            { codigo: '', nombre: 'Seleccione un banco' },
            { codigo: '0134' },
            { codigo: '0134', nombre: 'Banesco' },
            { codigo: '0172', nombre: 'Bancamiga', descripcion: 'private-bank' },
          ],
        },
      })
    if (url.endsWith('/bdv/cuentas'))
      return Response.json({ rtnCode: 0, result: { cuentas: ['private-account'] } })
    assert.ok(url.endsWith('/validate_payment'))
    assert.equal(JSON.parse(options.body).issuingEntity, '0134')
    return Response.json({ rtnCode: -57, result: { banescoResponse: 'private-result' } })
  }
  const report = await probe(query)
  assert.deepEqual(report.catalog.banks, ['0134'])
  assert.equal(report.catalog.count, 2)
  assert.deepEqual(report.catalog.directory, [
    ['0134', 'Banesco'],
    ['0172', 'Bancamiga'],
  ])
  assert.equal(report.bdv.count, 1)
  assert.deepEqual(report.banesco, { code: -57, http: 200 })
  assert.doesNotMatch(JSON.stringify(report), /private-|demo-/)
})
test('no acepta datos del cliente ni peticiones externas en la prueba', async () => {
  for (const extra of [{ 'content-length': '120' }, { 'sec-fetch-site': 'cross-site' }]) {
    const response = { setHeader() {}, end() {} }
    await vippo({ method: 'POST', headers: { 'x-pulso-test': 'vippo', ...extra } }, response)
    assert.equal(response.statusCode, 400)
  }
})
