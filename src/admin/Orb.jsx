import { useEffect, useRef } from 'react'

// Donna's presence: a ball of electric light that breathes while idle and reacts when she
// listens, thinks and speaks. Drawn on a canvas, so no images or extra libraries.
const MOODS = {
  idle: { speed: 0.35, wild: 0.075, glow: 0.8, hue: 210 },
  listening: { speed: 0.9, wild: 0.12, glow: 1, hue: 188 },
  thinking: { speed: 2.1, wild: 0.15, glow: 0.95, hue: 245 },
  speaking: { speed: 1.3, wild: 0.14, glow: 1.15, hue: 205 },
}
const RINGS = 6

// Smooth, repeating noise around a circle, so every ring closes without a seam.
const wave = (a, t, k) => Math.sin(a * 3 + t * 1.7 + k) * 0.45 + Math.sin(a * 7 - t * 2.3 + k * 2.1) * 0.3
  + Math.sin(a * 13 + t * 3.9 + k * 4.7) * 0.22 + Math.sin(a * 29 - t * 6.1 + k * 7.3) * 0.14
  // Fine jagged edges, like lightning, that flare up in places.
  + Math.sin(a * 61 + t * 9.7 + k * 3.3) * 0.12 * Math.max(0, Math.sin(a * 5 + t * 2.9 + k))

export default function Orb({ state = 'idle', pulse, size = 260, className = '' }) {
  const ref = useRef(null)
  const live = useRef({ state, pulse })
  live.current = { state, pulse }

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    // Small orbs (such as the one on Today) need far fewer points and no glow filter, so they stay cheap.
    const small = size <= 120
    const STEPS = small ? 72 : 150
    const ratio = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.25)
    canvas.width = canvas.height = Math.round(size * ratio)
    ctx.scale(ratio, ratio)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const mood = { ...MOODS.idle }
    let frame = 0
    let last = performance.now()
    let t = 0
    let shown = true // drawing stops while the orb is off screen or the tab is hidden

    function draw(now) {
      if (!shown || document.hidden) { frame = 0; return }
      // A small orb only needs 30 frames a second.
      if (small && now - last < 30) { frame = requestAnimationFrame(draw); return }
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const target = MOODS[live.current.state] || MOODS.idle
      for (const k in mood) mood[k] += (target[k] - mood[k]) * Math.min(1, dt * 5) // ease between moods
      t += dt * mood.speed * 2
      // Speech makes her swell with each word.
      const beat = live.current.pulse?.current || 0
      if (live.current.pulse) live.current.pulse.current = beat * Math.pow(0.02, dt)

      const c = size / 2
      const base = size * 0.29 * (1 + Math.sin(now / 900) * 0.025 + beat * 0.12)
      ctx.clearRect(0, 0, size, size)
      ctx.globalCompositeOperation = 'lighter'

      const halo = ctx.createRadialGradient(c, c, 0, c, c, size / 2)
      halo.addColorStop(0, `hsla(${mood.hue},100%,60%,${0.55 * mood.glow})`)
      halo.addColorStop(0.45, `hsla(${mood.hue},100%,45%,${0.22 * mood.glow})`)
      halo.addColorStop(1, 'hsla(220,100%,30%,0)')
      ctx.fillStyle = halo
      ctx.fillRect(0, 0, size, size)

      for (let r = 0; r < RINGS; r++) {
        const radius = base * (0.72 + r * 0.085)
        const wild = mood.wild * (0.6 + r * 0.16) + beat * 0.08
        ctx.beginPath()
        for (let i = 0; i <= STEPS; i++) {
          const a = (i / STEPS) * Math.PI * 2
          const d = radius * (1 + wave(a, t * (r % 2 ? -1 : 1), r * 1.9) * wild)
          const x = c + Math.cos(a) * d
          const y = c + Math.sin(a) * d
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y)
        }
        ctx.closePath()
        const fade = Math.min(1, (1 - r * 0.11) * mood.glow)
        ctx.strokeStyle = `hsla(${mood.hue - r * 3},100%,${56 + (r % 3) * 8}%,${fade})`
        ctx.lineWidth = Math.max(1, size * (r < 3 ? 0.013 : 0.006))
        if (!small && r < 3) { ctx.shadowColor = `hsl(${mood.hue},100%,55%)`; ctx.shadowBlur = 10 }
        ctx.stroke()
        ctx.shadowBlur = 0
        // A white-hot centre line on the inner arcs.
        if (r < 3) {
          ctx.strokeStyle = `hsla(${mood.hue - 20},100%,90%,${fade * 0.75})`
          ctx.lineWidth = Math.max(0.6, size * 0.0035)
          ctx.stroke()
        }
      }
      ctx.shadowBlur = 0

      const core = ctx.createRadialGradient(c, c, 0, c, c, base * (0.55 + beat * 0.3))
      core.addColorStop(0, 'rgba(255,255,255,0.98)')
      core.addColorStop(0.16, `hsla(${mood.hue - 10},100%,82%,0.9)`)
      core.addColorStop(1, `hsla(${mood.hue},100%,50%,0)`)
      ctx.fillStyle = core
      ctx.beginPath(); ctx.arc(c, c, base, 0, Math.PI * 2); ctx.fill()

      // A lens streak across the middle, and faint scan lines like a hologram.
      const streak = ctx.createLinearGradient(0, 0, size, 0)
      streak.addColorStop(0, 'rgba(0,90,255,0)'); streak.addColorStop(0.5, `rgba(90,180,255,${0.5 * mood.glow})`); streak.addColorStop(1, 'rgba(0,90,255,0)')
      ctx.fillStyle = streak
      ctx.fillRect(0, c - 1, size, 2)
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = 'rgba(0,0,0,0.28)'
      if (!small) for (let y = (now / 90) % 6; y < size; y += 6) ctx.fillRect(0, y, size, 1)

      if (!still) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    const wake = () => { if (shown && !document.hidden && !frame && !still) { last = performance.now(); frame = requestAnimationFrame(draw) } }
    const look = new IntersectionObserver(([e]) => { shown = e.isIntersecting; wake() })
    look.observe(canvas)
    document.addEventListener('visibilitychange', wake)
    return () => { cancelAnimationFrame(frame); look.disconnect(); document.removeEventListener('visibilitychange', wake) }
  }, [size])

  return <canvas ref={ref} style={{ width: size, height: size }} role="img" aria-label={`Donna is ${state}`} className={`max-w-full select-none ${className}`} />
}
