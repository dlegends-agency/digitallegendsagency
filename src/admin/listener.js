// One turn of listening. Browsers end speech recognition at the first short pause, so this keeps it going
// (restarting when needed) and only finishes after a long enough silence, or when told to.
const FATAL = ['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported']

export function createListener(Recognition, { wait = 3500, idle = 20000, limit = 180000, onText, onDone, onFail }) {
  let current = null
  let before = '' // words from earlier sessions of this turn
  let session = ''
  let over = false
  let ending = false
  let quiet = null
  let cap = null

  const all = () => `${before} ${session}`.replace(/\s+/g, ' ').trim()
  const clear = () => { clearTimeout(quiet); clearTimeout(cap) }

  // Starts the countdown again; any new sound pushes it back.
  function arm() {
    clearTimeout(quiet)
    const ms = all() ? wait : idle
    if (ms) quiet = setTimeout(finish, ms) // wait = 0 means only the person ends the turn
  }
  function close(error) {
    if (over) return
    over = true
    clear()
    if (error) onFail(error, all()); else onDone(all())
  }
  function open() {
    const r = new Recognition()
    r.lang = 'en-US'
    r.continuous = true
    r.interimResults = true
    r.onresult = (e) => {
      session = Array.from(e.results, (x) => x[0].transcript).join(' ')
      onText(all())
      if (!ending) arm()
    }
    // Sound without words yet (a breath, "um") also means they are still talking.
    r.onspeechstart = () => { if (!ending) clearTimeout(quiet) }
    r.onspeechend = () => { if (!ending) arm() }
    r.onerror = (e) => { if (FATAL.includes(e.error)) { ending = true; close(e.error) } }
    r.onend = () => {
      if (over) return
      before = all()
      session = ''
      if (ending) close()
      else { try { open() } catch { close() } }
    }
    current = r
    r.start()
  }
  // Ends the turn, letting the last words arrive first.
  function finish() {
    if (over || ending) return
    ending = true
    clear()
    try { current.stop() } catch { close() }
    quiet = setTimeout(() => close(), 1500) // in case the browser never reports the end
  }
  function cancel() {
    over = true
    clear()
    try { current.abort() } catch { /* already stopped */ }
  }

  open()
  arm()
  cap = setTimeout(finish, limit)
  return { finish, cancel }
}
