import { useEffect, useState } from 'react'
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
      <WelcomeArt />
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

function WelcomeArt() {
  return (
    <svg className="welcome-art" viewBox="0 0 320 90" role="img" aria-label={L('Visa šeima viename rate', 'The whole family in one loop')}>
      <line x1="40" y1="45" x2="280" y2="45" stroke="#dde2ea" strokeWidth="4" strokeDasharray="2 10" strokeLinecap="round" />
      <circle cx="40" cy="45" r="26" fill="#ffb020" />
      <text x="40" y="52" textAnchor="middle" fontWeight="800" fontSize="20" fill="#14213d">
        ?
      </text>
      <circle cx="140" cy="45" r="20" fill="#2f5fd0" />
      <circle cx="210" cy="45" r="20" fill="#7a4fb8" />
      <circle cx="280" cy="45" r="20" fill="#138a7e" />
      <path d="m271 45 6 6 11-12" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
