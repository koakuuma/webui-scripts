import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrigger, duration, formatTake, pads, parseTake, sampleInterval } from '../src/tools/calabi-yau-rhythm-pad/pad.ts'

test('the WAV names follow the physical layout and both C4 pads stay distinct', () => {
  assert.deepEqual(pads.map(p => p.id), [13,14,15,16, 9,10,11,12, 5,6,7,8, 1,2,3,4])
  assert.deepEqual(pads.map(p => p.sample), ['5_up','6_up','7_up','1_up_up', '1_up','2_up','3_up','4_up', '5','6','7','8', '1','2','3','4'])
  assert.deepEqual(pads.filter(p => p.note === 'C4').map(p => p.degree), ['高1','低8'])
})

test('ten samples a second, no queued hits, cooldown shared only by the same pad', () => {
  const played = []
  const press = createTrigger(id => Boolean(played.push(id)))
  assert.equal(sampleInterval, 100)
  for (let t = 0; t < 1000; t += sampleInterval) press(1, t)
  assert.deepEqual(played, [1,1,1,1,1])
  assert.equal(press(8, 1000), true)
  assert.equal(press(9, 1000), true)
  assert.equal(press(8, 1179), false)
  assert.equal(press(8, 1180), true)
  for (let t = 1200; t < 2200; t++) press(4, t)
  assert.equal(played.filter(n => n === 4).length, 6)
})

test('unavailable samples consume neither cooldown nor a recorded note', () => {
  let ready = false
  const press = createTrigger(() => ready)
  assert.equal(press(1, 0), false)
  ready = true
  assert.equal(press(1, 1), true)
})

test('a take starts at zero, handles simultaneous notes and distinguishes registers', () => {
  assert.equal(formatTake([]), '')
  const notes = [{id:8,at:9000},{id:9,at:9000},{id:16,at:9134},{id:1,at:10250}]
  assert.equal(duration(notes), 1250)
  assert.ok(formatTake(notes).endsWith('[0]（低）8 [0]（高）1 [134]8 [1116]（低）1'))
})

test('millisecond rounding and wrapping preserve the exact total time of a long take', () => {
  const notes = Array.from({length:5000}, (_,i) => ({id:12,at:373.25+i*150.42}))
  const text = formatTake(notes)
  const rows = text.split('\n').filter(line => line.startsWith('['))
  assert.equal(rows.length, 625)
  assert.ok(rows.every(line => /^\[\d+\]（高）4/.test(line)))
  const gaps = Array.from(text.matchAll(/\[(\d+)\]/g), m => Number(m[1]))
  assert.equal(gaps.length, notes.length)
  assert.equal(gaps.reduce((a,b) => a+b), Math.round(4999*150.42))
  assert.deepEqual(parseTake(text), notes.map(n => ({ id: n.id, at: Math.round(n.at - notes[0].at) })))
})

test('import preserves timing, simultaneous notes, all 16 pads and registers across line wraps', () => {
  const notes = pads.map(({id}, i) => ({ id, at: Math.floor(i / 2) * 195 }))
  const text = formatTake(notes)
  assert.deepEqual(parseTake('\uFEFF' + text.replaceAll('\n', '\r\n')), notes)
  assert.deepEqual(parseTake(text.replaceAll('\n', '')), notes)
  assert.deepEqual(parseTake('[0]（低）8 [0](高)1 [210]8\n[30](低)2'), [
    {id:8, at:0}, {id:9, at:0}, {id:16, at:210}, {id:2, at:240}
  ])
})

test('invalid or untimed imports cannot start a partial performance', () => {
  for (const input of ['', '# header', '1234', '[0]1 2', '[3]9', '[-1]1', '[0]1 x [80]2', '[999999999999999999]1']) {
    assert.throws(() => parseTake(input))
  }
})
