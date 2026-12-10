import { both, L } from './lib/i18n'
import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import { genitive } from './lib/format'
import { available, canRequest, eurFor, euro, progress } from './lib/pocket'
import type { Member } from './lib/types'
import { Avatar } from './ui'

/** Points turn into pocket money: e.g. 100 points = 10 €. The app keeps count; parents hand over the money. */
export function Pocket({ snap, me }: { snap: Snapshot; me: Member }) {
  const f = snap.family
  const [editing, setEditing] = useState(false)
  const [pts, setPts] = useState(String(f.payout_points))
  const [eur, setEur] = useState(String(f.payout_eur))
  const [busy, setBusy] = useState(false)
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? ''
  const rate = `${f.payout_points} ${L('tšk.', 'pts')} = ${euro(Number(f.payout_eur))}`
  const isParent = me.role === 'parent'
  const open = snap.payouts.filter((p) => p.status === 'requested')
  const kids = snap.members.filter((m) => m.role === 'child')
  const mine = snap.members.find((m) => m.id === me.id) ?? me

  async function ask() {
    setBusy(true)
    await backend.requestPayout(f.id, me.id, f.payout_points, Number(f.payout_eur))
    await backend.log(
      f.id,
      'info',
      both(
        `${me.name} prašo kišenpinigių: ${euro(Number(f.payout_eur))} (${f.payout_points} tšk.).`,
        `${me.name} asks for pocket money: ${euro(Number(f.payout_eur))} (${f.payout_points} pts).`,
      ),
    )
    setBusy(false)
  }

  return (
    <section className="pocket" aria-labelledby="pocket-title">
      <div className="pocket-head">
        <h3 className="group" id="pocket-title">
          {L('Kišenpinigiai', 'Pocket money')}
        </h3>
        <span className="muted small">{rate}</span>
      </div>

      {me.role === 'child' && <MyMoney m={mine} snap={snap} busy={busy} onAsk={ask} />}

      {isParent && open.length > 0 && (
        <div className="requests">
          {open.map((p) => (
            <div key={p.id} className="request">
              <span>
                <b>{name(p.member_id)}</b> {L('prašo', 'asks for')} <b>{euro(Number(p.eur))}</b>
                <small className="muted">
                  {' '}
                  · {p.points} {L('tšk.', 'pts')}
                </small>
              </span>
              <div className="row">
                <button
                  className="btn quiet sm"
                  onClick={async () => {
                    if (await backend.settlePayout(p, 'declined', me.id))
                      await backend.log(
                        f.id,
                        'info',
                        both(`${me.name} atmetė ${genitive(name(p.member_id))} prašymą.`, `${me.name} declined ${name(p.member_id)}'s request.`),
                      )
                  }}
                >
                  {L('Atmesti', 'Decline')}
                </button>
                <button
                  className="btn go sm"
                  onClick={async () => {
                    if (await backend.settlePayout(p, 'paid', me.id))
                      await backend.log(
                        f.id,
                        'info',
                        both(`${me.name} išmokėjo ${name(p.member_id)}: ${euro(Number(p.eur))}.`, `${me.name} paid ${name(p.member_id)}: ${euro(Number(p.eur))}.`),
                      )
                  }}
                >
                  {L('Išmokėjau', 'Paid')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {isParent && (
        <div className="wallets">
          {kids.map((k) => {
            const pr = progress(k, snap.payouts, f)
            return (
              <div key={k.id} className="wallet">
                <Avatar m={k} />
                <span className="w-body">
                  <span className="w-top">
                    <b>{k.name}</b>
                    <span>
                      {available(k, snap.payouts)} {L('tšk.', 'pts')} ≈ <b>{euro(eurFor(Math.max(0, available(k, snap.payouts)), f))}</b>
                    </span>
                  </span>
                  <span className="bar" aria-hidden="true">
                    <span style={{ width: `${pr.ratio * 100}%` }} />
                  </span>
                </span>
              </div>
            )
          })}
          {kids.length === 0 && <p className="muted small">{L('Vaikų šeimoje dar nėra.', 'No children in the family yet.')}</p>}
        </div>
      )}

      {isParent &&
        (editing ? (
          <form
            className="rate-form"
            onSubmit={async (e) => {
              e.preventDefault()
              const p = Math.round(Number(pts))
              const m = Number(eur.replace(',', '.'))
              if (!(p > 0 && m > 0)) return
              await backend.setPayoutRate(f.id, p, m)
              await backend.log(f.id, 'info', both(`${me.name} pakeitė kursą: ${p} tšk. = ${euro(m)}.`, `${me.name} changed the rate: ${p} pts = ${euro(m)}.`))
              setEditing(false)
            }}
          >
            <input aria-label={L('Taškai', 'Points')} inputMode="numeric" value={pts} onChange={(e) => setPts(e.target.value)} />
            <span>{L('tšk.', 'pts')} =</span>
            <input aria-label={L('Eurai', 'Euros')} inputMode="decimal" value={eur} onChange={(e) => setEur(e.target.value)} />
            <span>€</span>
            <button className="btn sm">{L('Išsaugoti', 'Save')}</button>
          </form>
        ) : (
          <button className="link-btn" onClick={() => setEditing(true)}>
            {L('Keisti kursą', 'Change rate')}
          </button>
        ))}
    </section>
  )
}

function MyMoney({ m, snap, busy, onAsk }: { m: Member; snap: Snapshot; busy: boolean; onAsk: () => void }) {
  const f = snap.family
  const pr = progress(m, snap.payouts, f)
  const have = available(m, snap.payouts)
  const waiting = snap.payouts.filter((p) => p.member_id === m.id && p.status === 'requested')
  return (
    <div className="my-money">
      <p className="mm-big">
        <b>{Math.max(0, have)}</b> {L('tšk.', 'pts')} <span>≈ {euro(eurFor(Math.max(0, have), f))}</span>
      </p>
      <span className="bar" aria-hidden="true">
        <span style={{ width: `${pr.ratio * 100}%` }} />
      </span>
      {canRequest(m, snap.payouts, f) ? (
        <button className="btn go wide" disabled={busy} onClick={onAsk}>
          {L('Prašyti', 'Ask for')} {euro(Number(f.payout_eur))}
        </button>
      ) : (
        <p className="muted small" style={{ margin: '8px 0 0' }}>
          {L(`Iki ${euro(Number(f.payout_eur))} trūksta ${pr.missing} tšk.`, `${pr.missing} pts to go until ${euro(Number(f.payout_eur))}.`)}
        </p>
      )}
      {waiting.length > 0 && (
        <p className="waiting">
          {L('Laukia, kol tėvai išmokės', 'Waiting for parents to pay')} {euro(waiting.reduce((s, p) => s + Number(p.eur), 0))}.
        </p>
      )}
    </div>
  )
}
