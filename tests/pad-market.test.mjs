import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createTrigger, parseRecording } from '../src/tools/calabi-yau-rhythm-pad/pad.ts'

const directory = new URL('../src/tools/calabi-yau-rhythm-pad/scores/', import.meta.url)
const scores = readdirSync(directory).filter(name => name.endsWith('.txt'))

test('the market contains playable TXT scores without cooldown drops', async t => {
  assert.ok(scores.length)
  for (const name of scores) {
    await t.test(name, () => {
      const text = readFileSync(new URL(encodeURIComponent(name), directory), 'utf8')
      const { notes } = parseRecording(text)
      const trigger = createTrigger(() => true)
      for (const { id, at } of notes) {
        assert.ok(trigger(id, at), `Pad ${id} still cooling down at ${at} ms`)
      }
    })
  }
})
