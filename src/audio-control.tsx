import { useEffect, useRef, useState } from 'react'
import { AudioLines, Mic, Square } from 'lucide-react'
import { playAudio, microphone } from './sound'
type Props = { label: string; onActive?: (active: boolean) => void } & (
  | { diagnostic: true }
  | { data: Uint8Array | Uint8Array[] }
  | {
      onRead: (data: Uint8Array) => Promise<void>
      collector?: () => (frame: Uint8Array) => Uint8Array | undefined
    }
)
export function AudioControl(props: Props) {
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  const send = 'data' in props
  useEffect(() => {
    const cancel = () => active.current?.abort()
    const hide = () => {
      if (document.hidden) cancel()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      cancel()
    }
  }, [])
  async function toggle() {
    if (active.current) {
      active.current.abort()
      return
    }
    const controller = new AbortController()
    const signal = controller.signal
    active.current = controller
    props.onActive?.(true)
    setBusy(true)
    setError('')
    setStatus('Preparando audio…')
    let context: AudioContext | undefined
    const timer = setTimeout(() => {
      controller.abort()
      setError('Tiempo agotado. Acerca los equipos y vuelve a intentar.')
    }, 30000)
    try {
      context = new AudioContext({ sampleRate: 48000 })
      const close = () => {
        void context?.close().catch(() => {})
      }
      signal.addEventListener('abort', close, { once: true })
      await context.resume()
      if (signal.aborted) return
      if ('data' in props) {
        setStatus('Emitiendo tonos…')
        await playAudio(context, props.data, signal)
        if (!signal.aborted) setStatus('Sonido emitido. Revisa el otro equipo.')
      } else {
        const audio = context
        const sample = Uint8Array.of(0x56, ...crypto.getRandomValues(new Uint8Array(15)))
        const data = await microphone(
          audio,
          signal,
          () => {
            if ('diagnostic' in props) {
              setStatus('Escuchando la prueba del altavoz…')
              void playAudio(audio, sample, signal).catch(() => {
                if (!signal.aborted) {
                  controller.abort()
                  setError('No se pudo emitir la prueba.')
                }
              })
            } else setStatus('Escuchando… Emite ahora desde el otro equipo.')
          },
          'collector' in props ? props.collector?.() : undefined,
        )
        if (signal.aborted) return
        if ('diagnostic' in props) {
          if (data.length !== sample.length || data.some((b, i) => b !== sample[i]))
            throw Error('Se recibió otro sonido. Vuelve a intentar.')
          setStatus('Prueba correcta. El micrófono recuperó los datos del altavoz.')
        } else {
          setStatus('')
          await props.onRead(data)
        }
      }
    } catch (err) {
      if (!signal.aborted) {
        setStatus('')
        setError(
          err instanceof DOMException || err instanceof TypeError
            ? 'Revisa los permisos de audio y abre Pulso por HTTPS o en localhost.'
            : (err as Error).message,
        )
      }
    } finally {
      clearTimeout(timer)
      if (signal.aborted) setStatus('')
      if (context && context.state !== 'closed') void context.close().catch(() => {})
      active.current = null
      props.onActive?.(false)
      setBusy(false)
    }
  }
  return (
    <div className="audioControl">
      <button type="button" className={'btn ' + (busy ? 'outline' : 'primary')} onClick={toggle}>
        {busy ? <Square /> : send ? <AudioLines /> : <Mic />}
        {busy ? 'Detener' : props.label}
      </button>
      {status && (
        <p className="hint" role="status">
          {status}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
