/**
 * Account panel (v0.6.0) — sign up / sign in / sign out, and the
 * explicit local → cloud import.
 *
 * Local-first, always: if accounts aren't configured, or the user
 * hasn't signed in, nothing here uploads anything. Signing in alone
 * uploads nothing. Import only happens when the user clicks
 * "Import my local maps", and it never overwrites a cloud map.
 * The MCP token button copies the user's own Supabase session token
 * so they can paste it into their own Claude config — it expires
 * with the session, and signing out revokes it.
 */
import { useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import type { Process } from '../model/types'
import { loadLibrary, saveLibrary } from '../library/store'
import {
  getAccessToken,
  getCurrentUser,
  getSupabase,
  isSupabaseConfigured,
  signInWithEmail,
  signInWithGoogle,
  signOut,
  signUpWithEmail,
} from '../lib/supabase'
import { cloudMapsNotLocal, importLocalMaps, supabaseCloudDb } from '../lib/cloudSync'

interface Props {
  process: Process
  onClose: () => void
}

export default function AuthPanel({ process, onClose }: Props) {
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tokenCopied, setTokenCopied] = useState(false)

  useEffect(() => {
    let alive = true
    void getCurrentUser().then((u) => {
      if (alive) setUser(u)
    })
    const supabase = getSupabase()
    const sub = supabase?.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })
    return () => {
      alive = false
      sub?.data.subscription.unsubscribe()
    }
  }, [])

  if (!isSupabaseConfigured()) {
    return (
      <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/60 p-4" onClick={onClose}>
        <div className="my-auto w-full max-w-lg rounded-none border-2 border-ink bg-card p-5 shadow-[4px_4px_0_#000000]" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-start justify-between">
            <h2 className="font-display text-xl font-bold uppercase tracking-wide">Account</h2>
            <button type="button" onClick={onClose} aria-label="Close account" className="rounded-none border border-line px-2 py-1 text-sm">✕</button>
          </div>
          <p className="mt-3 text-sm">
            Accounts aren&apos;t set up yet. Your maps still work exactly as before — they stay
            in this browser until you choose otherwise.
          </p>
          <p className="mt-2 font-mono text-xs text-ink-soft">
            Setup: run supabase/migrations/001_accounts_maps.sql in Supabase, then set
            VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel. See docs/hosted-accounts.md.
          </p>
        </div>
      </div>
    )
  }

  const localMaps: Process[] = [
    process,
    ...loadLibrary().map((m) => m.process),
  ].filter((m, i, arr) => arr.findIndex((x) => x.id === m.id) === i)

  const submit = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    const result =
      mode === 'signin'
        ? await signInWithEmail(email.trim(), password)
        : await signUpWithEmail(email.trim(), password)
    setBusy(false)
    if (result.error) {
      setError(result.error)
      return
    }
    if (mode === 'signup' && 'needsConfirmation' in result && result.needsConfirmation) {
      setNotice('Check your email to confirm your account, then sign in.')
    }
  }

  const doImport = async () => {
    const supabase = getSupabase()
    if (!supabase || !user) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const db = supabaseCloudDb(supabase, user.id)
      const result = await importLocalMaps(db, localMaps)
      setNotice(
        `Imported ${result.uploaded.length} map(s) to your private cloud space.` +
          (result.skippedExisting.length
            ? ` Skipped ${result.skippedExisting.length} already in the cloud — nothing was overwritten.`
            : ''),
      )
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  const doLoadCloud = async () => {
    const supabase = getSupabase()
    if (!supabase || !user) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const db = supabaseCloudDb(supabase, user.id)
      const missing = await cloudMapsNotLocal(db, loadLibrary().map((m) => m.process))
      if (missing.length === 0) {
        setNotice('Your cloud maps are already in this browser — nothing new to load.')
      } else {
        const library = loadLibrary()
        saveLibrary([
          ...missing.map((p) => ({
            id: p.id,
            name: p.name,
            process: p,
            updatedAt: new Date().toISOString(),
          })),
          ...library,
        ])
        setNotice(`Loaded ${missing.length} cloud map(s) into this browser's library.`)
      }
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  const copyToken = async () => {
    const token = await getAccessToken()
    if (!token) {
      setError('No session token — sign in again.')
      return
    }
    await navigator.clipboard.writeText(token)
    setTokenCopied(true)
    setTimeout(() => setTokenCopied(false), 2000)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/60 p-4 [padding-top:max(1rem,env(safe-area-inset-top,1rem))]" onClick={onClose}>
      <div className="my-auto w-full max-w-lg rounded-none border-2 border-ink bg-card p-5 shadow-[4px_4px_0_#000000]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <h2 className="font-display text-xl font-bold uppercase tracking-wide">Account</h2>
          <button type="button" onClick={onClose} aria-label="Close account" className="rounded-none border border-line px-2 py-1 text-sm">✕</button>
        </div>

        {error && <p className="mt-3 rounded-none border-2 border-danger bg-danger/10 p-2 text-sm">{error}</p>}
        {notice && <p className="mt-3 rounded-none border-2 border-ink bg-signal/40 p-2 text-sm">{notice}</p>}

        {!user && (
          <div className="mt-4">
            <p className="text-sm text-ink-soft">
              Sign in to keep your maps private to you, open them on any device, and connect
              Claude to them. Your maps stay in this browser until you choose to import them.
            </p>
            <label className="mt-3 block text-xs font-bold uppercase tracking-wide" htmlFor="reflow-auth-email">Email</label>
            <input
              id="reflow-auth-email"
              type="email"
              autoComplete="email"
              className="mt-1 w-full rounded-none border-2 border-ink bg-paper px-3 py-2 text-sm"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <label className="mt-3 block text-xs font-bold uppercase tracking-wide" htmlFor="reflow-auth-password">Password</label>
            <input
              id="reflow-auth-password"
              type="password"
              autoComplete="current-password"
              className="mt-1 w-full rounded-none border-2 border-ink bg-paper px-3 py-2 text-sm"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              disabled={busy || !email || !password}
              onClick={submit}
              className="mt-4 w-full rounded-none bg-signal px-4 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_#000000] disabled:opacity-40"
            >
              {busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
            </button>
            <button
              type="button"
              onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
              className="mt-2 w-full rounded-none border-2 border-ink bg-paper px-4 py-2 text-sm font-bold"
            >
              {mode === 'signin' ? 'Need an account? Create one' : 'Already have an account? Sign in'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                const r = await signInWithGoogle()
                setBusy(false)
                if (r.error) setError(r.error)
              }}
              className="mt-2 w-full rounded-none border-2 border-ink bg-paper px-4 py-2 text-sm font-bold"
            >
              Continue with Google
            </button>
            <p className="mt-2 font-mono text-[11px] text-ink-soft">
              Google only works if it is enabled in the Supabase dashboard — otherwise you&apos;ll
              see an error here and email still works.
            </p>
          </div>
        )}

        {user && (
          <div className="mt-4">
            <p className="text-sm">
              Signed in as <span className="font-bold">{user.email}</span>
            </p>
            <p className="mt-1 text-xs text-ink-soft">
              Your cloud maps are private to this account. Nobody else can see them unless you
              mark one map public.
            </p>

            <h3 className="mt-4 font-display text-sm font-bold uppercase tracking-wide">Your maps in the cloud</h3>
            <p className="mt-1 text-sm text-ink-soft">
              You have {localMaps.length} map(s) in this browser. Import copies them to your
              private cloud space — it never overwrites a cloud map.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={doImport} className="rounded-none bg-signal px-4 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_#000000] disabled:opacity-40">
                Import my local maps
              </button>
              <button type="button" disabled={busy} onClick={doLoadCloud} className="rounded-none border-2 border-ink bg-paper px-4 py-2 text-sm font-bold disabled:opacity-40">
                Load my cloud maps
              </button>
            </div>

            <h3 className="mt-4 font-display text-sm font-bold uppercase tracking-wide">Connect Claude</h3>
            <p className="mt-1 text-sm text-ink-soft">
              Copy your session token and paste it into your own Claude config (see
              docs/hosted-accounts.md). It expires when your session does, and signing out
              revokes it. Never share it with anyone.
            </p>
            <button type="button" onClick={copyToken} className="mt-2 rounded-none border-2 border-ink bg-paper px-4 py-2 text-sm font-bold">
              {tokenCopied ? 'Token copied ✓' : 'Copy my MCP token'}
            </button>

            <button
              type="button"
              onClick={async () => {
                await signOut()
                setUser(null)
                onClose()
              }}
              className="mt-4 w-full rounded-none border-2 border-ink bg-paper px-4 py-2 text-sm font-bold"
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
