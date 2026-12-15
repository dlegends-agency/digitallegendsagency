import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { setOptOut } from '../lib/track'
import { field, btnWhite, btnGhost, Icon } from './ui'
import ErrorBoundary from './ErrorBoundary'
import Today from './Today'
import { Projects, ProjectDetail } from './Projects'
import Enquiries from './Enquiries'
import Analytics from './Analytics'
import Content from './Content'
import Log from './Log'
import Account from './Account'
import Users from './Users'
import Blog from './Blog'
import Resources from './Resources'
import Insights from './Insights'
import Docs from './Docs'
import AI from './AI'
import SEO from './SEO'
import Brain from './Brain'
import { TimerProvider } from './timer'
import { useNotifications, NotificationPanel } from './notifications'
import { BookmarksProvider } from './bookmarks'
import TopBar from './TopBar'

function useNoIndex() {
  useEffect(() => {
    document.title = 'Admin | Digital Legends Agency'
    const m = document.createElement('meta')
    m.name = 'robots'
    m.content = 'noindex, nofollow'
    document.head.appendChild(m)
    return () => m.remove()
  }, [])
}

function useHash() {
  const [hash, setHash] = useState(window.location.hash || '#/today')
  useEffect(() => {
    const f = () => { setHash(window.location.hash || '#/today'); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return [hash, (h) => { window.location.hash = h }]
}

/* ---------------- Login ---------------- */
function Login() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: String(f.get('email')).trim(), password: String(f.get('password')) })
    if (error) setError('Wrong email or password.')
    setBusy(false)
  }
  return (
    <div className="grid min-h-svh place-items-center px-4">
      <form onSubmit={submit} className="glass w-full max-w-md rounded-3xl p-8 md:p-10">
        <img src="/img/logo.webp" alt="Digital Legends Agency" className="h-10 w-auto" />
        <h1 className="mt-8 text-3xl font-bold tracking-[-0.04em]">Admin sign in</h1>
        <p className="mt-2 text-snow/60">Use the account created for this site.</p>
        <div className="mt-8 grid gap-4">
          <input name="email" type="email" required autoComplete="email" placeholder="Email" aria-label="Email" className={field} />
          <input name="password" type="password" required autoComplete="current-password" placeholder="Password" aria-label="Password" className={field} />
          {error && <p role="alert" className="text-sm text-pink">{error}</p>}
          <button disabled={busy} className={`${btnWhite} mt-2 py-3.5`}>{busy ? 'Signing in...' : 'Sign in'}</button>
        </div>
      </form>
    </div>
  )
}

/* ---------------- Shell ---------------- */
function Locked() {
  return (
    <div className="glass mx-auto mt-16 max-w-md rounded-3xl p-8 text-center">
      <h1 className="text-2xl font-bold tracking-[-0.03em]">Super admin only</h1>
      <p className="mt-3 text-snow/65">This page is only available to the super admin.</p>
    </div>
  )
}

const nav = [
  { to: 'today', label: 'Today', icon: 'sun' },
  { to: 'projects', label: 'Projects', icon: 'folder' },
  { to: 'docs', label: 'Docs', icon: 'doc' },
  { to: 'ai', label: 'Donna', icon: 'spark' },
  { to: 'brain', label: 'Brain', icon: 'brain' },
  { to: 'insights', label: 'Insights', icon: 'insights' },
  { to: 'log', label: 'Log', icon: 'clock' },
]
const siteNav = [
  { to: 'enquiries', label: 'Enquiries', icon: 'inbox' },
  { to: 'blog', label: 'Blog', icon: 'pen' },
  { to: 'resources', label: 'Resources', icon: 'book' },
  { to: 'seo', label: 'SEO', icon: 'search' },
  { to: 'analytics', label: 'Analytics', icon: 'chart' },
  { to: 'content', label: 'Site content', icon: 'doc' },
]

function Dashboard({ session, role }) {
  const isSuper = role === 'super_admin'
  const [hash, navigate] = useHash()
  const [open, setOpen] = useState(false)
  const [newMenu, setNewMenu] = useState(false)
  const [newCount, setNewCount] = useState(0)
  const notes = useNotifications(session.user.id)
  const [showNotes, setShowNotes] = useState(false)
  const closeNotes = useCallback(() => setShowNotes(false), [])

  const refreshBadge = useCallback(async () => {
    const { count } = await supabase.from('leads').select('id', { count: 'exact', head: true }).eq('status', 'new')
    setNewCount(count || 0)
  }, [])
  useEffect(() => { refreshBadge() }, [refreshBadge, hash])

  // Keep the owner's own visits out of the analytics by default (can be switched off on the Analytics page).
  useEffect(() => {
    try { if (!localStorage.getItem('dl_no_track_init')) { setOptOut(true); localStorage.setItem('dl_no_track_init', '1') } } catch { /* ignore */ }
  }, [])

  const [path, qs] = hash.slice(1).split('?')
  const seg = path.split('/').filter(Boolean)
  const route = seg[0] || 'today'
  const params = new URLSearchParams(qs || '')
  const go = (to) => { navigate(`#/${to}`); setOpen(false) }

  // On wide screens the menu is a slim rail of icons that opens to show the names when you point at it or tab into it.
  const text = 'whitespace-nowrap transition-opacity duration-150 lg:opacity-0 lg:group-hover/aside:opacity-100 lg:group-focus-within/aside:opacity-100'
  const Badge = ({ n }) => n > 0 && (
    <>
      <span className={`ml-auto rounded-full bg-pink px-2 py-0.5 text-xs font-bold text-white ${text}`}>{n}</span>
      <span aria-hidden="true" className="absolute left-7 top-1.5 hidden h-2.5 w-2.5 rounded-full bg-pink ring-2 ring-[#070819] lg:block lg:group-hover/aside:hidden lg:group-focus-within/aside:hidden" />
    </>
  )
  const itemClass = (on) => `relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium transition-colors ${on ? 'bg-gradient-to-r from-pink/25 to-violet/20 text-snow ring-1 ring-pink/30' : 'text-snow/70 hover:bg-white/5 hover:text-snow'}`
  const Item = ({ to, label, icon, badge }) => (
    <button onClick={() => go(to)} aria-current={route === to ? 'page' : undefined} aria-label={label} title={label} className={itemClass(route === to)}>
      <Icon name={icon} className="h-5 w-5 shrink-0" /><span className={text}>{label}</span><Badge n={badge} />
    </button>
  )

  let page
  if (['log', 'users'].includes(route) && !isSuper) page = <Locked />
  else if (route === 'users') page = <Users me={session.user} />
  else if (route === 'projects' && seg[1]) page = <ProjectDetail id={seg[1]} navigate={navigate} key={seg[1]} me={session.user} isSuper={isSuper} />
  else if (route === 'projects') page = <Projects navigate={navigate} openNew={params.get('new')} key={hash} me={session.user} isSuper={isSuper} />
  else if (route === 'enquiries') page = <Enquiries onChanged={refreshBadge} />
  else if (route === 'seo') page = <SEO />
  else if (route === 'analytics') page = <Analytics />
  else if (route === 'content') page = <Content />
  else if (route === 'resources') page = <Resources seg={seg} navigate={navigate} key={seg[1] || 'list'} />
  else if (route === 'docs') page = <Docs seg={seg} navigate={navigate} me={session.user} isSuper={isSuper} key={seg[1] || 'list'} />
  else if (route === 'ai') page = <AI me={session.user} />
  else if (route === 'brain') page = <Brain />
  else if (route === 'insights') page = <Insights me={session.user} />
  else if (route === 'blog') page = <Blog seg={seg} navigate={navigate} me={session.user} key={seg[1] || 'list'} />
  else if (route === 'log') page = <Log />
  else if (route === 'account') page = <Account user={session.user} />
  else page = <Today user={session.user} navigate={navigate} isSuper={isSuper} />

  return (
    <div className="min-h-svh lg:pl-[76px]">
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-white/10 bg-ink px-4 py-3 lg:hidden">
        <img src="/img/logo.webp" alt="Digital Legends Agency" className="h-8 w-auto" />
        <div className="flex gap-2">
          <button onClick={() => setShowNotes(true)} aria-label={`Notifications, ${notes.unread} unread`} className="relative grid h-10 w-10 place-items-center rounded-full glass">
            <Icon name="bell" />
            {notes.unread > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-pink px-1.5 text-[11px] font-bold text-white">{notes.unread}</span>}
          </button>
          <button onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open} className="grid h-10 w-10 place-items-center rounded-full glass"><Icon name={open ? 'x' : 'menu'} /></button>
        </div>
      </div>

      <aside aria-label="Menu" className={`group/aside fixed inset-y-0 left-0 z-50 flex w-64 flex-col overflow-y-auto overflow-x-hidden border-r border-white/10 bg-[#070819] p-3 transition-[transform,width] duration-200 lg:w-[76px] lg:translate-x-0 lg:hover:w-64 lg:hover:shadow-[12px_0_40px_-12px_rgba(0,0,0,0.7)] lg:focus-within:w-64 lg:focus-within:shadow-[12px_0_40px_-12px_rgba(0,0,0,0.7)] ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="hidden px-1.5 pb-4 pt-2 lg:block">
          <span className="block h-9 w-9 overflow-hidden transition-[width] duration-200 lg:group-hover/aside:w-40 lg:group-focus-within/aside:w-40"><img src="/img/logo.webp" alt="Digital Legends Agency" className="h-9 w-auto max-w-none" /></span>
        </div>
        <div className="relative">
          <button onClick={() => setNewMenu(!newMenu)} aria-label="New" title="New" className="pill-white flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-[15px] font-semibold"><Icon name="plus" className="h-5 w-5 shrink-0" /><span className={text}>New</span></button>
          {newMenu && (
            <div className="absolute inset-x-0 top-full z-10 mt-2 grid gap-1 rounded-xl border border-white/12 bg-[#0d0f2b] p-2 shadow-xl">
              {[['New project', 'project'], ['New task', 'task']].map(([l, k]) => (
                <button key={k} onClick={() => { setNewMenu(false); go(`projects?new=${k}`) }} className="whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm hover:bg-white/10">{l}</button>
              ))}
            </div>
          )}
        </div>

        <nav className="mt-5 grid gap-1" aria-label="Admin">
          <button onClick={() => { setShowNotes(true); setOpen(false) }} aria-label="Notifications" title="Notifications" className={itemClass(false)}>
            <Icon name="bell" className="h-5 w-5 shrink-0" /><span className={text}>Notifications</span><Badge n={notes.unread} />
          </button>
          {[...nav.filter((n) => n.to !== 'log' || isSuper), ...(isSuper ? [{ to: 'users', label: 'Users', icon: 'users' }] : [])].map((n) => <Item key={n.to} {...n} />)}
          <p className="mb-1 mt-6 px-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-snow/35 lg:hidden lg:group-hover/aside:block lg:group-focus-within/aside:block">Website</p>
          <div aria-hidden="true" className="my-3 hidden h-px bg-white/10 lg:block lg:group-hover/aside:hidden lg:group-focus-within/aside:hidden" />
          {siteNav.map((n) => <Item key={n.to} {...n} badge={n.to === 'enquiries' ? newCount : 0} />)}
        </nav>

        <div className="mt-auto flex min-w-0 flex-col gap-3 pt-6">
          <a href="/" target="_blank" rel="noreferrer" aria-label="View site" title="View site" className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-snow/60 hover:text-snow"><Icon name="external" className="h-5 w-5 shrink-0" /><span className={text}>View site</span></a>
          <div className={`flex min-w-0 items-center gap-2 rounded-xl border p-3 lg:border-transparent lg:p-1.5 lg:group-hover/aside:p-3 lg:group-focus-within/aside:p-3 ${route === 'account' ? 'border-white/30 bg-white/5 lg:group-hover/aside:border-white/30' : 'border-white/10 lg:group-hover/aside:border-white/10 lg:group-focus-within/aside:border-white/10'}`}>
            <button onClick={() => go('account')} title="Account settings" className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky to-pink text-sm font-bold">{(session.user.user_metadata?.full_name || session.user.email)[0].toUpperCase()}</span>
              <span className={`min-w-0 flex-1 ${text}`}>
                <span className="block truncate text-sm font-semibold">{session.user.user_metadata?.full_name || session.user.email.split('@')[0]}</span>
                <span className="block truncate text-xs text-snow/55" title={session.user.email}>{session.user.email}</span>
                <span className="block text-[11px] font-semibold text-pink">{isSuper ? 'Super admin' : 'Admin'}</span>
              </span>
            </button>
            <button onClick={() => go('account')} aria-label="Account settings" title="Account settings" className="text-snow/55 hover:text-snow lg:hidden lg:group-hover/aside:block lg:group-focus-within/aside:block"><Icon name="settings" className="h-5 w-5" /></button>
            <button onClick={() => supabase.auth.signOut()} aria-label="Sign out" title="Sign out" className="text-snow/55 hover:text-snow lg:hidden lg:group-hover/aside:block lg:group-focus-within/aside:block"><Icon name="logout" className="h-5 w-5" /></button>
          </div>
        </div>
      </aside>
      {open && <button aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/60 lg:hidden" />}

      <TopBar me={session.user} isSuper={isSuper} navigate={navigate} />
      <main className="w-full px-4 py-8 md:px-10 md:py-10">{page}</main>
      {showNotes && <NotificationPanel notes={notes} me={session.user} isSuper={isSuper} onClose={closeNotes} />}
    </div>
  )
}

/* ---------------- Gate ---------------- */
function AdminGate() {
  useNoIndex()
  const [session, setSession] = useState(undefined)
  const [role, setRole] = useState(null) // null = checking, 'none', 'admin' or 'super_admin'

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setRole(null); return }
    const id = session.user.id
    supabase.from('admins').select('user_id, role').eq('user_id', id).maybeSingle().then(async ({ data, error }) => {
      // Before the latest schema is applied there is no role column yet: treat existing admins as plain admins.
      if (error && /role/i.test(error.message)) {
        const r = await supabase.from('admins').select('user_id').eq('user_id', id).maybeSingle()
        setRole(!r.error && r.data ? 'admin' : 'none')
        return
      }
      setRole(!error && data ? data.role : 'none')
    })
  }, [session])

  if (session === undefined) return <Waiting />
  if (!session) return <Login />
  if (role === null) return <div className="grid min-h-svh place-items-center text-snow/60">Checking access...</div>
  if (role === 'none') {
    return (
      <div className="grid min-h-svh place-items-center px-4">
        <div className="glass max-w-md rounded-3xl p-8 text-center">
          <h1 className="text-2xl font-bold tracking-[-0.03em]">No admin access</h1>
          <p className="mt-3 text-snow/65">{session.user.email} is signed in but does not have access to this dashboard yet. Ask the super admin to give you access, then sign in again.</p>
          <button onClick={() => supabase.auth.signOut()} className={`${btnWhite} mt-6`}>Sign out</button>
        </div>
      </div>
    )
  }
  return <TimerProvider me={session.user}><BookmarksProvider><Dashboard session={session} role={role} /></BookmarksProvider></TimerProvider>
}

// Shows a plain message if checking the sign-in takes unusually long, instead of an empty screen.
function Waiting() {
  const [slow, setSlow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setSlow(true), 4000); return () => clearTimeout(t) }, [])
  return (
    <div className="grid min-h-svh place-items-center px-4 text-center text-snow/60">
      {slow && <div><p>Still checking your sign-in...</p><button onClick={() => location.reload()} className="mt-3 text-sm font-semibold text-sky hover:underline">Reload</button></div>}
    </div>
  )
}

export default function Admin() {
  return <ErrorBoundary><AdminGate /></ErrorBoundary>
}
