import test from 'node:test'
import assert from 'node:assert/strict'
import { afterTime, formatTake, markBounds, markSection, parseRecording, parseTake } from '../src/tools/calabi-yau-rhythm-pad/pad.ts'
import { splitPhrases, usePractice } from '../src/tools/calabi-yau-rhythm-pad/usePractice.ts'

const notes = parseTake('[0]1 [100]2 [0]（高）1 [1100]3 [200]4 [100]5')

test('both share formats start with the WebUI link and four lines of recording details', () => {
  const header = [
    '# 卡拉彼丘 Pad 琴 · https://koakuuma.github.io/webui-scripts/calabi-yau-rhythm-pad/',
    '# 6 音 · 1500 ms',
    '# 方括号内是距上一音的毫秒数，首音从零开始',
    '# （低）1–8 对应 Pad 1–8，（高）1–8 对应 Pad 9–16',
    ''
  ]
  for (const marks of [[], [205]]) {
    assert.deepEqual(formatTake(notes, marks).split('\n').slice(0, 5), header)
  }
})

test('markers use absolute times and move within a gap without creating empty sections', () => {
  assert.equal(afterTime(notes, 100), 3)
  assert.equal(afterTime(notes, 99), 1)
  let marks = markSection(notes, [], 1300)
  marks = markSection(notes, marks, 180)
  marks = markSection(notes, marks, 105.6)
  assert.deepEqual(marks, [106, 1300])
  assert.equal(markSection(notes, marks, -10), marks)
  assert.equal(markSection(notes, marks, 1500), marks)
  assert.deepEqual(splitPhrases(notes, marks), [[1, 2, 9], [11], [12, 13]])
})

test('drag limits preserve adjacent sections and let a boundary cross notes', () => {
  const marks = [0, 180, 1400]
  assert.deepEqual(markBounds(notes, marks, 0), { min: 0, max: 99 })
  assert.deepEqual(markBounds(notes, marks, 1), { min: 100, max: 1399 })
  assert.deepEqual(markBounds(notes, marks, 2), { min: 1200, max: 1499 })
  for (const ms of [100, 1199, 1200, 1399]) {
    const moved = [0, ms, 1400]
    assert.deepEqual(parseRecording(formatTake(notes, moved)).marks, moved)
    assert.ok(splitPhrases(notes, moved).every(section => section.length > 0))
  }
  assert.deepEqual(markBounds(notes, [180], 0), { min: 0, max: 1499 })
})

test('text and file round trips preserve both versions, including simultaneous notes and leading silence', () => {
  const marks = [0, 205, 1400]
  const teaching = formatTake(notes, marks)
  assert.ok(teaching.includes('|205ms|'))
  for (const text of [teaching, teaching.replaceAll('\n',''), teaching.replaceAll('\n','\r\n')]) {
    assert.deepEqual(parseRecording(text), {notes, marks})
  }
  assert.deepEqual(parseRecording(formatTake(notes)), {notes, marks: []})
  const delayed = parseTake('[200]8 [0]（高）1 [400]2')
  assert.deepEqual(parseRecording(formatTake(delayed, [250], 0)), {notes: delayed, marks:[250]})
})

test('broken markers cannot silently produce an incorrect lesson', () => {
  for (const text of ['[0]1 |150ms| [100]2','[0]1 |12ms|','[30]1 |20ms| [200]2','[0]1 |0ms| [0]2', '[0]1 |oops| [30]2']) {
    assert.throws(() => parseRecording(text))
  }
})

test('manual boundaries override automatic pauses and the eight-note limit in practice', () => {
  const song = parseTake('[0]1 [1200]2 [110]3 [100]4 [90]5 [110]6 [100]7 [99]8 [90]1 [100]2')
  const session = usePractice(() => {}, () => {})
  session.begin(song, [1900])
  assert.deepEqual(session.phrases.value, [[1,2,3,4,5,6,7,8,1], [2]])
  session.begin(song)
  assert.deepEqual(session.phrases.value, [[1],[2,3,4,5,6,7,8,1],[2]])
})
