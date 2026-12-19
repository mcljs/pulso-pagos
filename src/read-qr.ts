export async function read(source: CanvasImageSource, width: number, height: number, factor = 1) {
  const { default: decode } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const scale = factor * Math.min(1, 1120 / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return decode(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' })?.data
}
