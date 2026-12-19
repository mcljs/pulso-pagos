const number = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const bs = (n: number) => 'Bs ' + number.format(n / 100).replace(/\s/g, '.')
export const date = (n: number) =>
  new Date(n).toLocaleString('es-VE', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
export const time = (n: number) =>
  new Date(n).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit', hour12: true })
export function money(raw: string) {
  if (!/^\d{1,4}([.,]\d{1,2})?$/.test(raw)) return 0
  const [units, decimal = ''] = raw.split(/[.,]/)
  return Number(units) * 100 + Number(decimal.padEnd(2, '0'))
}
export const labels = {
  pending: 'Por liquidar',
  settled: 'Liquidado',
  covered: 'Cubierto por el fondo',
  review: 'En revisión',
  rejected: 'Rechazado',
}
