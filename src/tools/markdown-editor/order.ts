export function restoreOrder<T extends { id: string }>(files: T[], ids: string[]) {
  const rank = new Map(ids.map((id, i) => [id, i]))
  // New documents keep their relative order above the last saved list.
  files.sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1))
}

// Persist IDs only, so ordering cannot overwrite an edit or resurrect a deleted file.
export function createOrderQueue<T extends { id: string }>(
  items: () => T[],
  save: (ids: string[]) => Promise<void>,
  onFailure: () => void
) {
  let committed: string[] | undefined
  let revision = 0
  let pending = Promise.resolve()
  return (source: string, target: string) => {
    const files = items()
    const a = files.findIndex(f => f.id === source)
    const b = files.findIndex(f => f.id === target)
    if (a < 0 || b < 0 || a === b) return pending
    committed ??= files.map(f => f.id)
    const id = ++revision
    const [item] = files.splice(a, 1)
    files.splice(b, 0, item)
    const order = files.map(f => f.id)
    pending = pending.then(async () => {
      try {
        await save(order)
        committed = order
      } catch {
        if (revision === id) {
          restoreOrder(items(), committed!)
          onFailure()
        }
      }
    })
    return pending
  }
}
