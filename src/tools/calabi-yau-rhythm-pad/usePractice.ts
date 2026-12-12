import { computed, ref, shallowRef } from 'vue'
import type { Note } from './pad'

export const beatMs = 60000 / 80
const example = [[1, 2, 3], [4, 5, 6], [8, 9, 11], [16, 13, 9, 5]]

// Estimate the fast part of the recording without letting long breaks skew it.
// Ignore the lead-in. Simultaneous notes keep their recorded order.
export function splitPhrases(notes: Note[], marks: number[] = []): number[][] {
  if (marks.length) {
    const sections: number[][] = [[]]
    for (const note of notes) {
      if (note.at > marks[sections.length - 1]) sections.push([])
      sections[sections.length - 1].push(note.id)
    }
    return sections
  }
  const gaps = notes.slice(1).map((note, i) => note.at - notes[i].at)
  // Near-simultaneous strikes belong to the phrase, but do not set its tempo.
  const sorted = gaps.filter(ms => ms >= 45).sort((a, b) => a - b)
  const short = sorted[Math.floor((sorted.length - 1) / 4)] ?? 0
  const boundary = Math.min(900, Math.max(200, 1.9 * short))
  const groups: number[][] = []
  for (const [i, note] of notes.entries()) {
    const last = groups[groups.length - 1]
    if (!last || last.length === 8 || gaps[i - 1] >= boundary) groups.push([note.id])
    else last.push(note.id)
  }
  return groups
}

export type Demonstration = {
  pulseMs: number
  finishAt: number
  onNote: () => void
  onFinish: () => void
}

export function usePractice(play: (notes: Note[], demo: Demonstration) => void, stop: () => void) {
  const phrases = shallowRef<number[][]>([])
  const section = ref(0)
  const preceding = ref(0)
  const position = ref(0)
  const phase = ref<'idle' | 'watch' | 'repeat' | 'rest' | 'paused'>('idle')
  const missed = ref(false)
  const demo = ref(false)
  const learning = computed(() => phase.value !== 'idle')
  const phrase = computed(() => phrases.value[section.value] ?? [])
  const beat = computed(() => (preceding.value + Math.max(0, position.value - 1)) % 32)

  function showSection(target = section.value) {
    // Keep the completed section visible and retryable until the next downbeat.
    // Schedule the rest on the same audio clock so stop() also cancels it.
    const advancing = target !== section.value
    const leadIn = advancing ? 2 * beatMs : 360
    phase.value = advancing ? 'rest' : 'watch'
    if (!advancing) position.value = 0
    missed.value = false
    const notes = phrases.value[target].map((id, i) => ({ id, at: leadIn + i * beatMs }))
    play(notes, {
      pulseMs: beatMs * 0.66,
      finishAt: notes[notes.length - 1].at + beatMs,
      onNote() {
        if (phase.value === 'rest') {
          preceding.value += phrase.value.length
          section.value = target
          position.value = 0
          phase.value = 'watch'
        }
        position.value++
      },
      onFinish() {
        position.value = 0
        phase.value = 'repeat'
      }
    })
  }

  function begin(notes: Note[], marks: number[] = []) {
    demo.value = !notes.length
    phrases.value = demo.value ? example : splitPhrases(notes, marks)
    section.value = 0
    preceding.value = 0
    showSection()
  }

  function replay() {
    if (!learning.value) return
    stop()
    showSection()
  }

  function pauseDemo() {
    if (phase.value !== 'watch' && phase.value !== 'rest') return
    stop()
    phase.value = 'paused'
  }

  function end() {
    stop()
    phase.value = 'idle'
    phrases.value = []
  }

  function attempt(id: number) {
    if (phase.value !== 'repeat') return
    missed.value = id !== phrase.value[position.value]
    if (missed.value) {
      position.value = 0
      return
    }
    position.value++
    if (position.value < phrase.value.length) return
    if (section.value + 1 === phrases.value.length) {
      phase.value = 'idle'
      return
    }
    showSection(section.value + 1)
  }

  return { phrases, phrase, section, position, phase, beat, learning, missed, demo,
    begin, end, attempt, replay, pauseDemo }
}
