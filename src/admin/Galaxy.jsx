import { useEffect, useRef, useState } from 'react'
import { TYPES } from './graph'

const SPREAD = 62

// Starting points spread evenly on a sphere, so the layout is the same each visit.
function seed(i, n) {
  const y = 1 - (2 * (i + 0.5)) / n
  const r = Math.sqrt(1 - y * y)
  const a = i * 2.399963
  const d = SPREAD * Math.cbrt(n) * (0.6 + ((i * 37) % 17) / 40)
  return { x: Math.cos(a) * r * d, y: y * d, z: Math.sin(a) * r * d, vx: 0, vy: 0, vz: 0 }
}

// A soft round glow in one colour, made once and reused for every star of that colour.
const sprites = new Map()
function glow(colour) {
  if (!sprites.has(colour)) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, `${colour}aa`); r.addColorStop(0.35, `${colour}33`); r.addColorStop(1, `${colour}00`)
    g.fillStyle = r; g.fillRect(0, 0, 64, 64)
    sprites.set(colour, c)
  }
  return sprites.get(colour)
}

// One step of a force layout: stars push apart, links pull together, everything drifts to the middle.
function step(points, links, heat) {
  const n = points.length
  for (let i = 0; i < n; i++) {
    const a = points[i]
    for (let j = i + 1; j < n; j++) {
      const b = points[j]
      const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z
      const d2 = dx * dx + dy * dy + dz * dz + 25
      if (d2 > 160000) continue
      const f = (2600 * heat) / (d2 * Math.sqrt(d2))
      a.vx += dx * f; a.vy += dy * f; a.vz += dz * f
      b.vx -= dx * f; b.vy -= dy * f; b.vz -= dz * f
    }
  }
  for (const [a, b] of links) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
    const f = ((d - SPREAD) / d) * 0.012 * heat
    a.vx += dx * f; a.vy += dy * f; a.vz += dz * f
    b.vx -= dx * f; b.vy -= dy * f; b.vz -= dz * f
  }
  for (const p of points) {
    p.vx -= p.x * 0.0025 * heat; p.vy -= p.y * 0.0025 * heat; p.vz -= p.z * 0.0025 * heat
    p.vx *= 0.82; p.vy *= 0.82; p.vz *= 0.82
    p.x += p.vx; p.y += p.vy; p.z += p.vz
  }
}

// A slowly turning 3D star map of the memory. Drag to turn it, scroll or use the buttons to zoom.
export default function Galaxy({ graph, selected, matches, onSelect }) {
  const wrap = useRef(null)
  const canvas = useRef(null)
  const live = useRef({})
  live.current = { selected, matches, onSelect }
  const view = useRef({ yaw: 0.4, pitch: -0.25, zoom: 1, spin: true })
  const [spinning, setSpinning] = useState(true)
  const [hover, setHover] = useState('')

  useEffect(() => {
    const el = canvas.current
    const ctx = el.getContext('2d')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still) { view.current.spin = false; setSpinning(false) }
    const points = graph.nodes.map((node, i) => ({ ...seed(i, graph.nodes.length), node }))
    const byId = new Map(points.map((p) => [p.node.id, p]))
    const links = graph.links.map(([a, b]) => [byId.get(a), byId.get(b)])
    const near = new Map()
    for (const [a, b] of links) {
      for (const [x, y] of [[a, b], [b, a]]) (near.get(x.node.id) || near.set(x.node.id, new Set()).get(x.node.id)).add(y.node.id)
    }
    let heat = 1
    for (let i = 0; i < (points.length > 250 ? 60 : 180); i++) { step(points, links, heat); heat *= 0.99 }
    const radius = Math.max(120, ...points.map((p) => Math.hypot(p.x, p.y, p.z)))
    // Faraway background stars.
    const dust = Array.from({ length: 140 }, (_, i) => [((i * 97) % 211) / 211, ((i * 53) % 199) / 199, 0.15 + ((i * 29) % 10) / 28])

    let w = 0, h = 0
    const size = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      w = wrap.current.clientWidth; h = wrap.current.clientHeight
      el.width = w * ratio; el.height = h * ratio
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    size()
    const watch = new ResizeObserver(size)
    watch.observe(wrap.current)

    let frame, hovered = null, drag = null, shown = true
    function draw() {
      if (!shown || document.hidden) { frame = 0; return } // nothing to draw while it cannot be seen
      const v = view.current
      if (heat > 0.05) { step(points, links, heat); heat *= 0.985 }
      if (v.spin && !drag && !hovered) v.yaw += 0.0016
      const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch)
      const fit = (Math.min(w, h) / 2 / radius) * 1.25 * v.zoom
      const eye = radius * 3
      for (const p of points) {
        const x = p.x * cy - p.z * sy
        const z0 = p.x * sy + p.z * cy
        const y = p.y * cp - z0 * sp
        const z = p.y * sp + z0 * cp
        const k = eye / (eye + z)
        p.sx = w / 2 + x * k * fit; p.sy = h / 2 + y * k * fit; p.depth = z; p.k = k
        p.r = (2.4 + Math.min(7, Math.sqrt(p.node.degree) * 1.7)) * k * Math.min(1.6, Math.max(0.7, v.zoom))
      }
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#9db4ff'
      for (const [x, y, a] of dust) { ctx.globalAlpha = a; ctx.fillRect((x * w + v.yaw * 30) % w, y * h, 1.2, 1.2) }

      const { selected: pickId, matches: found } = live.current
      const focus = hovered?.node.id || pickId
      const lit = (id) => (focus ? id === focus || near.get(focus)?.has(id) : found ? found.has(id) : true)

      ctx.lineWidth = 0.8
      for (const [a, b] of links) {
        const strong = focus && (a.node.id === focus || b.node.id === focus)
        ctx.globalAlpha = strong ? 0.85 : focus || found ? 0.05 : 0.2 * Math.min(1, (a.k + b.k) / 2)
        ctx.strokeStyle = strong ? TYPES[byId.get(focus).node.type][1] : '#8fa3d9'
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke()
      }
      for (const p of [...points].sort((a, b) => b.depth - a.depth)) {
        const on = lit(p.node.id)
        const colour = TYPES[p.node.type][1]
        ctx.globalAlpha = (on ? 1 : 0.14) * (p.node.dim ? 0.45 : 1) * Math.min(1, 0.35 + p.k * 0.65)
        // The glow is a small picture drawn once per colour; a blur filter on every star each frame is far slower.
        if (on) { const g = p.r * 4.5; ctx.drawImage(glow(colour), p.sx - g, p.sy - g, g * 2, g * 2) }
        ctx.fillStyle = colour
        ctx.beginPath(); ctx.arc(p.sx, p.sy, p.r, 0, Math.PI * 2); ctx.fill()
        if (p.node.id === pickId) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.sx, p.sy, p.r + 5, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 0.8 }
      }
      // Names for the star in focus and its neighbours, otherwise for the biggest ones.
      ctx.font = '600 12px "DM Sans", system-ui, sans-serif'
      ctx.textAlign = 'center'
      const named = points.filter((p) => (focus ? lit(p.node.id) : found ? found.has(p.node.id) : p.node.type !== 'task' && p.node.degree > 2)).sort((a, b) => b.node.degree - a.node.degree).slice(0, focus ? 14 : 10)
      for (const p of named) {
        ctx.globalAlpha = p.node.id === focus ? 1 : 0.7
        const text = p.node.label.length > 34 ? `${p.node.label.slice(0, 33)}…` : p.node.label
        ctx.fillStyle = '#000'; ctx.fillText(text, p.sx + 1, p.sy - p.r - 6)
        ctx.fillStyle = '#fff'; ctx.fillText(text, p.sx, p.sy - p.r - 7)
      }
      ctx.globalAlpha = 1
      el.__points = points // lets tests find stars
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    const wake = () => { if (shown && !document.hidden && !frame) frame = requestAnimationFrame(draw) }
    const look = new IntersectionObserver(([e]) => { shown = e.isIntersecting; wake() })
    look.observe(el)
    document.addEventListener('visibilitychange', wake)

    const at = (e) => {
      const box = el.getBoundingClientRect()
      const x = e.clientX - box.left, y = e.clientY - box.top
      let best = null, d = 14
      for (const p of points) { const dist = Math.hypot(p.sx - x, p.sy - y) - p.r; if (dist < d) { d = dist; best = p } }
      return best
    }
    const point = (p) => { hovered = p; el.style.cursor = p ? 'pointer' : drag ? 'grabbing' : 'grab'; setHover(p?.node.label || '') }
    const down = (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; el.setPointerCapture?.(e.pointerId) }
    const move = (e) => {
      if (!drag) { point(at(e)); return }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y
      drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY
      view.current.yaw -= dx * 0.006
      view.current.pitch = Math.max(-1.4, Math.min(1.4, view.current.pitch - dy * 0.006))
    }
    const up = (e) => { if (drag && drag.moved < 6) live.current.onSelect(at(e)?.node.id || null); drag = null }
    const leave = () => { if (!drag) point(null) }
    const wheel = (e) => { e.preventDefault(); view.current.zoom = Math.max(0.4, Math.min(5, view.current.zoom * Math.exp(-e.deltaY * 0.0012))) }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', leave); el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      cancelAnimationFrame(frame); watch.disconnect(); look.disconnect(); document.removeEventListener('visibilitychange', wake)
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up); el.removeEventListener('pointerleave', leave); el.removeEventListener('wheel', wheel)
    }
  }, [graph])

  const zoom = (f) => { view.current.zoom = Math.max(0.4, Math.min(5, view.current.zoom * f)) }
  const button = 'glass grid h-9 min-w-9 place-items-center rounded-full px-3 text-sm font-semibold hover:bg-white/10'
  return (
    <div ref={wrap} className="relative h-[68vh] min-h-[420px] w-full overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(ellipse_at_center,#0f1440_0%,#050719_55%,#02030c_100%)]">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full cursor-grab touch-none" role="img" aria-label={`Memory map with ${graph.nodes.length} items and ${graph.links.length} links. Use List view to read them.`} />
      <div className="absolute bottom-3 right-3 flex gap-1.5">
        <button type="button" onClick={() => { view.current.spin = !view.current.spin; setSpinning(view.current.spin) }} aria-pressed={spinning} className={button}>{spinning ? 'Pause' : 'Spin'}</button>
        <button type="button" onClick={() => zoom(1.3)} aria-label="Zoom in" className={button}>+</button>
        <button type="button" onClick={() => zoom(1 / 1.3)} aria-label="Zoom out" className={button}>−</button>
        <button type="button" onClick={() => Object.assign(view.current, { yaw: 0.4, pitch: -0.25, zoom: 1 })} className={button}>Reset</button>
      </div>
      <p className="pointer-events-none absolute left-4 top-3 text-xs text-snow/45">{hover || `${graph.nodes.length} memories · ${graph.links.length} connections`}</p>
    </div>
  )
}
