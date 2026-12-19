import { read } from './read-qr'
import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Copy, Check, ImagePlus, CameraOff, ScanLine } from 'lucide-react'

export function Code({ data }: { data: unknown }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [copied, setCopied] = useState('')
  const text = JSON.stringify(data)
  useEffect(() => {
    // Whole pixels per module keep dense receipts readable after scaling.
    const size = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules.size + 8
    void QRCode.toCanvas(ref.current, text, {
      scale: Math.max(4, Math.round(820 / size)),
      margin: 4,
      errorCorrectionLevel: 'M',
      color: { dark: '#0c2017' },
    })
  }, [text])
  return (
    <div className="code">
      <canvas ref={ref} aria-label="Código QR" role="img" />
      <button
        className="textBtn"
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
        {copied || 'Copiar código'}
      </button>
    </div>
  )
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
  async function submit(text: string, signal?: AbortSignal) {
    if (busy.current) return
    busy.current = true
    try {
      await latest.current(text)
    } catch (err) {
      if (!signal?.aborted) setError((err as Error).message)
    } finally {
      busy.current = false
    }
  }
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const { signal } = controller
    let stream: MediaStream | undefined, timer: number
    const stop = () => stream?.getTracks().forEach((track) => track.stop())
    async function frame() {
      const element = video.current
      if (signal.aborted || !element) return
      try {
        if (element.readyState >= 2 && !busy.current) {
          const result = await read(element, element.videoWidth, element.videoHeight)
          if (result && !signal.aborted) await submit(result, signal)
        }
      } catch {
        if (!signal.aborted) setError('No se pudo leer la cámara. Prueba con una imagen.')
      }
      if (!signal.aborted) timer = window.setTimeout(frame, 220)
    }
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
          audio: false,
        })
        if (signal.aborted || !video.current) {
          stop()
          return
        }
        video.current.srcObject = stream
        await video.current.play()
        if (!signal.aborted) void frame()
      } catch {
        stop()
        if (!signal.aborted) setDenied(true)
      }
    }
    void start()
    return () => {
      controller.abort()
      clearTimeout(timer)
      stop()
    }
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
            const url = URL.createObjectURL(file)
            try {
              const img = new Image()
              img.src = url
              await img.decode()
              const result =
                (await read(img, img.width, img.height)) ??
                (await read(img, img.width, img.height, 0.78))
              if (!result) throw Error()
              await submit(result)
            } catch {
              setError('No encontramos un QR legible en esta imagen.')
            } finally {
              URL.revokeObjectURL(url)
            }
          }}
        />
      </label>
      <details>
        <summary>Pegar código manualmente</summary>
        <textarea
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          aria-label="Código del QR"
          placeholder="Pega aquí el código copiado"
        />
        <button className="btn" disabled={!manual.trim()} onClick={() => submit(manual)}>
          Leer código
        </button>
      </details>
    </>
  )
}
