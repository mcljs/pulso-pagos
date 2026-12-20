import { build } from 'vite'
import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const path = 'public/presentacion/'
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: path,
    emptyOutDir: false,
    lib: {
      entry: 'scripts/pitch.js',
      formats: ['iife'],
      name: 'PulsoDemo',
      fileName: () => 'landing.js',
    },
  },
})
for (const [from, to] of [
  ['public/icon.svg', 'icon.svg'],
  ['output/pdf/Pulso.pdf', 'Pulso.pdf'],
  ...['manrope', 'dm-sans'].flatMap((font) => [
    [
      'node_modules/@fontsource-variable/' + font + '/files/' + font + '-latin-wght-normal.woff2',
      font.split('-')[0] + '.woff2',
    ],
    ['node_modules/@fontsource-variable/' + font + '/LICENSE', font + '-LICENSE.txt'],
  ]),
])
  copyFileSync(from, path + to)
if (process.argv.includes('--refresh-video')) copyFileSync('Pulso-demo.mp4', path + 'demo.mp4')
const appUrl = 'https://pulso-pagos.vercel.app/'
const withExternalApp = (markup) =>
  markup.replaceAll('href="/" data-app', `href="${appUrl}" target="_blank" rel="noopener" data-app`)
const source = readFileSync(path + 'index.html', 'utf8')
const asset = (file, mime) => 'data:' + mime + ';base64,' + readFileSync(path + file).toString('base64')
const css = readFileSync(path + 'landing.css', 'utf8').replace(/(dm|manrope)\.woff2/g, (file) =>
  asset(file, 'font/woff2'),
)
const html = withExternalApp(source)
  .replace('href="Pulso.pdf"', 'href="' + asset('Pulso.pdf', 'application/pdf') + '"')
  .replace('href="icon.svg"', 'href="' + asset('icon.svg', 'image/svg+xml') + '"')
  .replace('<link rel="stylesheet" href="landing.css">', () => '<style>' + css + '</style>')
  .replace('<script defer src="landing.js"></script>', '')
  .replace('</body>', () => '<script>' + readFileSync(path + 'landing.js', 'utf8') + '</script></body>')
  .replace('src="cobro.mp3"', 'src="' + asset('cobro.mp3', 'audio/mpeg') + '"')
  .replace('src="demo.mp4"', 'src="' + asset('demo.mp4', 'video/mp4') + '"')
const licenses = ['manrope', 'dm-sans']
  .map((f) => readFileSync(path + f + '-LICENSE.txt', 'utf8'))
  .join('\n')
writeFileSync('Pulso-presentacion.html', html + '\n<!-- ' + licenses + ' -->')
if (process.argv.includes('--sites')) {
  const dest = 'presentacion/dist/'
  mkdirSync(dest, { recursive: true })
  for (const f of [
    'landing.js',
    'landing.css',
    'dm.woff2',
    'manrope.woff2',
    'manrope-LICENSE.txt',
    'dm-sans-LICENSE.txt',
    'icon.svg',
    'demo.mp4',
    'cobro.mp3',
    'Pulso.pdf',
  ])
    copyFileSync(path + f, dest + f)
  writeFileSync(dest + 'index.html', withExternalApp(source))
}
