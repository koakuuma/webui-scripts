import { computed, onUnmounted, ref, shallowRef } from 'vue'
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
  const selectedMarks = computed(() => teaching.value ? marks.value : [])
  const timer = ref('')
  const notice = ref('')
  let draft: Note[] = []
  let ticker = 0
  let timeout = 0

  const canShare = computed(() => !recording.value && saved.value.length > 0)
  const status = computed(() => {
    if (recording.value) return timer.value ? '录制中 · ' + timer.value : '等待首音'
    if (notice.value) return notice.value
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
    saved.value = notes
    marks.value = sections
    teaching.value = !!sections.length
    notice.value = ''
  }

  function mark(ms: number) {
    const next = markSection(saved.value, marks.value, ms)
    if (next === marks.value) return
    marks.value = next
    teaching.value = true
  }

  function removeMark(ms: number) {
    marks.value = marks.value.filter(m => m !== ms)
    if (!marks.value.length) teaching.value = false
  }

  function moveMark(at: number, target: number) {
    const index = marks.value.indexOf(at)
    if (index < 0 || !Number.isSafeInteger(target)) return
    const { min, max } = markBounds(saved.value, marks.value, index)
    if (target < min || target > max || target === at) return
    marks.value = marks.value.map(m => m === at ? target : m)
    teaching.value = true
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

  async function copy() {
    if (!canShare.value) return
    const text = formatTake(saved.value, selectedMarks.value, 0)
    try {
      await navigator.clipboard.writeText(text)
      notify(teaching.value ? '已复制教学版' : '已复制原版')
    } catch {
      notify('复制失败，请导出')
    }
  }

  function download() {
    if (!canShare.value) return
    const file = new Blob([formatTake(saved.value, selectedMarks.value, 0)], { type: 'text/plain;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = '卡拉彼丘-Pad-' + (teaching.value ? '教学版-' : '原版-') + Date.now() + '.txt'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }

  onUnmounted(() => {
    clearInterval(ticker)
    clearTimeout(timeout)
  })
  return { recording, saved, marks, teaching, selectedMarks, canShare, status,
    record, toggle, copy, download, loadTake, mark, removeMark, moveMark }
}
