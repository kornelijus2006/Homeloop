export type Role = 'parent' | 'child'

export interface Family {
  id: string
  name: string
  code: string
  /** Demo clock: minutes added to real time, shared by every phone in the family. */
  clock_offset_min: number
  /** Pocket money: this many points ... */
  payout_points: number
  /** ... are worth this many euros. */
  payout_eur: number
}

export interface Member {
  id: string
  family_id: string
  name: string
  role: Role
  color: string
  /** Live position from the phone's GPS, shared with the family while the app is open. */
  lat: number | null
  lng: number | null
  loc_label: string | null
  loc_at: string | null
  /** GPS accuracy in metres. */
  accuracy: number | null
  /** Points earned for finished chores. */
  points: number
  /** The signed-in device that is this person; null for someone added by others (e.g. a small child without a phone). */
  user_id: string | null
}

export type PickupStatus = 'open' | 'asking' | 'claimed' | 'done' | 'nobody'

export interface Pickup {
  id: string
  family_id: string
  child_id: string
  place_name: string
  /** Null when the place was typed as words only, e.g. "Grandma's house". */
  place_lat: number | null
  place_lng: number | null
  pickup_at: string
  status: PickupStatus
  claimed_by: string | null
  /** When someone said "I'll pick up"; a reminder comes an hour before unless they agreed within that hour. */
  claimed_at: string | null
  asked_member: string | null
  asked_at: string | null
  declined: string[]
  version: number
  created_at: string
}

export interface Item {
  id: string
  family_id: string
  name: string
  done: boolean
  added_by: string | null
  created_at: string
}

export interface Activity {
  id: string
  family_id: string
  text: string
  kind: 'info' | 'ask' | 'claim' | 'alert' | 'list'
  created_at: string
}

export type Repeat = 'none' | 'daily' | 'weekly'

export interface Chore {
  id: string
  family_id: string
  title: string
  assignee: string | null
  points: number
  repeat: Repeat
  done_by: string | null
  done_at: string | null
  /** A child said it's done; waits for a parent to check before points are given. */
  pending_by: string | null
  pending_at: string | null
  created_at: string
}

export interface CalEvent {
  id: string
  family_id: string
  title: string
  starts_at: string
  /** Minutes; 0 = no set length. */
  duration_min: number
  /** Who it is for; empty = whole family. */
  member_ids: string[]
  created_by: string | null
  created_at: string
}

export interface Note {
  id: string
  family_id: string
  text: string
  color: string
  author: string | null
  created_at: string
}

export interface Payout {
  id: string
  family_id: string
  member_id: string
  points: number
  eur: number
  status: 'requested' | 'paid' | 'declined'
  paid_by: string | null
  created_at: string
}
