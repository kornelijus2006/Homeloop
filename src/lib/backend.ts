import type { Activity, CalEvent, Chore, Family, Item, Member, Note, Payout, Pickup } from './types'

export interface Snapshot {
  family: Family
  members: Member[]
  pickups: Pickup[]
  items: Item[]
  activity: Activity[]
  chores: Chore[]
  events: CalEvent[]
  notes: Note[]
  payouts: Payout[]
}

export type NewMember = Pick<Member, 'name' | 'role' | 'color'> &
  Partial<Pick<Member, 'lat' | 'lng' | 'loc_label' | 'loc_at' | 'accuracy' | 'user_id' | 'points'>>
export type NewPickup = Pick<Pickup, 'child_id' | 'place_name' | 'place_lat' | 'place_lng' | 'pickup_at'> &
  Partial<Pick<Pickup, 'status' | 'claimed_by' | 'claimed_at'>>

export type NewChore = Pick<Chore, 'title' | 'points' | 'repeat'> & Partial<Pick<Chore, 'assignee'>>

export type NewEvent = Pick<CalEvent, 'title' | 'starts_at' | 'duration_min' | 'member_ids' | 'created_by'>

/** Everything the app needs from storage. Two implementations: Supabase (real sync) and local (one browser). */
export interface Backend {
  kind: 'supabase' | 'local'
  /** Family this device belongs to, if any. */
  currentFamilyId(): Promise<string | null>
  createFamily(name: string): Promise<Family>
  joinFamily(code: string): Promise<Family>
  leaveFamily(): Promise<void>
  /** Id of this device's sign-in, used to link it to a family member. */
  deviceUserId(): Promise<string>
  /** Who is signed in: a Google e-mail, or an anonymous phone. */
  account(): Promise<{ email: string | null; anonymous: boolean }>
  /**
   * Go to Google and come back signed in. An anonymous phone keeps its family:
   * the Google account is linked to it. If that Google account already has Homeloop, it signs in to that one.
   */
  /** Signed in with a real account (Google or email), not just this phone's anonymous one. */
  signedIn(): Promise<boolean>
  signInWithGoogle(opts?: { existing?: boolean; quiet?: boolean }): Promise<void>
  /** Emails a sign-in link. keepThisPhone: attach the email to this phone's account instead of switching accounts. */
  sendEmailLink(email: string, opts?: { keepThisPhone?: boolean }): Promise<void>
  signOut(): Promise<void>
  load(familyId: string): Promise<Snapshot>
  /** Calls back whenever anything in the family changes, on this phone or another. */
  subscribe(familyId: string, onChange: () => void): () => void

  addMembers(familyId: string, members: NewMember[]): Promise<Member[]>
  updateMember(id: string, patch: Partial<Member>): Promise<void>

  addPickup(familyId: string, p: NewPickup): Promise<void>
  /** Writes only if nobody changed the pickup since `version`; returns false if someone else won. */
  updatePickup(id: string, version: number, patch: Partial<Pickup>): Promise<boolean>
  deletePickup(id: string): Promise<void>

  addItem(familyId: string, name: string, addedBy: string | null): Promise<void>
  updateItem(id: string, patch: Partial<Item>): Promise<void>
  deleteItems(ids: string[]): Promise<void>

  addChore(familyId: string, c: NewChore): Promise<void>
  updateChore(id: string, patch: Partial<Chore>): Promise<void>
  deleteChore(id: string): Promise<void>
  /** Approve or reject a child's "done" only if it is still the same claim; false if someone already did. */
  settleChore(id: string, pendingBy: string, patch: Partial<Chore>): Promise<boolean>
  /** Adds points to a member (atomic on the server). */
  addPoints(memberId: string, points: number): Promise<void>

  addEvent(familyId: string, e: NewEvent): Promise<void>
  deleteEvent(id: string): Promise<void>
  addNote(familyId: string, n: Pick<Note, 'text' | 'color' | 'author'>): Promise<void>
  deleteNote(id: string): Promise<void>

  requestPayout(familyId: string, memberId: string, points: number, eur: number): Promise<void>
  /** Marks a request paid (and takes the points) or declined; only if it is still open. */
  settlePayout(p: Payout, status: 'paid' | 'declined', by: string): Promise<boolean>
  setPayoutRate(familyId: string, points: number, eur: number): Promise<void>

  log(familyId: string, kind: Activity['kind'], text: string): Promise<void>
  setClockOffset(familyId: string, minutes: number): Promise<void>
  /** The server's public key that phones subscribe to notifications with (null until the server has made it). */
  vapidPublicKey(): Promise<string | null>
  /** Remembers this phone's notification subscription, for the member using it. */
  savePush(sub: { endpoint: string; p256dh: string; auth: string; family_id: string; member_id: string; lang: string }): Promise<void>
}
