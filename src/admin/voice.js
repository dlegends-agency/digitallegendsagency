import { useCallback, useEffect, useRef, useState } from 'react'

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

// Markdown and links read badly aloud.
export const speakable = (text) => String(text).replace(/```[\s\S]*?```/g, ' ').replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, 'a link').replace(/[*_#>`|]/g, '').replace(/\n{2,}/g, '. ').replace(/\s+/g, ' ').trim()

const read = () => { try { return localStorage.getItem('dl_donna_voice') === 'on' } catch { return false } }

// Donna's voice and ears, using what is built into the browser. pulse rises with every spoken word.
export function useVoice() {
  const [voiceOn, setVoice] = useState(read)
  const [speaking, setSpeaking] = useState(false)
  const [listening, setListening] = useState(false)
  const [heard, setHeard] = useState('')
  const [problem, setProblem] = useState('')
  const pulse = useRef(0)
  const mic = useRef(null)

  const stopSpeaking = useCallback(() => { if (canSpeak) window.speechSynthesis.cancel(); setSpeaking(false) }, [])

  const speak = useCallback((text) => {
    if (!canSpeak) return
    window.speechSynthesis.cancel()
    // Browsers cut off very long speech, so it goes sentence by sentence.
    const parts = speakable(text).slice(0, 1500).match(/[^.!?]+[.!?]*/g) || []
    if (!parts.length) return
    const voices = window.speechSynthesis.getVoices()
    const voice = ['Samantha', 'Google UK English Female', 'Microsoft Aria', 'Karen', 'Moira'].map((n) => voices.find((v) => v.name.startsWith(n))).find(Boolean) || voices.find((v) => v.lang.startsWith('en'))
    setSpeaking(true)
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part.trim())
      if (voice) u.voice = voice
      u.rate = 1.03
      u.onboundary = () => { pulse.current = 0.5 + Math.random() * 0.5 }
      u.onstart = () => { pulse.current = 0.8 }
      if (i === parts.length - 1) u.onend = u.onerror = () => setSpeaking(false)
      window.speechSynthesis.speak(u)
    })
  }, [])

  const toggleVoice = () => setVoice((on) => {
    try { localStorage.setItem('dl_donna_voice', on ? 'off' : 'on') } catch { /* not remembered */ }
    if (on) stopSpeaking()
    return !on
  })

  // Listens for one sentence or question, then hands it over.
  function listen(onDone) {
    if (!Recognition) return
    if (mic.current) { mic.current.stop(); return }
    stopSpeaking()
    const r = new Recognition()
    r.lang = 'en-US'
    r.interimResults = true
    let said = ''
    r.onresult = (e) => { said = [...e.results].map((x) => x[0].transcript).join(''); setHeard(said); pulse.current = 0.7 }
    r.onerror = (e) => setProblem(e.error === 'not-allowed' ? 'Allow the microphone for this site to talk to Donna.' : e.error === 'no-speech' ? '' : `The microphone did not work (${e.error}).`)
    r.onend = () => { mic.current = null; setListening(false); setHeard(''); if (said.trim()) onDone(said.trim()) }
    mic.current = r
    setProblem(''); setListening(true)
    r.start()
  }

  useEffect(() => () => { mic.current?.abort(); if (canSpeak) window.speechSynthesis.cancel() }, [])

  return { voiceOn, toggleVoice, speak, stopSpeaking, speaking, listen, listening, heard, problem, pulse, canListen: !!Recognition, canSpeak }
}
