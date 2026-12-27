import { read } from './read-qr'
import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Copy, Check, ImagePlus, CameraOff, ScanLine } from 'lucide-react'

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'))
    reader.readAsDataURL(file)
  })
}

async function decodeImageFile(file: File): Promise<string> {
  const src = await readFileAsDataUrl(file)
  const img = new Image()
  img.src = src
  await img.decode()
  const result =
    (await read(img, img.width, img.height)) ?? (await read(img, img.width, img.height, 0.78))
  if (!result) throw new Error('No encontramos un QR legible en esta imagen.')
  return result
}

export function Code({ data }: { data: unknown }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [copied, setCopied] = useState('')
  const text = JSON.stringify(data)
  useEffect(() => {
    // Low error-correction density produces larger modules for modest phone cameras.
    const size = QRCode.create(text, { errorCorrectionLevel: 'L' }).modules.size + 8
    void QRCode.toCanvas(ref.current, text, {
      scale: Math.max(4, Math.round(820 / size)),
      margin: 4,
      errorCorrectionLevel: 'L',
      color: { dark: '#0c2017' },
    })
  }, [text])
  return (
    <div className="code">
      <canvas ref={ref} aria-label="Código QR" role="img" />
      <button
        type="button"
        className="btn outline manualCopy"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text)
            setCopied('Código copiado')
          } catch {
            setCopied('No se pudo copiar')
          }
        }}
      >
        {copied === 'Código copiado' ? <Check /> : <Copy />}
        {copied || 'Copiar código manual equivalente'}
      </button>
    </div>
  )
}

function startCameraLoop(
  video: { current: HTMLVideoElement | null },
  callbacks: {
    isBusy: () => boolean
    onResult: (value: string, isCancelled: () => boolean) => Promise<void>
    onError: (msg: string) => void
    onDenied: () => void
  },
) {
  let cancelled = false
  let stream: MediaStream | undefined
  let timer: number | undefined
  const stop = () => stream?.getTracks().forEach((track) => track.stop())
  const isCancelled = () => cancelled

  async function frame() {
    const element = video.current
    if (cancelled || !element) return
    try {
      if (element.readyState >= 2 && !callbacks.isBusy()) {
        const result = await read(element, element.videoWidth, element.videoHeight)
        if (!cancelled && result) await callbacks.onResult(result, isCancelled)
      }
    } catch {
      if (!cancelled) callbacks.onError('No se pudo leer la cámara. Prueba con una imagen.')
    }
    if (!cancelled) timer = window.setTimeout(frame, 220)
  }

  async function start() {
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      })
      if (cancelled || !video.current) {
        media.getTracks().forEach((track) => track.stop())
        return
      }
      stream = media
      video.current.srcObject = stream
      await video.current.play()
      if (!cancelled) void frame()
    } catch {
      stop()
      if (!cancelled) callbacks.onDenied()
    }
  }

  void start()
  return () => {
    cancelled = true
    clearTimeout(timer)
    stop()
  }
}

export function Scanner({
  onRead,
  autoStart = true,
}: {
  onRead: (value: string) => Promise<void>
  autoStart?: boolean
}) {
  const [enabled, setEnabled] = useState(autoStart)
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')
  const [denied, setDenied] = useState(false)
  const busy = useRef(false)
  const latest = useRef(onRead)

  useEffect(() => {
    latest.current = onRead
  }, [onRead])

  async function submit(text: string, isCancelled?: () => boolean) {
    if (busy.current) return
    busy.current = true
    try {
      await latest.current(text)
    } catch (err) {
      if (!isCancelled?.()) setError((err as Error).message)
    } finally {
      busy.current = false
    }
  }

  useEffect(() => {
    if (!enabled) return
    return startCameraLoop(video, {
      isBusy: () => busy.current,
      onResult: submit,
      onError: setError,
      onDenied: () => setDenied(true),
    })
  }, [enabled])

  return (
    <>
      {!enabled ? (
        <button type="button" className="btn outline" onClick={() => setEnabled(true)}>
          <ScanLine />
          Abrir cámara para QR
        </button>
      ) : (
        <div className="viewfinder">
          {denied ? (
            <div>
              <CameraOff />
              <p>Cámara no disponible. Dale permiso en el navegador o carga una imagen.</p>
            </div>
          ) : (
            <>
              <video ref={video} muted playsInline autoPlay />
              <ScanLine />
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <label className="btn outline upload">
        <ImagePlus /> Leer QR de una imagen
        <input
          type="file"
          accept="image/*"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            e.target.value = ''
            try {
              const result = await decodeImageFile(file)
              await submit(result)
            } catch {
              setError('No encontramos un QR legible en esta imagen.')
            }
          }}
        />
      </label>
      <details>
        <summary>Usar código manual equivalente (si la cámara no enfoca)</summary>
        <textarea
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          aria-label="Código del QR"
          placeholder="Pega aquí el código copiado del otro dispositivo"
        />
        <button className="btn" disabled={!manual.trim()} onClick={() => submit(manual)}>
          Leer código
        </button>
      </details>
    </>
  )
}
