import test from 'node:test'
import assert from 'node:assert/strict'
import { beatMs, splitPhrases, usePractice } from '../src/tools/calabi-yau-rhythm-pad/usePractice.ts'
import { parseTake } from '../src/tools/calabi-yau-rhythm-pad/pad.ts'

const song = parseTake('[0]1 [110]2 [140]3 [570]4 [115]5 [109]6')

function lesson() {
  const runs = []
  const session = usePractice((notes, options) => runs.push({ notes, options }), () => {})
  const finish = () => {
    const { notes, options } = runs.at(-1)
    for (const note of notes) options.onNote(note)
    options.onFinish()
  }
  return { ...session, runs, finish }
}

test('long gaps separate phrases at different tempos without dropping notes', () => {
  for (const scale of [0.4, 1, 2, 3]) {
    assert.deepEqual(splitPhrases(song.map(n => ({id:n.id, at:n.at * scale}))), [[1,2,3], [4,5,6]])
  }
  assert.deepEqual(splitPhrases(parseTake('[400]8 [0]（高）1 [450]8 [900]4')), [[8,9,16],[12]])
  assert.deepEqual(splitPhrases(parseTake('[0]1 [225]1 [3]2')), [[1,1,2]])
  assert.deepEqual(splitPhrases(parseTake('[0]1')), [[1]])
  assert.deepEqual(splitPhrases([]), [])
  const long = Array.from({length:34}, (_,i) => ({id:i%16+1, at:i*200}))
  assert.deepEqual(splitPhrases(long).map(p => p.length), [8,8,8,8,2])
  assert.deepEqual(splitPhrases(long).flat(), long.map(n => n.id))
})

test('watch 123, repeat it, then watch 456. Only a correct whole phrase advances', () => {
  const s = lesson()
  s.begin(song)
  assert.equal(s.phase.value, 'watch')
  assert.deepEqual(s.runs[0].notes.map(n => n.id), [1,2,3])
  assert.equal(s.runs[0].notes[1].at - s.runs[0].notes[0].at, beatMs)
  assert.ok(s.runs[0].options.pulseMs < beatMs)
  s.attempt(1)
  assert.equal(s.position.value, 0)
  s.finish()
  assert.equal(s.phase.value, 'repeat')
  s.attempt(1)
  s.attempt(4)
  assert.equal(s.position.value, 0)
  assert.equal(s.missed.value, true)
  assert.equal(s.runs.length, 1)
  ;[1, 2, 3].forEach(s.attempt)
  assert.equal(s.phase.value, 'rest')
  assert.equal(s.section.value, 0)
  s.attempt(4)
  assert.equal(s.position.value, 3)
  assert.equal(s.runs[1].notes[0].at, 2 * beatMs)
  assert.deepEqual(s.runs[1].notes.map(n => n.id), [4,5,6])
  const { options, notes } = s.runs[1]
  options.onNote()
  assert.equal(s.section.value, 1)
  assert.equal(s.phase.value, 'watch')
  assert.equal(s.position.value, 1)
  for (const note of notes.slice(1)) options.onNote(note)
  options.onFinish()
  s.attempt(4)
  s.replay()
  assert.equal(s.position.value, 0)
  assert.equal(s.section.value, 1)
  assert.deepEqual(s.runs[2].notes.map(n => n.id), [4,5,6])
  assert.equal(s.runs[2].notes[0].at, s.runs[0].notes[0].at)
  s.finish()
  ;[4, 5, 6].forEach(s.attempt)
  assert.equal(s.learning.value, false)
  assert.equal(s.runs.length, 3)
})

test('retry and pause during the two-beat rest keep the completed section', () => {
  const s = lesson()
  s.begin(song)
  for (const pause of [false, true]) {
    s.finish()
    ;[1, 2, 3].forEach(s.attempt)
    assert.equal(s.phase.value, 'rest')
    if (pause) {
      s.pauseDemo()
      assert.equal(s.phase.value, 'paused')
    }
    s.replay()
    assert.equal(s.section.value, 0)
    assert.equal(s.position.value, 0)
    assert.deepEqual(s.runs.at(-1).notes, s.runs[0].notes)
  }
})

test('repeats and same-pitch pads require distinct attempts. Pausing keeps the section', () => {
  const s = lesson()
  s.begin(parseTake('[0]8 [220]8 [180]（高）1'))
  s.pauseDemo()
  assert.equal(s.phase.value, 'paused')
  s.replay()
  s.finish()
  s.attempt(8)
  s.attempt(8)
  assert.equal(s.position.value, 2)
  s.attempt(9)
  assert.equal(s.learning.value, false)
  s.begin([])
  assert.ok(s.demo.value)
  s.end()
  s.replay()
  assert.equal(s.learning.value, false)
})

test('the 4 x 8 beat counter wraps after 32 notes without replay moving the beat', () => {
  const s = lesson()
  s.begin(Array.from({length:33}, (_,i) => ({id:1,at:i*200})))
  for (let i=0; i<4; i++) {
    s.finish()
    s.attempt(1)
    assert.equal(s.beat.value, i*8)
    s.replay()
    s.finish()
    for (let j=0; j<8; j++) s.attempt(1)
  }
  assert.equal(s.beat.value, 31)
  s.runs.at(-1).options.onNote()
  assert.equal(s.beat.value, 0)
})
