import { useEffect, useState } from 'react'
import { Download, Share, X } from 'lucide-react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'pulso-install-dismissed'

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function isIosSafari() {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
}

export function InstallBanner() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [iosTip, setIosTip] = useState(false)
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    if (isStandalone()) return
    if (isIosSafari()) setIosTip(true)

    const onPrompt = (event: Event) => {
      event.preventDefault()
      setPromptEvent(event as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setPromptEvent(null)
      setIosTip(false)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (dismissed || (!promptEvent && !iosTip)) return null

  function dismiss() {
    setDismissed(true)
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  async function install() {
    if (!promptEvent) return
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    if (choice.outcome === 'accepted') setPromptEvent(null)
  }

  return (
    <div className="installBanner" role="region" aria-label="Instalar aplicación">
      <div className="installCopy">
        <strong>Instala Pulso en tu teléfono</strong>
        <span>
          {promptEvent
            ? 'Ábrela desde tu pantalla de inicio incluso en modo avión.'
            : 'En Safari toca Compartir y luego «Agregar a inicio» para usarla sin señal.'}
        </span>
      </div>
      <div className="installActions">
        {promptEvent ? (
          <button className="installBtn" onClick={() => void install()}>
            <Download />
            Instalar
          </button>
        ) : (
          <span className="installHint">
            <Share /> Compartir → Inicio
          </span>
        )}
        <button className="installClose" aria-label="Ocultar aviso de instalación" onClick={dismiss}>
          <X />
        </button>
      </div>
    </div>
  )
}
