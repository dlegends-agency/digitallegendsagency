import { Component } from 'react'
import { supabase } from '../lib/supabase'

// Without this, one crashing component blanks the whole admin. It shows what went wrong and a way out instead.
export default class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error) {
    console.error('admin crashed', error)
    // A tab left open across a deploy asks for script files that no longer exist: one reload fixes that.
    if (/dynamically imported module|Loading chunk|Importing a module script failed/i.test(String(error?.message))) {
      try { if (!sessionStorage.getItem('dl_chunk_reload')) { sessionStorage.setItem('dl_chunk_reload', '1'); location.reload() } } catch { /* ignore */ }
    }
  }
  render() {
    if (!this.state.error) return this.props.children
    const message = String(this.state.error?.message || this.state.error)
    return (
      <div className="grid min-h-svh place-items-center px-4">
        <div className="glass max-w-lg rounded-3xl p-8 text-center">
          <h1 className="text-2xl font-bold tracking-[-0.03em]">Something went wrong</h1>
          <p className="mt-3 text-snow/65">The admin hit an error and stopped. Reloading usually fixes it. If it keeps happening, send this message to your developer:</p>
          <p className="mt-4 break-words rounded-xl bg-white/[0.05] p-3 text-left font-mono text-xs text-pink">{message.slice(0, 400)}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button onClick={() => location.reload()} className="pill-white inline-flex items-center rounded-full px-5 py-2.5 text-sm font-semibold">Reload</button>
            <button onClick={async () => { try { await supabase.auth.signOut({ scope: 'local' }) } catch { /* ignore */ } location.reload() }} className="glass inline-flex items-center rounded-full px-5 py-2.5 text-sm font-semibold hover:bg-white/10">Sign out and reload</button>
          </div>
        </div>
      </div>
    )
  }
}
