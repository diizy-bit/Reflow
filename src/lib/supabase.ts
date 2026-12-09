/**
 * Supabase client for the Reflow web app (v0.6.0 — accounts).
 *
 * Local-first is the default: if no Supabase env vars are set, this
 * module returns null and the app works exactly as before — maps stay
 * in the browser, no account, nothing leaves the device. Sign-in is
 * opt-in, and sign-in alone uploads nothing (see cloudSync.ts).
 *
 * Env vars (set in Vercel → Settings → Environment Variables):
 *   VITE_SUPABASE_URL       — Supabase project URL
 *   VITE_SUPABASE_ANON_KEY  — Supabase anon (public) key
 * Never put the service_role key here — it must never reach the browser.
 */
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

export function isSupabaseConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY,
  )
}

let client: SupabaseClient | null | undefined

export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client
  if (!isSupabaseConfigured()) {
    client = null
    return client
  }
  client = createClient(
    import.meta.env.VITE_SUPABASE_URL as string,
    import.meta.env.VITE_SUPABASE_ANON_KEY as string,
  )
  return client
}

export async function getCurrentUser(): Promise<User | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data } = await supabase.auth.getUser()
  return data.user ?? null
}

export async function getAccessToken(): Promise<string | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

export async function signUpWithEmail(
  email: string,
  password: string,
): Promise<{ error: string | null; needsConfirmation: boolean }> {
  const supabase = getSupabase()
  if (!supabase) return { error: 'Accounts are not configured yet.', needsConfirmation: false }
  const { data, error } = await supabase.auth.signUp({ email, password })
  if (error) return { error: error.message, needsConfirmation: false }
  return { error: null, needsConfirmation: !data.session }
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<{ error: string | null }> {
  const supabase = getSupabase()
  if (!supabase) return { error: 'Accounts are not configured yet.' }
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  return { error: error ? error.message : null }
}

export async function signInWithGoogle(): Promise<{ error: string | null }> {
  const supabase = getSupabase()
  if (!supabase) return { error: 'Accounts are not configured yet.' }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })
  return { error: error ? error.message : null }
}

export async function signOut(): Promise<void> {
  const supabase = getSupabase()
  if (supabase) await supabase.auth.signOut()
}
