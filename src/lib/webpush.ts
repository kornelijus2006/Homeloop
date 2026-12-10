/**
 * Web Push with nothing but WebCrypto, so the same code runs in the server function (Deno) and in tests (Node).
 * Encryption: RFC 8291 (aes128gcm). Sender identification: RFC 8292 (VAPID, ES256 JWT).
 */
const enc = new TextEncoder()
/** Bytes backed by a plain ArrayBuffer, which is what WebCrypto accepts. */
type Bytes = Uint8Array<ArrayBuffer>
const text = (s: string): Bytes => enc.encode(s) as Bytes

export function b64u(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromB64u(s: string): Bytes {
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : ''
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad)
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) {
    out.set(p, i)
    i += p.length
  }
  return out
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

export interface VapidKeys {
  /** Uncompressed P-256 public key, base64url: what browsers need to subscribe. */
  publicKey: string
  /** The private key as a JWK; it never leaves the server. */
  privateJwk: JsonWebKey
}

export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  return { publicKey: b64u(raw), privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey) }
}

/** Encrypts a message for one browser subscription (its p256dh key and auth secret). */
export async function encryptPayload(payload: string, p256dh: string, auth: string): Promise<Bytes> {
  const uaPublic = fromB64u(p256dh)
  const authSecret = fromB64u(auth)
  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256))

  const ikm = await hkdf(authSecret, shared, concat(text('WebPush: info\0'), uaPublic, asPublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, text('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, text('Content-Encoding: nonce\0'), 12)

  // One record: the message, then the 0x02 delimiter that marks the last record.
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(text(payload), new Uint8Array([2]))))

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = asPublic.length
  header.set(asPublic, 21)
  return concat(header, body)
}

/** The Authorization header that tells the push service this server is allowed to send. */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, contact: string, now = Date.now()): Promise<string> {
  const head = b64u(text(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64u(
    text(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })),
  )
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(`${head}.${claims}`)))
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${keys.publicKey}`
}

export interface PushTarget {
  endpoint: string
  p256dh: string
  auth: string
}

/** Sends one notification. Returns the push service's status: 201 is sent, 404/410 means the subscription is gone. */
export async function sendPush(target: PushTarget, message: object, keys: VapidKeys, contact: string): Promise<number> {
  const body = await encryptPayload(JSON.stringify(message), target.p256dh, target.auth)
  const res = await fetch(target.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(target.endpoint, keys, contact),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '3600',
      Urgency: 'high',
    },
    body,
  })
  return res.status
}
