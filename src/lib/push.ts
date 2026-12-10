import { backend } from './config'
import { lang } from './i18n'
import { fromB64u } from './webpush'

/** Turns on notifications from the Homeloop server (who to pick up, reminders) on this phone. */

export type PushState = 'unsupported' | 'needs-home-screen' | 'denied' | 'off' | 'on'

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

async function registration(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register('./sw.js', { scope: './' })
}

export async function pushState(): Promise<PushState> {
  if (backend.kind !== 'supabase') return 'unsupported'
  if (!supported()) return isIos() && !standalone() ? 'needs-home-screen' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration('./')
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

async function save(sub: PushSubscription, familyId: string, memberId: string) {
  const json = sub.toJSON()
  await backend.savePush({
    endpoint: sub.endpoint,
    p256dh: json.keys?.p256dh ?? '',
    auth: json.keys?.auth ?? '',
    family_id: familyId,
    member_id: memberId,
    lang: lang(),
  })
}

/** Must run from a tap: browsers only ask for notification permission then. */
export async function enablePush(familyId: string, memberId: string): Promise<PushState> {
  const state = await pushState()
  if (state === 'unsupported' || state === 'needs-home-screen' || state === 'denied') return state
  if ((await Notification.requestPermission()) !== 'granted') return 'denied'
  const key = await backend.vapidPublicKey()
  if (!key) throw new Error('no-key')
  const reg = await registration()
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(key) }))
  await save(sub, familyId, memberId)
  return 'on'
}

/** On every start: keep the server's record of this phone current (who uses it, which language). */
export async function refreshPush(familyId: string, memberId: string) {
  if (backend.kind !== 'supabase' || !supported() || Notification.permission !== 'granted') return
  const reg = await navigator.serviceWorker.getRegistration('./')
  const sub = await reg?.pushManager.getSubscription()
  if (sub) await save(sub, familyId, memberId)
}
