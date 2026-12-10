import type { Backend } from './backend'
import { localBackend } from './localBackend'
import { supabaseBackend } from './supabaseBackend'

// The anon key is meant for browsers: what it can reach is limited by row-level security in supabase/schema.sql.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const forceLocal = new URLSearchParams(location.search).has('local')

export const backend: Backend = url && key && !forceLocal ? supabaseBackend(url, key) : localBackend
