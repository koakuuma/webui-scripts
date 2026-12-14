import { onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { afterTime, createTrigger, pads, type Note } from './pad'
import type { Demonstration } from './usePractice'

type Sample = { buffer: AudioBuffer, offset: number }

export function useInstrument() {
  const volume = ref(75)
  const loaded = ref(0)
  const error = ref(false)
  const lit = reactive(new Set<number>())
  const recent = ref<{ id: number, serial: number }[]>([])
  let serial = 0
  const timers = new Map<number, number>()
  const samples = new Map<number, Sample>()
  const pending = new Set<number>()
  const sources = new Set<AudioBufferSourceNode>()
  const playing = ref(false)
  const paused = ref(false)
  const cursor = ref(0)
  let start = 0
  let frame = 0
  let toggleTransport: (() => void) | undefined
  let audio: AudioContext
  let output: GainNode

  async function load(pad: typeof pads[number]) {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}audio/pad/${pad.sample}.wav`)
      if (!response.ok) throw new Error(response.statusText)
      const buffer = await audio.decodeAudioData(await response.arrayBuffer())
      // Skip initial silence on the decoded waveform, retaining 2 ms before the attack.
      const start = buffer.getChannelData(0).findIndex(sample => Math.abs(sample) >= 0.015)
      samples.set(pad.id, { buffer, offset: Math.max(0, start / buffer.sampleRate - 0.002) })
      loaded.value++
    } catch {
      error.value = true
    } finally {
      pending.delete(pad.id)
    }
  }

  function retry() {
    error.value = false
    for (const pad of pads) {
      if (!samples.has(pad.id) && !pending.has(pad.id)) {
        pending.add(pad.id)
        void load(pad)
      }
    }
  }

  function unlock() {
    if (audio.state !== 'running') void audio.resume().catch(() => { error.value = true })
  }

  function flash(id: number, pulseMs = 175) {
    recent.value = [...recent.value.slice(-4), { id, serial: ++serial }]
    lit.add(id)
    clearTimeout(timers.get(id))
    timers.set(id, window.setTimeout(() => lit.delete(id), pulseMs))
  }

  function schedule(id: number, when: number) {
    const sample = samples.get(id)
    if (!sample || audio.state === 'closed') return false
    const source = audio.createBufferSource()
    source.buffer = sample.buffer
    source.connect(output)
    source.onended = () => sources.delete(source)
    sources.add(source)
    source.start(when, sample.offset)
    return true
  }

  function sound(id: number) {
    if (playing.value && !paused.value) return false
    unlock()
    if (!schedule(id, 0)) return false
    flash(id)
    return true
  }

  function togglePause() {
    toggleTransport?.()
  }

  function silence() {
    timers.forEach(timer => clearTimeout(timer))
    timers.clear()
    lit.clear()
    for (const source of sources) source.stop()
    sources.clear()
  }

  function stop() {
    recent.value = []
    playing.value = false
    cancelAnimationFrame(frame)
    toggleTransport = undefined
    silence()
    paused.value = false
  }

  function seek(ms: number) {
    if (playing.value) stop()
    recent.value = []
    cursor.value = Math.round(ms)
  }

  // Use the audio clock at the instant of a tap, not the last display frame.
  function currentTime() {
    return playing.value && !paused.value
      ? Math.max(cursor.value, Math.round((audio.currentTime - start) * 1000))
      : cursor.value
  }

  function play(notes: Note[], demo?: Demonstration, through?: number) {
    if (playing.value || !demo) stop()
    unlock()
    playing.value = true
    const from = demo ? 0 : cursor.value
    start = audio.currentTime + 0.025 - from / 1000
    let next = afterTime(notes, from - 1)
    const limit = through === undefined ? notes.length : afterTime(notes, through)
    const last = notes[notes.length - 1].at
    const queued: Note[] = []
    let lastFlash = -1
    // Evaluate cooldown on the recording's timeline, independent of screen refresh.
    const trigger = createTrigger((id, at) => schedule(id, start + at / 1000))
    function tick() {
      const elapsed = (audio.currentTime - start) * 1000
      if (!demo) cursor.value = Math.min(last, Math.max(from, Math.round(elapsed)))
      // Schedule a short window ahead on the audio clock so frame jitter and
      // simultaneous notes do not change the intervals between samples.
      while (next < limit && notes[next].at <= elapsed + 120) {
        const note = notes[next]
        if (trigger(note.id, note.at)) queued.push(note)
        next++
      }
      while (queued.length && queued[0].at <= elapsed) {
        // Keep simultaneous notes together, but don't let the previous beat mask the next one.
        if (demo || queued[0].at !== lastFlash) lit.clear()
        lastFlash = queued[0].at
        if (demo) demo.onNote()
        flash(queued.shift()!.id, demo?.pulseMs)
      }
      if (demo && elapsed >= demo.finishAt) {
        lit.clear()
        playing.value = false
        demo.onFinish()
        return
      }
      if (!demo && (through !== undefined ? elapsed >= through : next === limit && !queued.length && !sources.size)) {
        // A note exactly on the boundary was just played. Resume after it.
        cursor.value = through === undefined ? 0 : through + 1
        playing.value = false
        toggleTransport = undefined
        return
      }
      frame = requestAnimationFrame(tick)
    }
    // Pause only the score. The audio context stays available for live pads.
    let frozenAt = 0
    toggleTransport = demo ? undefined : () => {
      silence()
      if (!paused.value) {
        cancelAnimationFrame(frame)
        frozenAt = audio.currentTime - start
        while (queued.length && queued[0].at / 1000 <= frozenAt) queued.shift()
        cursor.value = Math.min(last, Math.max(from, Math.round(frozenAt * 1000)))
        paused.value = true
        return
      }
      unlock()
      paused.value = false
      start = audio.currentTime + 0.025 - frozenAt
      // The lookahead queue already passed the cooldown check. Restore only
      // attacks that hadn't sounded at the pause, without triggering them twice.
      for (const note of queued) schedule(note.id, start + note.at / 1000)
      tick()
    }
    tick()
  }

  function setVolume() { output.gain.value = volume.value / 150 }
  watch(volume, setVolume)
  onMounted(() => {
    audio = new AudioContext({ latencyHint: 'interactive' })
    output = audio.createGain()
    output.connect(audio.destination)
    setVolume()
    retry()
  })
  onUnmounted(() => {
    stop()
    void audio.close()
  })
  return { volume, loaded, error, retry, sound, lit, recent, unlock, playing, paused, play, togglePause, stop,
    cursor, currentTime, seek }
}
