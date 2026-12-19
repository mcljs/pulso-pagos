import { useState } from 'react'
import { AudioControl } from './audio-control'
import { Scanner } from './qr'
import { recoverApproval, recoverNote } from './sound-vale'
import type { Book } from './credit'

export function ValeScanner({
  book,
  kind,
  onRead,
}: {
  book: Book
  kind: 'cobro1' | 'acepto1' | 'saldo1'
  onRead: (text: string) => Promise<void>
}) {
  const [listening, setListening] = useState(false)
  const label =
    kind === 'acepto1'
      ? 'Escuchar autorización'
      : kind === 'cobro1'
        ? 'Escuchar cobro'
        : 'Escuchar recibo'
  return (
    <>
      {(kind !== 'saldo1' || book.pending) && (
        <AudioControl
          label={label}
          onActive={setListening}
          onRead={(data) =>
            onRead(kind === 'acepto1' ? recoverApproval(data) : recoverNote(book, data, kind))
          }
        />
      )}
      {!listening && <Scanner autoStart={kind === 'saldo1' && !book.pending} onRead={onRead} />}
    </>
  )
}
