import { useState } from 'react'
import { backend } from './lib/config'
import { L } from './lib/i18n'

/** Sign in without Google: type an email, open the link it sends. */
export function EmailSignIn({ keepThisPhone = false, open: startOpen = false }: { keepThisPhone?: boolean; open?: boolean }) {
  const [open, setOpen] = useState(startOpen)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!open) {
    return (
      <button type="button" className="btn quiet wide" onClick={() => setOpen(true)}>
        {L('Prisijungti el. paštu', 'Sign in with email')}
      </button>
    )
  }

  if (sentTo) {
    return (
      <div className="email-sent" role="status">
        <p style={{ margin: 0 }}>
          {L('Išsiuntėme nuorodą į', 'We sent a link to')} <b>{sentTo}</b>.
        </p>
        <p className="muted small" style={{ margin: '6px 0 0' }}>
          {L(
            'Atidaryk laišką šiame telefone ir spausk nuorodą. Nerandi? Pažiūrėk į „Spam“ aplanką.',
            "Open the email on this phone and tap the link. Can't find it? Check your spam folder.",
          )}
        </p>
        <button type="button" className="link-btn" onClick={() => setSentTo(null)}>
          {L('Siųsti dar kartą arba kitu adresu', 'Send again or to another address')}
        </button>
      </div>
    )
  }

  return (
    <form
      className="email-form"
      onSubmit={async (e) => {
        e.preventDefault()
        const v = email.trim()
        if (!v) return
        setBusy(true)
        setError(null)
        try {
          await backend.sendEmailLink(v, { keepThisPhone })
          setSentTo(v)
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }}
    >
      <label className="field">
        {L('El. paštas', 'Email')}
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={L('vardas@pastas.lt', 'name@example.com')}
          required
          // Only when opened by a tap: on the first screen it would pop up the keyboard and hide the logo.
          autoFocus={!startOpen}
        />
      </label>
      <button className="btn wide" disabled={busy || !email.includes('@')}>
        {busy ? L('Siunčiama…', 'Sending…') : L('Siųsti prisijungimo nuorodą', 'Send sign-in link')}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
