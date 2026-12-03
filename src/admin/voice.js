import { useCallback, useEffect, useRef, useState } from 'react'
import { createListener } from './listener'

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

// Markdown and links read badly aloud.
export const speakable = (text) => String(text).replace(/```[\s\S]*?```/g, ' ').replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, 'a link').replace(/[*_#>`|]/g, '').replace(/\n{2,}/g, '. ').replace(/\s+/g, ' ').trim()

const read = () => { try { return localStorage.getItem('dl_donna_voice') === 'on' } catch { return false } }

// How long Donna waits after you stop talking before she takes her turn.
export const PAUSES = [[2000, 'Short pause (2 s)'], [3500, 'Normal pause (3.5 s)'], [6000, 'Long pause (6 s)'], [0, 'Only when I tap Done']]
const readPause = () => { try { const v = localStorage.getItem('dl_donna_pause'); return v !== null && PAUSES.some(([ms]) => String(ms) === v) ? Number(v) : 3500 } catch { return 3500 } }

// Donna's voice and ears, using what is built into the browser. pulse rises with every spoken word.
export function useVoice() {
  const [voiceOn, setVoice] = useState(read)
  const [speaking, setSpeaking] = useState(false)
  const [listening, setListening] = useState(false)
  const [heard, setHeard] = useState('')
  const [problem, setProblem] = useState('')
  const [pause, setPause] = useState(readPause)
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

  const choosePause = (ms) => {
    setPause(ms)
    try { localStorage.setItem('dl_donna_pause', String(ms)) } catch { /* not remembered */ }
  }

  // Listens for a whole turn: through pauses, until the silence is long enough or finishListening is called.
  // onKeep receives the words if the microphone fails part way, so nothing is lost or sent half finished.
  function listen(onDone, onKeep) {
    if (!Recognition || mic.current) return
    stopSpeaking()
    const end = () => { mic.current = null; setListening(false); setHeard('') }
    setProblem(''); setHeard(''); setListening(true)
    try {
      mic.current = createListener(Recognition, {
        wait: pause,
        onText: (t) => { setHeard(t); pulse.current = 0.7 },
        onDone: (t) => { end(); if (t) onDone(t) },
        onFail: (error, t) => {
          end()
          if (t) onKeep?.(t)
          setProblem(error === 'not-allowed' ? 'Allow the microphone for this site to talk to Donna.' : `The microphone stopped working (${error}).${t ? ' What you said is in the box below.' : ''}`)
        },
      })
    } catch { end(); setProblem('The microphone could not start. Try again.') }
  }
  const finishListening = () => mic.current?.finish()
  const cancelListening = () => { mic.current?.cancel(); mic.current = null; setListening(false); setHeard('') }

  useEffect(() => () => { mic.current?.cancel(); if (canSpeak) window.speechSynthesis.cancel() }, [])

  return { voiceOn, toggleVoice, speak, stopSpeaking, speaking, listen, finishListening, cancelListening, pause, choosePause, listening, heard, problem, pulse, canListen: !!Recognition, canSpeak }
}
