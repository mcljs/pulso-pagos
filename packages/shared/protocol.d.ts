export type Charge = ['C1', string, string, string, number, number]
export type Cert = ['B1', string, string, number, number, number, string]
export type Payment = ['P1', Charge, Cert, number, string]
export const DAY: number, SETTLEMENT_GRACE: number, TTL: number
export function uid(): string
export function keypair(extractable?: boolean): Promise<CryptoKeyPair>
export function publicId(key: CryptoKey): Promise<string>
export function parse(s: string): unknown
export function request(merchant: string, name: string, cents: number, now?: number): Charge
export function validateRequest(q: unknown, now?: number): Charge
export function validateCert(cert: Cert, issuer: string, when: number): Promise<void>
export function pay(key: CryptoKey, cert: Cert, q: Charge, now?: number): Promise<Payment>
export function verify(
  p: unknown,
  issuer: string,
  expected?: Charge | null,
  now?: number,
): Promise<Payment>
export function issue(key: CryptoKey, wallet: string, limit: number, now?: number): Promise<Cert>
export function sign(key: CryptoKey, data: unknown): Promise<string>
export function check(id: string, data: unknown, signature: string): Promise<boolean>
export function importPublic(id: string): Promise<CryptoKey>
