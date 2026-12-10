import { useEffect, useState } from 'react'
import { L } from './lib/i18n'
import { enablePush, pushState, type PushState } from './lib/push'

/** Notifications from the server: who should pick up, reminders, alarms. They arrive even with the app closed. */
export function PushPanel({ familyId, memberId }: { familyId: string; memberId: string }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    pushState().then(setState).catch(() => setState('unsupported'))
  }, [])
  if (!state) return null

  if (state === 'on') {
    return (
      <div className="panel push on" role="status">
        <b>{L('Pranešimai įjungti šiame telefone', 'Notifications are on for this phone')}</b>
        <p className="muted small">
          {L(
            'Homeloop praneš, kai reikės paimti vaiką ar niekas nepaims, ir primins valandą prieš, net jei programėlė uždaryta.',
            "Homeloop will tell you when someone needs picking up or nobody is going, and remind you an hour before, even when the app is closed.",
          )}
        </p>
      </div>
    )
  }
  if (state === 'needs-home-screen') {
    return (
      <div className="panel push">
        <b>{L('iPhone pranešimai veikia iš pradžios ekrano', 'On iPhone, notifications work from the home screen')}</b>
        <p className="muted small">
          {L(
            'Safari spausk Bendrinti → „Pridėti prie pradžios ekrano“, tada atidaryk Homeloop iš ten ir įjunk pranešimus.',
            'In Safari tap Share → “Add to Home Screen”, then open Homeloop from there and turn notifications on.',
          )}
        </p>
      </div>
    )
  }
  if (state === 'denied') {
    return (
      <div className="panel push">
        <b>{L('Pranešimai užblokuoti', 'Notifications are blocked')}</b>
        <p className="muted small">
          {L('Leisk juos telefono ar naršyklės nustatymuose ir grįžk čia.', 'Allow them in your phone or browser settings, then come back here.')}
        </p>
      </div>
    )
  }
  if (state === 'unsupported') {
    return <p className="muted small push-unsupported">{L('Šiame įrenginyje ar režime pranešimai neveikia.', "Notifications don't work on this device or in this mode.")}</p>
  }
  return (
    <div className="panel push">
      <p style={{ marginTop: 0 }} className="small">
        {L(
          'Įjunk, kad Homeloop galėtų paklausti tavęs „Ar gali paimti?“ ir priminti apie paėmimą, net kai programėlė uždaryta.',
          'Turn them on so Homeloop can ask you “Can you pick up?” and remind you about pickups, even when the app is closed.',
        )}
      </p>
      <button
        className="btn wide"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            setState(await enablePush(familyId, memberId))
          } catch (e) {
            setError(
              e instanceof Error && e.message === 'no-key'
                ? L('Serveris dar ruošiasi. Pabandyk po minutės.', 'The server is still getting ready. Try again in a minute.')
                : L('Nepavyko įjungti pranešimų.', 'Could not turn on notifications.'),
            )
          } finally {
            setBusy(false)
          }
        }}
      >
        {L('Įjungti pranešimus', 'Turn on notifications')}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
