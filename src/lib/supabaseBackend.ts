import { L } from './i18n'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Backend, Snapshot } from './backend'
import type { Family, Member } from './types'

const FAMILY_KEY = 'homeloop-family'
const TABLES = ['families', 'members', 'pickups', 'items', 'activity', 'chores', 'events', 'notes', 'payouts'] as const

/**
 * Real sync between phones. Each phone signs in anonymously; row-level security
 * only lets it read and write the families it joined with a family code.
 */
export function supabaseBackend(url: string, anonKey: string): Backend {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true },
  })

  async function ensureSession() {
    const { data } = await sb.auth.getSession()
    if (data.session) return
    const { error } = await sb.auth.signInAnonymously()
    if (error) throw new Error(L('Nepavyko prisijungti: ', 'Could not sign in: ') + error.message)
  }

  function friendly(message: string): string {
    if (/rate limit|too many|seconds/i.test(message))
      return L('Per daug laiškų per trumpą laiką. Palauk ir bandyk vėl.', 'Too many emails in a short time. Wait a bit and try again.')
    if (/invalid|format/i.test(message)) return L('Patikrink el. pašto adresą.', 'Check the email address.')
    return L('Nepavyko išsiųsti laiško: ', 'Could not send the email: ') + message
  }

  function check<T>(res: { data: T | null; error: { message: string } | null }): T {
    if (res.error) throw new Error(res.error.message)
    return res.data as T
  }

  return {
    kind: 'supabase',
    async currentFamilyId() {
      await ensureSession()
      const fid = localStorage.getItem(FAMILY_KEY)
      if (fid) {
        const { data } = await sb.from('families').select('id').eq('id', fid).maybeSingle()
        if (data) return fid
      }
      // Signed in on a new phone (e.g. with Google): open the family where this account is a member.
      // A family it only joined by code, without adding itself, doesn't count: that's an unfinished join.
      const { data: u } = await sb.auth.getUser()
      const { data: rows } = u.user ? await sb.from('members').select('family_id').eq('user_id', u.user.id).limit(1) : { data: [] }
      const found = rows?.[0]?.family_id as string | undefined
      if (found) localStorage.setItem(FAMILY_KEY, found)
      return found ?? null
    },
    async account() {
      await ensureSession()
      const { data } = await sb.auth.getUser()
      const u = data.user
      return { email: u?.email ?? null, anonymous: !!u?.is_anonymous }
    },
    async signedIn() {
      await ensureSession()
      const { data } = await sb.auth.getUser()
      return !!data.user && !data.user.is_anonymous
    },
    async signInWithGoogle(opts) {
      await ensureSession()
      const redirectTo = location.origin + location.pathname
      const { data } = await sb.auth.getUser()
      if (data.user?.is_anonymous && !opts?.existing) {
        // Keep this phone's family: attach Google to the anonymous account.
        const res = await sb.auth.linkIdentity({ provider: 'google', options: { redirectTo } })
        if (!res.error) return
      }
      const res = await sb.auth.signInWithOAuth({
        provider: 'google',
        // Let people pick which Google account, instead of silently reusing the last one.
        options: { redirectTo, queryParams: opts?.quiet ? undefined : { prompt: 'select_account' } },
      })
      if (res.error) throw new Error(L('Nepavyko prisijungti su Google: ', 'Could not sign in with Google: ') + res.error.message)
    },
    async sendEmailLink(email, opts) {
      await ensureSession()
      const emailRedirectTo = location.origin + location.pathname
      const { data } = await sb.auth.getUser()
      if (opts?.keepThisPhone && data.user?.is_anonymous) {
        // Keep this phone's family: the email becomes this account's email once the link is opened.
        const res = await sb.auth.updateUser({ email }, { emailRedirectTo })
        if (!res.error) return
        // That email already has its own account: sign in to it instead, as with Google.
        if (!/already|registered|exists/i.test(res.error.message)) throw new Error(friendly(res.error.message))
      }
      const res = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo, shouldCreateUser: true } })
      if (res.error) throw new Error(friendly(res.error.message))
    },
    async signOut() {
      await sb.auth.signOut()
      localStorage.removeItem(FAMILY_KEY)
    },
    async createFamily(name) {
      await ensureSession()
      const family = check(await sb.rpc('create_family', { p_name: name })) as Family
      localStorage.setItem(FAMILY_KEY, family.id)
      return family
    },
    async joinFamily(code) {
      await ensureSession()
      const res = await sb.rpc('join_family', { p_code: code.trim().toUpperCase() })
      if (res.error) throw new Error(L('Tokio šeimos kodo nėra.', 'There is no family with this code.'))
      const family = res.data as Family
      localStorage.setItem(FAMILY_KEY, family.id)
      return family
    },
    async deviceUserId() {
      await ensureSession()
      const { data } = await sb.auth.getUser()
      if (!data.user) throw new Error(L('Nepavyko prisijungti.', 'Could not sign in.'))
      return data.user.id
    },
    async leaveFamily() {
      const fid = localStorage.getItem(FAMILY_KEY)
      // Best effort: the family is forgotten on this phone either way.
      if (fid) await sb.rpc('leave_family', { p_family: fid }).then(() => {}, () => {})
      localStorage.removeItem(FAMILY_KEY)
    },
    async load(fid): Promise<Snapshot> {
      const [family, members, pickups, items, activity, chores, events, notes, payouts] = await Promise.all([
        sb.from('families').select('*').eq('id', fid).single(),
        sb.from('members').select('*').eq('family_id', fid),
        sb.from('pickups').select('*').eq('family_id', fid),
        sb.from('items').select('*').eq('family_id', fid),
        sb.from('activity').select('*').eq('family_id', fid).order('created_at', { ascending: false }).limit(50),
        sb.from('chores').select('*').eq('family_id', fid),
        sb.from('events').select('*').eq('family_id', fid),
        sb.from('notes').select('*').eq('family_id', fid),
        sb.from('payouts').select('*').eq('family_id', fid),
      ])
      return {
        family: check(family),
        members: check(members),
        pickups: check(pickups),
        items: check(items),
        activity: check(activity).reverse(),
        chores: check(chores),
        events: check(events),
        notes: check(notes),
        payouts: check(payouts),
      }
    },
    subscribe(fid, onChange) {
      const ch = sb.channel('family-' + fid)
      for (const table of TABLES) {
        ch.on(
          'postgres_changes',
          { event: '*', schema: 'public', table, filter: table === 'families' ? `id=eq.${fid}` : `family_id=eq.${fid}` },
          () => onChange(),
        )
      }
      ch.subscribe()
      return () => void sb.removeChannel(ch)
    },
    async addMembers(fid, members) {
      return check(await sb.from('members').insert(members.map((m) => ({ ...m, family_id: fid }))).select()) as Member[]
    },
    async updateMember(id, patch) {
      check(await sb.from('members').update(patch).eq('id', id))
    },
    async addPickup(fid, p) {
      check(await sb.from('pickups').insert({ ...p, family_id: fid }))
    },
    async updatePickup(id, version, patch) {
      const rows = check(
        await sb.from('pickups').update({ ...patch, version: version + 1 }).eq('id', id).eq('version', version).select('id'),
      )
      return rows.length === 1
    },
    async deletePickup(id) {
      check(await sb.from('pickups').delete().eq('id', id))
    },
    async addItem(fid, name, addedBy) {
      check(await sb.from('items').insert({ family_id: fid, name, added_by: addedBy }))
    },
    async updateItem(id, patch) {
      check(await sb.from('items').update(patch).eq('id', id))
    },
    async deleteItems(ids) {
      if (ids.length) check(await sb.from('items').delete().in('id', ids))
    },
    async addChore(fid, c) {
      check(await sb.from('chores').insert({ ...c, family_id: fid }))
    },
    async updateChore(id, patch) {
      check(await sb.from('chores').update(patch).eq('id', id))
    },
    async settleChore(id, pendingBy, patch) {
      const rows = check(await sb.from('chores').update(patch).eq('id', id).eq('pending_by', pendingBy).select('id'))
      return rows.length === 1
    },
    async deleteChore(id) {
      check(await sb.from('chores').delete().eq('id', id))
    },
    async addPoints(memberId, points) {
      check(await sb.rpc('add_points', { p_member: memberId, p_points: points }))
    },
    async addEvent(fid, e) {
      check(await sb.from('events').insert({ ...e, family_id: fid }))
    },
    async deleteEvent(id) {
      check(await sb.from('events').delete().eq('id', id))
    },
    async addNote(fid, n) {
      check(await sb.from('notes').insert({ ...n, family_id: fid }))
    },
    async deleteNote(id) {
      check(await sb.from('notes').delete().eq('id', id))
    },
    async requestPayout(fid, memberId, points, eur) {
      check(await sb.from('payouts').insert({ family_id: fid, member_id: memberId, points, eur }))
    },
    async settlePayout(p, status, by) {
      const res = await sb.rpc('settle_payout', { p_id: p.id, p_status: status, p_by: by })
      if (res.error) throw new Error(res.error.message)
      return res.data === true
    },
    async setPayoutRate(fid, points, eur) {
      check(await sb.from('families').update({ payout_points: points, payout_eur: eur }).eq('id', fid))
    },
    async log(fid, kind, text) {
      check(await sb.from('activity').insert({ family_id: fid, kind, text }))
    },
    async vapidPublicKey() {
      const res = await sb.rpc('vapid_public_key')
      return (res.data as string | null) ?? null
    },
    async savePush(s) {
      check(
        await sb.rpc('save_push', {
          p_endpoint: s.endpoint,
          p_p256dh: s.p256dh,
          p_auth: s.auth,
          p_family: s.family_id,
          p_member: s.member_id,
          p_lang: s.lang,
        }),
      )
    },
    async setClockOffset(fid, minutes) {
      check(await sb.from('families').update({ clock_offset_min: minutes }).eq('id', fid))
    },
  }
}
