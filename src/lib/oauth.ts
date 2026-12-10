import { L } from './i18n'
// Read once, as the app starts: Supabase tidies the address bar, so the error would be gone later.
const raw = new URLSearchParams(
  typeof location === 'undefined' ? '' : location.search + '&' + location.hash.replace(/^#/, ''),
)
const code = raw.get('error_code') ?? raw.get('error')
const description = raw.get('error_description')

/** Why the last Google sign-in failed, in plain words, or null. Shown once. */
let taken = false
export function takeGoogleError(): string | null {
  if (taken || !code || code === 'identity_already_exists') return null
  taken = true
  if (raw.has('error')) history.replaceState(null, '', location.pathname)
  return googleErrorText(code, description)
}

export function googleErrorText(code: string, description: string | null): string {
  if (code === 'bad_oauth_state' || /expired/i.test(description ?? ''))
    return L('Prisijungimo langas buvo atidarytas per seniai. Spausk „Prisijungti su Google“ dar kartą.', 'The sign-in window was open too long. Tap “Sign in with Google” again.')
  if (code === 'access_denied') return L('Prisijungimas su Google atšauktas.', 'Google sign-in was cancelled.')
  return L('Nepavyko prisijungti su Google', 'Could not sign in with Google') + (description ? ': ' + description : '.')
}
