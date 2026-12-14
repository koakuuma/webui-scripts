// Source filenames in ascending pitch. Pad 8 and 9 share C4 but have separate cooldowns.
const samples = ['1','2','3','4','5','6','7','8','1_up','2_up','3_up','4_up','5_up','6_up','7_up','1_up_up']
const pitches = ['C3','D3','E3','F3','G3','A3','B3','C4','C4','D4','E4','F4','G4','A4','B4','C5']
export const pads = [13,14,15,16, 9,10,11,12, 5,6,7,8, 1,2,3,4].map((id, index) => ({
  id, sample: samples[id - 1], note: pitches[id - 1], key: '1234QWERASDFZXCV'[index],
  degree: id > 8 ? '高' + (id - 8) : '低' + id
}))

export const sampleInterval = 1000 / 10
const cooldown = 180

// Share each pad's cooldown across mouse, touch and keyboard. Misses never queue.
export function createTrigger(play: (id: number, at: number) => boolean) {
  const readyAt = new Map<number, number>()
  return (id: number, now: number) => {
    if (now < (readyAt.get(id) ?? 0) || !play(id, now)) return false
    readyAt.set(id, now + cooldown)
    return true
  }
}

export type Note = { id: number, at: number }

// The boundary belongs to the last note already heard, including all notes
// with the same timestamp. One gap can have at most one section ending.
export function afterTime(notes: Note[], ms: number) {
  let lo = 0, hi = notes.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (notes[mid].at <= ms) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function markSection(notes: Note[], marks: number[], ms: number) {
  const time = Math.round(ms)
  const index = afterTime(notes, time)
  if (!index || index === notes.length) return marks
  const other = marks.filter(m => afterTime(notes, m) !== index)
  return [...other, time].sort((a, b) => a - b)
}

// Leave at least one note in each adjacent section. Equal timestamps stay together.
export function markBounds(notes: Note[], marks: number[], index: number) {
  const first = index === 0 ? 0 : afterTime(notes, marks[index - 1])
  const last = index === marks.length - 1 ? notes.length - 1 : afterTime(notes, marks[index + 1]) - 1
  return { min: notes[first].at, max: notes[last].at - 1 }
}

export function parseTake(text: string): Note[] {
  return parseRecording(text).notes
}

// Single-line inputs strip newlines, so a pasted export may have its entire
// comment header joined to the first note. Keep the timing tokens intact.
export function parseRecording(text: string) {
  const source = text.normalize('NFKC').trim()
    .replace(/^#[^[]*/, '')
    .trim()
  const token = /\[\s*(\d+)\s*\]\s*(?:\(\s*([低高])\s*\))?\s*([1-8])\s*(?:\|(\d+)ms\|\s*)?/y
  const notes: Note[] = []
  const marks: number[] = []
  let offset = 0
  let at = 0
  while (token.lastIndex < source.length) {
    const match = token.exec(source)
    if (!match) throw new Error('请使用带毫秒间隔的录制文本')
    if (match[2]) offset = match[2] === '高' ? 8 : 0
    at += Number(match[1])
    if (!Number.isSafeInteger(at)) throw new Error('音符间隔过长')
    if (marks.length && marks[marks.length - 1] >= at) throw new Error('分节标记必须早于下一音')
    notes.push({ id: offset + Number(match[3]), at })
    if (match[4] !== undefined) {
      const end = Number(match[4])
      if (!Number.isSafeInteger(end) || end < at || token.lastIndex === source.length) {
        throw new Error('请在两个音之间标记分节')
      }
      marks.push(end)
    }
  }
  if (!notes.length) throw new Error('未找到录制内容')
  return { notes, marks }
}

export function duration(notes: Note[]) {
  return notes.length ? Math.round(notes[notes.length - 1].at - notes[0].at) : 0
}

export function formatTake(notes: Note[], marks: number[] = [], start = notes[0]?.at) {
  if (!notes.length) return ''
  const lines = [
    '# 卡拉彼丘 Pad 琴 · https://koakuuma.github.io/webui-scripts/calabi-yau-rhythm-pad/',
    '# ' + notes.length + ' 音 · ' + duration(notes) + ' ms',
    '# 方括号内是距上一音的毫秒数，首音从零开始',
    '# （低）1–8 对应 Pad 1–8，（高）1–8 对应 Pad 9–16',
    ''
  ]
  let previous = 0
  let boundary = 0
  let row: string[] = []
  for (const [index, note] of notes.entries()) {
    // Round positions, not individual intervals, to prevent drift in long takes.
    const position = Math.round(note.at - start)
    const high = note.id > 8
    const change = !row.length || high !== (notes[index - 1].id > 8)
    const mark = change ? (high ? '（高）' : '（低）') : ''
    row.push('[' + (position - previous) + ']' + mark + (high ? note.id - 8 : note.id))
    previous = position
    const end = marks[boundary]
    const split = end !== undefined && end < Math.round(notes[index + 1]?.at - start)
    if (split) {
      if (end < position) throw new Error('分节时间无效')
      row.push('|' + end + 'ms|')
      boundary++
    }
    if (split || row.length === 8) {
      lines.push(row.join(' '))
      row = []
    }
  }
  if (boundary !== marks.length) throw new Error('分节时间无效')
  if (row.length) lines.push(row.join(' '))
  return lines.join('\n')
}
