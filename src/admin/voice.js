import { useCallback, useEffect, useRef, useState } from 'react'
import { createListener } from './listener'
import { speakable, chunks } from './speech'

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

// Her voice is on unless the person switched it off.
const read = () => { try { return localStorage.getItem('dl_donna_voice') !== 'off' } catch { return true } }
const WAIT = 3500 // how long a silence must last before Donna takes her turn

// The most natural voice this device offers.
const PREFERRED = [/natural/i, /\((premium|enhanced)\)/i, /^Google US English/, /^(Ava|Zoe|Samantha|Serena|Karen|Moira)/, /^Google UK English Female/, /Aria|Jenny/]
function bestVoice() {
  const english = window.speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang))
  for (const wanted of PREFERRED) {
    const found = english.find((v) => wanted.test(v.name))
    if (found) return found
  }
  return english[0]
}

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
    const parts = chunks(speakable(text).slice(0, 1800))
    if (!parts.length) return
    const voice = bestVoice()
    setSpeaking(true)
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part)
      if (voice) u.voice = voice
      u.rate = 1
      u.pitch = 1.02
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

  // Listens for a whole turn: through pauses, until the silence is long enough or finishListening is called.
  // onKeep receives the words if the microphone fails part way, so nothing is lost or sent half finished.
  function listen(onDone, onKeep) {
    if (!Recognition || mic.current) return
    stopSpeaking()
    const end = () => { mic.current = null; setListening(false); setHeard('') }
    setProblem(''); setHeard(''); setListening(true)
    try {
      mic.current = createListener(Recognition, {
        wait: WAIT,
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

  return { voiceOn, toggleVoice, speak, stopSpeaking, speaking, listen, finishListening, cancelListening, listening, heard, problem, pulse, canListen: !!Recognition, canSpeak }
}
