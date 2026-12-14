import { computed, onUnmounted, ref, shallowReactive, shallowRef } from 'vue'
import { duration, formatTake, markBounds, markSection, type Note } from './pad'

export function clock(ms: number) {
  const min = Math.floor(ms / 60000)
  const sec = Math.floor(ms / 1000) % 60
  return String(min).padStart(2, '0') + ':' + String(sec).padStart(2, '0')
}

export function useRecording() {
  const recording = ref(false)
  const saved = shallowRef<Note[]>([])
  const marks = shallowRef<number[]>([])
  const teaching = ref(false)
  const history = shallowReactive<{ marks: number[], teaching: boolean }[]>([])
  const canUndo = computed(() => history.length > 0)
  const timer = ref('')
  const notice = ref('')
  let draft: Note[] = []
  let ticker = 0
  let timeout = 0

  const canShare = computed(() => !recording.value && saved.value.length > 0)
  const status = computed(() => {
    if (recording.value) return timer.value ? '录制中 · ' + timer.value : '等待首音'
    if (!saved.value.length) return '自由演奏'
    const ms = duration(saved.value)
    return saved.value.length + ' 音 · ' + clock(ms) + '.' + String(ms % 1000).padStart(3, '0')
  })

  function notify(text: string) {
    clearTimeout(timeout)
    notice.value = text
    timeout = window.setTimeout(() => { notice.value = '' }, 2200)
  }

  function loadTake(notes: Note[], sections: number[] = []) {
    history.length = 0
    saved.value = notes
    marks.value = sections
    teaching.value = false
    notice.value = ''
  }

  // Marker edits replace the array. Keep its previous reference once per
  // committed change, never for drag previews, taps or cursor movements.
  function editMarks(next: number[]) {
    if (next.length === marks.value.length && next.every((ms, i) => ms === marks.value[i])) return
    history.push({ marks: marks.value, teaching: teaching.value })
    if (history.length > 100) history.shift()
    marks.value = next
    if (!next.length) teaching.value = false
    notice.value = ''
  }

  function undoMark() {
    const previous = history.pop()
    if (!previous) return
    marks.value = previous.marks
    teaching.value = previous.teaching
    notify('已撤销标记操作')
  }

  function mark(ms: number) {
    editMarks(markSection(saved.value, marks.value, ms))
  }

  function removeMark(ms: number) {
    const next = marks.value.filter(m => m !== ms)
    editMarks(next)
  }

  function moveMark(at: number, target: number) {
    const index = marks.value.indexOf(at)
    if (index < 0 || !Number.isSafeInteger(target)) return
    const { min, max } = markBounds(saved.value, marks.value, index)
    if (target < min || target > max || target === at) return
    editMarks(marks.value.map(m => m === at ? target : m))
  }

  function record(id: number, now: number) {
    if (!recording.value) return
    if (!draft.length) {
      timer.value = clock(0)
      ticker = window.setInterval(() => { timer.value = clock(performance.now() - now) }, 250)
    }
    draft.push({ id, at: now })
  }

  function toggle() {
    if (!recording.value) {
      notice.value = ''
      draft = []
      recording.value = true
      return
    }
    clearInterval(ticker)
    timer.value = ''
    recording.value = false
    if (draft.length) loadTake(draft.map(({ id, at }) => ({ id, at: Math.round(at - draft[0].at) })))
    else notify('未录到音符')
  }

  async function copy(withMarks = true) {
    if (!canShare.value) return
    const sections = withMarks ? marks.value : []
    const text = formatTake(saved.value, sections, 0)
    try {
      await navigator.clipboard.writeText(text)
      notify(sections.length ? '已复制带标记琴谱' : '已复制琴谱')
    } catch {
      return text
    }
  }

  onUnmounted(() => {
    clearInterval(ticker)
    clearTimeout(timeout)
  })
  return { recording, saved, marks, teaching, canShare, status, notice,
    record, toggle, copy, loadTake, mark, removeMark, moveMark, canUndo, undoMark }
}
