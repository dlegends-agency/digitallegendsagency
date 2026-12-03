import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { field, label, btnGhost, btnWhite, card, Icon, Modal, ErrorNote, PageHeader } from './ui'

const roleLabel = { super_admin: 'Super admin', admin: 'Admin', none: 'No access' }
const roleStyle = { super_admin: 'bg-pink/20 text-pink', admin: 'bg-sky/20 text-sky', none: 'bg-white/10 text-snow/60' }
const needsSetup = (m) => /schema cache|does not exist|42883|PGRST202/i.test(m || '')

const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never')

// Talks to /api/users, which only the super admin may use. Returns { out } or { error }.
async function call(action, extra = {}) {
  try {
    const { data } = await supabase.auth.getSession()
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token || ''}` },
      body: JSON.stringify({ action, ...extra }),
    })
    const out = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null
    if (!out) return { error: `The server did not answer (error ${res.status}). This only works on the deployed site.`, status: res.status }
    return res.ok ? { out } : { error: out.error || 'Something went wrong.', status: res.status }
  } catch (e) { return { error: e.message } }
}

// Creates the login and gives it admin access. The server makes the password; it is shown once, here.
function AddUser({ onClose, onAdded }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [made, setMade] = useState(null)
  const [copied, setCopied] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true); setError('')
    const { out, error } = await call('create', { name: f.get('name'), email: f.get('email') })
    setBusy(false)
    if (error) setError(error); else { setMade(out); onAdded() }
  }

  const details = made && `Admin sign in: ${window.location.origin}/admin\nEmail: ${made.email}\nPassword: ${made.password}`
  async function copy() {
    try { await navigator.clipboard.writeText(details); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* clipboard blocked */ }
  }

  return (
    <Modal title={made ? 'User added' : 'Add user'} onClose={onClose}>
      {made ? (
        <div className="grid gap-4">
          <p className="text-sm text-snow/70">{made.email} can sign in now with admin access. <strong>This password is shown only once.</strong> Send it to them privately (not by public chat or email to others) and ask them to change it under Account.</p>
          <pre className="whitespace-pre-wrap break-all rounded-xl border border-white/12 bg-white/[0.04] p-4 text-sm">{details}</pre>
          <div className="flex gap-3"><button onClick={copy} className={btnWhite}>{copied ? 'Copied' : 'Copy details'}</button><button onClick={onClose} className={btnGhost}>Done</button></div>
        </div>
      ) : (
        <form onSubmit={submit} className="grid gap-4">
          <label className={label}>Name<input name="name" maxLength={100} autoFocus autoComplete="off" className={`${field} mt-2 normal-case tracking-normal`} /></label>
          <label className={label}>Email<input name="email" type="email" required autoComplete="off" className={`${field} mt-2 normal-case tracking-normal`} /></label>
          <p className="text-sm text-snow/55">They get <strong>admin</strong> access: projects, tasks, docs, Donna, enquiries and site content. Only you can see Log and Users.</p>
          <ErrorNote error={error} />
          <div className="flex justify-end"><button disabled={busy} className={btnWhite}>{busy ? 'Adding...' : 'Add user'}</button></div>
        </form>
      )}
    </Modal>
  )
}

const signInDetails = (made) => `Admin sign in: ${window.location.origin}/admin\nEmail: ${made.email}\nPassword: ${made.password}`

// See and change one person's account.
function ManageUser({ user, onClose, onChanged }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [made, setMade] = useState(null)
  const [copied, setCopied] = useState(false)
  const name = user.full_name || user.email.split('@')[0]

  async function run(key, action, extra, done) {
    setBusy(key); setError(''); setNote('')
    const { out, error } = await call(action, { user_id: user.user_id, ...extra })
    setBusy('')
    if (error) { setError(error); return }
    if (done) done(out)
    onChanged()
  }
  async function save(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    await run('save', 'update', { name: f.get('name'), email: f.get('email'), job_title: f.get('job_title'), responsibilities: f.get('responsibilities') }, () => setNote('Saved.'))
  }
  async function setRole(role) {
    setBusy('role'); setError(''); setNote('')
    const { error } = await supabase.rpc('set_user_role', { target: user.user_id, new_role: role })
    setBusy('')
    if (error) setError(error.message); else onChanged()
  }
  const confirmRun = (message, ...args) => window.confirm(message) && run(...args)
  async function copy() {
    try { await navigator.clipboard.writeText(signInDetails(made)); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* clipboard blocked */ }
  }

  const section = 'border-t border-white/10 pt-5'
  return (
    <Modal title="Manage user" onClose={onClose}>
      <div className="grid gap-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky to-pink font-bold">{name[0].toUpperCase()}</span>
          <div className="min-w-0 text-sm text-snow/55">
            <p>Joined {when(user.created_at)} · Last sign in {when(user.last_sign_in_at)}</p>
            <p><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${user.suspended ? 'bg-pink/20 text-pink' : roleStyle[user.role]}`}>{user.suspended ? 'Suspended' : roleLabel[user.role]}</span></p>
          </div>
        </div>
        <ErrorNote error={error} />
        {note && <p role="status" className="text-sm text-emerald-300">{note}</p>}

        <form onSubmit={save} className="grid gap-4">
          <label className={label}>Name<input name="name" defaultValue={user.full_name} maxLength={100} autoComplete="off" className={`${field} mt-2 normal-case tracking-normal`} /></label>
          <label className={label}>Email<input name="email" type="email" required defaultValue={user.email} autoComplete="off" className={`${field} mt-2 normal-case tracking-normal`} /></label>
          <label className={label}>Job title<input name="job_title" defaultValue={user.job_title} maxLength={100} autoComplete="off" className={`${field} mt-2 normal-case tracking-normal`} /></label>
          <label className={label}>Responsibilities<textarea name="responsibilities" rows={3} defaultValue={user.responsibilities} maxLength={1000} placeholder="What they look after. Donna uses this." className={`${field} mt-2 resize-y normal-case tracking-normal`} /></label>
          <div><button disabled={!!busy} className={btnWhite}>{busy === 'save' ? 'Saving...' : 'Save changes'}</button></div>
        </form>

        <div className={section}>
          <p className={label}>Access</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {user.suspended
              ? <button disabled={!!busy} onClick={() => run('suspend', 'reactivate')} className={btnWhite}>Reactivate</button>
              : (
                <>
                  {user.role === 'none' && <button disabled={!!busy} onClick={() => setRole('admin')} className={btnWhite}>Give admin access</button>}
                  {user.role === 'admin' && <button disabled={!!busy} onClick={() => window.confirm(`Remove ${user.email}'s access to this dashboard?`) && setRole('none')} className={btnGhost}>Remove access</button>}
                  <button disabled={!!busy} onClick={() => confirmRun(`Suspend ${user.email}? They are signed out of the dashboard and cannot sign in until you reactivate them.`, 'suspend', 'suspend')} className={btnGhost}>Suspend</button>
                </>
              )}
          </div>
        </div>

        <div className={section}>
          <p className={label}>Password</p>
          {made ? (
            <div className="mt-3 grid gap-3">
              <p className="text-sm text-snow/70">New password for {made.email}. <strong>It is shown only once.</strong> Send it privately.</p>
              <pre className="whitespace-pre-wrap break-all rounded-xl border border-white/12 bg-white/[0.04] p-4 text-sm">{signInDetails(made)}</pre>
              <div><button onClick={copy} className={btnWhite}>{copied ? 'Copied' : 'Copy details'}</button></div>
            </div>
          ) : (
            <div className="mt-3">
              <button disabled={!!busy} onClick={() => confirmRun(`Make a new password for ${user.email}? Their old password stops working.`, 'reset', 'reset_password', {}, setMade)} className={btnGhost}>{busy === 'reset' ? 'Working...' : 'Reset password'}</button>
            </div>
          )}
        </div>

        <div className={section}>
          <button disabled={!!busy} onClick={() => confirmRun(`Delete the account of ${user.email} permanently? This cannot be undone. Their tasks stay, but are no longer assigned to them.`, 'delete', 'delete', {}, onClose)} className="text-sm text-pink hover:underline disabled:opacity-50">Delete account</button>
        </div>
      </div>
    </Modal>
  )
}

export default function Users({ me }) {
  const [managing, setManaging] = useState(null) // user_id
  const [managed, setManaged] = useState(true) // false until the server key is set up
  const [adding, setAdding] = useState(false)
  const [users, setUsers] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    setError('')
    // The server list also knows who is suspended. Without the server key the older list is used.
    const full = await call('list')
    if (full.out) { setManaged(true); setUsers(full.out.users); return }
    setManaged(false)
    const { data, error } = await supabase.rpc('list_users')
    if (error) setError(needsSetup(error.message) ? 'The user functions are not set up yet. Run the latest supabase/schema.sql in the Supabase SQL Editor, then refresh.' : error.message)
    else setUsers(data)
  }, [])
  useEffect(() => { load() }, [load])

  async function setRole(u, role) {
    const verb = role === 'admin' ? `Give ${u.email} admin access to this dashboard?` : `Remove ${u.email}'s access to this dashboard?`
    if (!window.confirm(verb)) return
    setBusy(u.user_id); setError('')
    const { error } = await supabase.rpc('set_user_role', { target: u.user_id, new_role: role })
    setBusy(null)
    if (error) setError(error.message); else load()
  }

  const q = query.trim().toLowerCase()
  const shown = (users || []).filter((u) => !q || `${u.email} ${u.full_name}`.toLowerCase().includes(q))
  const counts = (users || []).reduce((m, u) => ((m[u.role] = (m[u.role] || 0) + 1), m), {})

  return (
    <div>
      <PageHeader title="Users" sub="Everyone with an account on this project and what they can do. Only you, the super admin, can see this page.">
        <button onClick={load} className={btnGhost}><Icon name="refresh" className="h-4 w-4" />Refresh</button>
        <button onClick={() => setAdding(true)} className={btnWhite}><Icon name="plus" className="h-4 w-4" />Add user</button>
      </PageHeader>
      <ErrorNote error={error} />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2 text-sm">
          {['super_admin', 'admin', 'none'].map((r) => <span key={r} className={`rounded-full px-3 py-1.5 font-semibold ${roleStyle[r]}`}>{roleLabel[r]} {counts[r] || 0}</span>)}
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or email" aria-label="Search users" className={`${field} w-full py-2.5 text-sm sm:max-w-xs`} />
      </div>

      {!managed && users && <p className="mb-4 text-sm text-amber-300">Editing accounts needs SUPABASE_SERVICE_ROLE_KEY in Cloudflare (see the setup note). Until then you can only give and remove access.</p>}
      {managing && users?.find((u) => u.user_id === managing) && <ManageUser key={managing} user={users.find((u) => u.user_id === managing)} onClose={() => setManaging(null)} onChanged={load} />}
      {adding && <AddUser onClose={() => setAdding(false)} onAdded={load} />}
      {users === null && !error && <p className="text-snow/55">Loading...</p>}
      {users && !shown.length && <p className="text-snow/55">No users match.</p>}

      <ul className={`${card} divide-y divide-white/10`}>
        {shown.map((u) => (
          <li key={u.user_id} className="flex flex-wrap items-center gap-x-5 gap-y-3 p-5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky to-pink font-bold">{(u.full_name || u.email)[0].toUpperCase()}</span>
            <div className="min-w-0 flex-1 basis-56">
              <p className="truncate font-semibold">{u.full_name || u.email.split('@')[0]}{u.user_id === me.id && <span className="ml-2 text-xs font-normal text-snow/45">(you)</span>}</p>
              <p className="truncate text-sm text-snow/55">{u.email}</p>
            </div>
            <div className="hidden text-xs text-snow/50 md:block">
              <p>Joined {when(u.created_at)}</p>
              <p>Last sign in {when(u.last_sign_in_at)}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${u.suspended ? 'bg-pink/20 text-pink' : roleStyle[u.role] || roleStyle.none}`}>{u.suspended ? 'Suspended' : roleLabel[u.role] || u.role}</span>
            <div className="w-40 text-right">
              {managed && u.role !== 'super_admin' && <button onClick={() => setManaging(u.user_id)} className={`${btnGhost} px-4 py-2 text-sm`}>Manage</button>}
              {!managed && u.role === 'none' && <button disabled={busy === u.user_id} onClick={() => setRole(u, 'admin')} className="pill-white rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50">Give access</button>}
              {!managed && u.role === 'admin' && <button disabled={busy === u.user_id} onClick={() => setRole(u, 'none')} className="text-sm text-pink hover:underline disabled:opacity-50">Remove access</button>}
              {u.role === 'super_admin' && <span className="text-xs text-snow/40">Cannot be changed</span>}
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-6 max-w-2xl text-sm leading-relaxed text-snow/50">
        Use Add user to create a login and give admin access in one step. People who already have an account on this project show up above: use Give access. Admins can use Projects, Enquiries, Analytics and Site content. Only the super admin can see Log and Users.
      </p>
    </div>
  )
}
