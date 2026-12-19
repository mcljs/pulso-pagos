import QRCode from 'qrcode'
import { chromium } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  await page.goto(pathToFileURL('public/presentacion/index.html').href)
  await page.addStyleTag({
    content: `
    @page {size:A4;margin:0}
    :root{font-size:14px;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    body {width:210mm;height:297mm;display:flex;flex-direction:column}
    .frame{width:89%}
    header{height:65px}
    .wordmark{font-size:25px}
    nav,.listen,#sampleNote,.topbutton,.actions,.mainBtn,.faq,footer a:not(.wordmark){display:none}
    .stage{display:grid;min-height:0;height:288px;grid-template-columns:62% 38%;text-align:left}
    .intro{padding:0 0 10px}.intro p{margin:0;font-size:15.5px;max-width:414px;line-height:1.43}
    h1{font-size:56px;margin:10px 0 14px}.origin{justify-content:flex-start;font-size:11px}
    .art{height:100%}.device{font-size:6.2px;box-shadow:none;transform:rotate(9deg)}.threads{left:0;width:155%}#lines{stroke:#a5f88a}#lines path:nth-child(even){display:none}.art:before{display:none}.screen,.receipt,.tick{box-shadow:none}.fine{margin-top:11px;font-size:12px}
    .block{padding:24px 0}.kicker{font-size:12px;margin-bottom:10px}
    h2{font-size:32px}.steps{grid-template-columns:repeat(3,1fr);margin-top:22px;gap:3.5%}
    .steps article{padding-top:15px}.steps svg{width:26px;height:26px}.steps h3{font-size:17px;margin:9px 0}
    .steps p,.work p,.channels>div>p{font-size:14px;line-height:1.42}
    .channels{display:grid;grid-template-columns:41% 54%;gap:5%}.channels>div>p{margin:14px 0}
    .work h3{font-size:19px;margin:0 0 13px}.work h4{font-size:16px}
    .work article{padding:9px 0}.work p{margin-top:3px}
    footer .wordmark{display:none}footer{flex:1;display:flex;align-items:center}footer .frame{padding:10px 0}
    .channels .evidence{display:flex;gap:12px;align-items:center;font-size:13px;color:#d2ff94;font-weight:650;margin-bottom:0}
    .evidence img{width:84px;height:84px;border-radius:7px}footer a.site:not(.wordmark){display:block;font-size:13px;color:#0b392f}
    .channels .evidence b{display:block;font:800 30px Manrope;letter-spacing:-.04em}
  `,
  })
  const url = 'https://pulso-pagos-ve.mcljs.chatgpt.site/'
  const qr = await QRCode.toDataURL(url, { width: 360, margin: 4 })
  await page.evaluate(
    async ({ url, qr }) => {
      document
        .querySelector('.channels>div')
        .insertAdjacentHTML(
          'beforeend',
          `<p class="evidence"><a href="${url}"><img src="${qr}" alt="Abrir Pulso"></a><span>Escanea para probar Pulso en tu teléfono.</span></p>`,
        )
      document.querySelector('footer span').textContent = 'Pulso · Venezuela'
      document
        .querySelector('footer .frame')
        .insertAdjacentHTML('beforeend', `<a class="site" href="${url}">${url}</a>`)
      document
        .querySelector('header')
        .insertAdjacentHTML('beforeend', '<strong>Aplicación web instalable</strong>')
      await document.querySelector('.evidence img').decode()
      await document.fonts.ready
    },
    { url, qr },
  )
  mkdirSync('output/pdf', { recursive: true })
  const cdp=await page.context().newCDPSession(page)
  const {data}=await cdp.send('Page.printToPDF',{
    printBackground: true,
    preferCSSPageSize: true,
    generateTaggedPDF: true,
  })
  await browser.close()
  writeFileSync('output/pdf/Pulso.pdf', Buffer.from(data,'base64'))
} finally {
  await browser.close()
}
