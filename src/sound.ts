import type factory from 'ggwave'

type Modem = Awaited<ReturnType<typeof factory>>

const WORKLET_CODE = `
class PulsoMic extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new Float32Array(1024)
    this.offset = 0
  }
  process(inputs) {
    const input = inputs[0]?.[0]
    if (input) {
      for (const value of input) {
        this.block[this.offset++] = value
        if (this.offset === this.block.length) {
          this.port.postMessage(this.block, [this.block.buffer])
          this.block = new Float32Array(1024)
          this.offset = 0
        }
      }
    }
    return true
  }
}
registerProcessor('pulso-mic', PulsoMic)
`

const WORKLET_DATA_URL = 'data:text/javascript;base64,' + btoa(WORKLET_CODE)

let loading: Promise<Modem> | undefined
function load() {
  return (loading ??= import('ggwave')
    .then(async ({ default: factory }) => {
      const g = await factory({ print: () => {} })
      g.disableLog()
      return g
    })
    .catch((err) => {
      loading = undefined
      throw err
    }))
}

export function createAudioContext() {
  try {
    return new AudioContext({ sampleRate: 48000 })
  } catch {
    return new AudioContext()
  }
}

function open(g: Modem, rate = 48000) {
  const p = g.getDefaultParameters()
  p.sampleFormatInp = p.sampleFormatOut = g.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32
  p.sampleRateInp = rate
  const id = g.init(p)
  if (id < 0) throw Error('No se pudo iniciar el audio.')
  return id
}

async function openMicStream() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new DOMException('Micrófono no disponible en este contexto.', 'SecurityError')
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    })
  } catch (err) {
    if (
      err instanceof DOMException &&
      (err.name === 'OverconstrainedError' || err.name === 'ConstraintNotSatisfiedError')
    ) {
      return await navigator.mediaDevices.getUserMedia({ audio: true })
    }
    throw err
  }
}

async function loadWorklet(context: AudioContext) {
  try {
    await context.audioWorklet.addModule('/pulso-mic.js')
  } catch {
    await context.audioWorklet.addModule(WORKLET_DATA_URL)
  }
}

export function describeAudioError(err: unknown): string {
  if (!window.isSecureContext) {
    return 'El navegador exige HTTPS o localhost para usar el micrófono.'
  }
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Permiso de micrófono bloqueado. Toca el ícono junto a la dirección web, permite el micrófono para Pulso y vuelve a intentar.'
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No se detectó ningún micrófono disponible en este dispositivo.'
      case 'NotReadableError':
      case 'TrackStartError':
        return 'El micrófono está ocupado por otra aplicación o no responde. Cierra otras llamadas y vuelve a intentar.'
      case 'SecurityError':
        return 'El navegador bloqueó el acceso al micrófono por política de seguridad.'
      default:
        return `No se pudo iniciar el audio (${err.name}). Revisa el micrófono y vuelve a intentar.`
    }
  }
  if (err instanceof TypeError) {
    return 'No se pudo inicializar el motor de audio en este navegador. Recarga la página e intenta de nuevo.'
  }
  return err instanceof Error && err.message
    ? err.message
    : 'No se pudo completar la operación de audio.'
}

export async function encodeAudio(data: Uint8Array) {
  if (!data.length || data.length > 140) throw Error('Longitud de sonido inválida.')
  const g = await load(),
    id = open(g)
  try {
    const wav = g.encode(id, data, g.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FASTEST, 35)
    if (!wav.length) throw Error('No se pudo generar la señal.')
    return new Float32Array(wav.slice().buffer)
  } finally {
    g.free(id)
  }
}

async function waveform(data: Uint8Array | Uint8Array[]) {
  if (!Array.isArray(data)) return encodeAudio(data)
  const frames = await Promise.all(data.map(encodeAudio))
  const gap = 24000
  const pcm = new Float32Array(frames.reduce((n, f) => n + f.length, gap * (frames.length - 1)))
  let offset = 0
  for (const frame of frames) {
    pcm.set(frame, offset)
    offset += frame.length + gap
  }
  return pcm
}

export async function playAudio(
  context: AudioContext,
  data: Uint8Array | Uint8Array[],
  signal: AbortSignal,
) {
  const pcm = await waveform(data)
  if (signal.aborted) return
  const buffer = context.createBuffer(1, pcm.length, 48000)
  buffer.copyToChannel(pcm, 0)
  const player = context.createBufferSource()
  player.buffer = buffer
  player.connect(context.destination)
  await new Promise<void>((resolve) => {
    player.onended = () => resolve()
    signal.addEventListener(
      'abort',
      () => {
        try {
          player.stop()
        } catch {
          // Ignore stop errors if playback already ended.
        }
        resolve()
      },
      { once: true },
    )
    player.start(context.currentTime + 0.12)
  })
}

export async function microphone(
  context: AudioContext,
  signal: AbortSignal,
  onReady: () => void,
  collect?: (frame: Uint8Array) => Uint8Array | undefined,
) {
  const stream = await openMicStream()
  const stop = () => stream.getTracks().forEach((track) => track.stop())
  if (signal.aborted) {
    stop()
    throw Error('Cancelado')
  }
  signal.addEventListener('abort', stop, { once: true })
  let node: AudioWorkletNode | undefined
  try {
    const [g] = await Promise.all([load(), loadWorklet(context)])
    signal.throwIfAborted()
    const input = context.createMediaStreamSource(stream)
    node = new AudioWorkletNode(context, 'pulso-mic')
    const id = open(g, context.sampleRate)
    try {
      const mic = node
      return await new Promise<Uint8Array>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(Error('Cancelado')), { once: true })
        stream.getAudioTracks()[0].onended = () => reject(Error('El micrófono se desconectó.'))
        mic.onprocessorerror = () => reject(Error('Se interrumpió la escucha.'))
        mic.port.onmessage = ({ data }: { data: Float32Array }) => {
          try {
            const decoded = g.decode(id, new Int8Array(data.buffer))
            if (decoded.length > 0) {
              const frame = new Uint8Array(decoded.slice().buffer)
              const result = collect ? collect(frame) : frame
              if (result) resolve(result)
            }
          } catch (err) {
            reject(err instanceof Error ? err : Error('No se pudo leer la señal.'))
          }
        }
        input.connect(mic)
        mic.connect(context.destination)
        onReady()
      })
    } finally {
      node.port.onmessage = null
      input.disconnect()
      g.free(id)
    }
  } finally {
    node?.disconnect()
    stop()
  }
}
