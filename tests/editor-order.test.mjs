import test from 'node:test'
import assert from 'node:assert/strict'
import { createOrderQueue, restoreOrder } from '../src/tools/markdown-editor/order.ts'

const make = (...ids) => ids.map(id => ({ id }))
const ids = files => files.map(f => f.id)

test('new files precede a persisted order, deleted ids are ignored', () => {
  const files = make('new', 'a', 'b')
  restoreOrder(files, ['b', 'gone', 'a'])
  assert.deepEqual(ids(files), ['new', 'b', 'a'])
})

test('reorder immediately, serialize writes and keep the last successful order on failure', async () => {
  const files = make('a','b','c')
  const attempts = []
  let notified = 0
  const move = createOrderQueue(() => files, async order => {
    attempts.push(order)
    if (attempts.length > 1) throw Error('quota')
  }, () => notified++)
  move('a', 'c')
  assert.deepEqual(ids(files), ['b','c','a'])
  move('a', 'b')
  const last = move('a', 'c')
  assert.deepEqual(ids(files), ['b','c','a'])
  files.splice(1, 1)
  files.unshift({ id:'new' })
  await last
  assert.deepEqual(ids(files), ['new','b','a'])
  assert.equal(notified, 1)
  assert.equal(attempts.length, 3)
})

test('a failed older write cannot roll back a newer successful drag', async () => {
  const files = make('a','b','c')
  let attempts = 0
  const move = createOrderQueue(() => files, async () => {
    if (++attempts === 1) throw Error('aborted')
  }, () => assert.fail('stale failure'))
  move('a','b')
  await move('c','a')
  assert.deepEqual(ids(files), ['b','c','a'])
  await move('missing','a')
  assert.equal(attempts, 2)
})
