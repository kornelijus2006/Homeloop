import { useEffect, useState } from 'react'
import { ArtHome } from './art'
import { backend } from './lib/config'
import { L } from './lib/i18n'
import { takeGoogleError } from './lib/oauth'
import { EmailSignIn } from './EmailSignIn'
import { LangPick } from './ui'
import { GoogleMark } from './Welcome'

/**
 * The first screen for anyone not signed in. Signing in keeps whatever this phone already has:
 * Google or the email is attached to this phone's account, or, if that account exists, you switch to it.
 */
export function SignIn() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(() => takeGoogleError())
  useEffect(() => window.scrollTo(0, 0), [])

  return (
    <div className="welcome">
      <LangPick />
      <h1>
        Home<span>loop</span>
      </h1>
      <p className="lead">
        {L(
          'Visa šeima vienoje programėlėje: kalendorius, pirkiniai, darbai ir kas paims vaikus.',
          'The whole family in one app: calendar, shopping, chores and who picks up the kids.',
        )}
      </p>
      <div className="art-card">
        <ArtHome className="welcome-art" />
      </div>
      <h2 className="screen step-title">{L('Prisijunk arba susikurk paskyrą', 'Sign in or create an account')}</h2>
      <button
        className="btn google wide"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await backend.signInWithGoogle()
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e))
            setBusy(false)
          }
        }}
      >
        <GoogleMark /> {L('Tęsti su Google', 'Continue with Google')}
      </button>
      <div className="or" aria-hidden="true">
        <span>{L('arba', 'or')}</span>
      </div>
      <EmailSignIn open keepThisPhone />
      <p className="muted small">
        {L(
          'Naujiems nariams paskyra susikuria automatiškai. Ta pačia paskyra kitame telefone iškart pateksi į savo šeimą.',
          'New here? Your account is created automatically. Sign in with the same account on another phone and your family is there.',
        )}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
