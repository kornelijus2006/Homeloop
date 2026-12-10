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
    return 'Prisijungimo langas buvo atidarytas per seniai. Spausk „Prisijungti su Google“ dar kartą.'
  if (code === 'access_denied') return 'Prisijungimas su Google atšauktas.'
  return 'Nepavyko prisijungti su Google' + (description ? ': ' + description : '.')
}
