// @ts-nocheck: this test uses Node-only reference libraries; the app tsconfig is browser-only.
import { describe, expect, it } from 'vitest'
import { createECDH, randomBytes } from 'node:crypto'
// Reference implementations: the decryption the browser does, and a standard JWT library.
import ece from 'http_ece'
import { importJWK, jwtVerify } from 'jose'
import { b64u, encryptPayload, fromB64u, generateVapidKeys, vapidAuthorization } from './webpush'

describe('web push', () => {
  it('encrypts so that the browser can read it (RFC 8291)', async () => {
    // A browser subscription: its own key pair and auth secret.
    const browser = createECDH('prime256v1')
    browser.generateKeys()
    const authSecret = randomBytes(16)
    const p256dh = b64u(new Uint8Array(browser.getPublicKey()))

    const msg = JSON.stringify({ title: 'Homeloop', body: 'Ar gali paimti Gabiją 16:30?' })
    const sealed = await encryptPayload(msg, p256dh, b64u(new Uint8Array(authSecret)))
    const opened = ece.decrypt(Buffer.from(sealed), { version: 'aes128gcm', privateKey: browser, authSecret })
    expect(opened.toString('utf8')).toBe(msg)
  })

  it('signs a VAPID token the push service accepts (RFC 8292)', async () => {
    const keys = await generateVapidKeys()
    expect(fromB64u(keys.publicKey)).toHaveLength(65)
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 'mailto:test@example.com', Date.now())
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!
    expect(k).toBe(keys.publicKey)
    const { d: _private, ...publicJwk } = keys.privateJwk
    const { payload } = await jwtVerify(token, await importJWK(publicJwk, 'ES256'))
    expect(payload.aud).toBe('https://fcm.googleapis.com')
    expect(payload.sub).toBe('mailto:test@example.com')
  })
})
