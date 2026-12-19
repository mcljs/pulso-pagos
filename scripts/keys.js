import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { keypair, publicId } from '../packages/shared/protocol.js'
mkdirSync('.data', { recursive: true })
const file = '.data/deploy-key.json'
if (!existsSync(file)) {
  const keys = await keypair(true)
  writeFileSync(
    file,
    JSON.stringify({
      public: await publicId(keys.publicKey),
      private: await crypto.subtle.exportKey('jwk', keys.privateKey),
    }),
    { mode: 0o600, flag: 'wx' },
  )
}
