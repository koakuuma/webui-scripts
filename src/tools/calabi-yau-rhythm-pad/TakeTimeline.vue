<template>
  <section class="timeline" aria-label="录音时间轴">
    <div class="transport">
      <button class="listen" :title="playLabel" :aria-label="playLabel" :disabled="!canPlay" @click="emit('play')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path v-if="playing && !paused" d="M6 5h4v14H6zm8 0h4v14h-4z"/>
          <path v-else d="M7 4l13 8-13 8z"/>
        </svg>
      </button>
      <button class="rewind" title="回到开头" aria-label="回到开头" @click="seek(0)">
        <svg viewBox="0 0 24 24"><path d="M5 5v14m14-14L8 12l11 7z"/></svg>
      </button>
      <time>{{ stamp(cursor) }} <small>/ {{ stamp(total) }}</small></time>
      <button class="undo" :disabled="!canUndo && !movingFlag" @click="undo"
        aria-label="撤销标记操作" aria-keyshortcuts="Control+Z Meta+Z" title="撤销标记操作 (Ctrl+Z / ⌘Z)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 10l6 6M3 10h12a5 5 0 0 1 0 10h-3"/></svg>
        <span>撤销</span>
      </button>
      <button class="mark" :disabled="!canMark" title="在中线处结束本节 (M)"
        @pointerdown.prevent="pressMark" @click="!$event.detail && emit('mark')">
        <svg viewBox="0 0 24 24"><path d="M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0"/></svg>
        标记
      </button>
      <button class="replace" :disabled="playing" title="导入其他录音" aria-label="导入其他录音" @click="emit('replace')">
        <svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>
      </button>
    </div>

    <div class="strip" :class="{ dragging: drag }"
      @pointerdown.prevent="startDrag" @pointermove="moveDrag" @pointerup="endDrag"
      @pointercancel="drag = null" @lostpointercapture="drag = null" @contextmenu.prevent>
      <div class="rail" :style="{ transform: 'translateX(' + ((origin - cursor) * scale) + 'px)' }">
        <i v-for="tick in ticks" :key="tick" class="tick" :style="place(tick)" aria-hidden="true">
          {{ clock(tick) }}{{ tick % 1000 ? '.5' : '' }}
        </i>
        <div v-for="n in visible" :key="n.at" class="note" :data-at="n.at" :style="place(n.at)"
          :class="{ high: n.high, near: n.crowded, current: Math.abs(cursor - n.at) < 45 }">
          <i :style="{ height: (8 + n.pitch) + 'px' }"></i>
          <b>{{ n.label }}</b>
        </div>
        <button v-for="{ at, index } in flags" :key="'flag'+at" class="flag" tabindex="-1"
          :style="place(index === selected ? shownTime : at)" :data-flag="index"
          :class="{ selected: index === selected }" :aria-label="'编辑第 ' + (index + 1) + ' 个分节点'"
          title="拖动调整分节点，点击定位" @click="!$event.detail && select(index)">
          <span>{{ index + 1 }}</span>
        </button>
      </div>
      <div class="needle"></div>
    </div>
    <div class="overview">
      <input type="range" aria-label="播放位置" :aria-valuetext="stamp(cursor)" min="0"
        :max="total" :value="cursor" :disabled="!total" @input="seek(Number(($event.target as HTMLInputElement).value))">
      <i v-for="(m,i) in marks" :key="m" :style="{ left: (100 * (i === selected ? shownTime : m) / total) + '%' }"></i>
    </div>
    <div v-if="bounds" class="mark-editor" role="group" aria-label="调整分节点"
      @keydown.left.prevent="nudge(-1)" @keydown.right.prevent="nudge(1)" @keydown.delete.prevent="remove(active)">
      <button class="locate" title="定位到选中标记，方向键微调 1 毫秒" @click="select(selected)">
        <b>{{ selected + 1 }}</b>{{ stamp(shownTime) }}
      </button>
      <button class="earlier" aria-label="提前 10 毫秒" :disabled="active <= bounds.min" @click="nudge(-10)">−10 ms</button>
      <button class="later" aria-label="推迟 10 毫秒" :disabled="active >= bounds.max" @click="nudge(10)">+10 ms</button>
      <button class="align" :disabled="cursor < bounds.min || cursor > bounds.max || cursor === active"
        title="将选中标记移至中线" @click="adjust(cursor)">移至中线</button>
      <button class="delete" :aria-label="'删除选中标记 ' + (selected + 1)" @click="remove(active)">删除</button>
    </div>
    <div v-if="marks.length" class="versions">
      <div class="switch" role="group" aria-label="选择试听、复制和导出的版本">
        <button :aria-pressed="!teaching" title="连续播放，复制或导出无标记原版" @click="choose(false)">原版 · 连播</button>
        <button :aria-pressed="teaching" title="逐节播放，复制或导出带标记教学版" @click="choose(true)">教学版 · {{ marks.length + 1 }} 节</button>
      </div>
      <button class="manage" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? '收起' : '分节点' }} {{ marks.length }}
        <svg viewBox="0 0 24 24"><path :d="expanded ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'"/></svg>
      </button>
    </div>
    <div v-else class="help">{{ total > notes[0].at ? '拖动定位 · 边听边标记每节结尾' : '录制更多音符后即可分节' }}</div>
    <div v-if="expanded && marks.length" class="markers">
      <div v-for="(m,i) in marks" :key="m" :class="{ selected: i === selected }">
        <button @click="select(i)">第 {{ i+1 }} 节末　{{ stamp(m) }}</button>
        <button :aria-label="'删除第 ' + (i+1) + ' 个分节点'" @click="remove(m)">删除</button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { afterTime, markBounds, type Note } from './pad'
import { clock } from './useRecording'

const props = defineProps<{
  notes: Note[], marks: number[], cursor: number, teaching: boolean,
  playing: boolean, paused: boolean, canPlay: boolean, playLabel: string, canUndo: boolean
}>()
const emit = defineEmits<{
  play: [], seek: [ms: number], mark: [], remove: [ms: number], replace: [], version: [teaching: boolean]
  adjust: [at: number, target: number], undo: []
}>()
const expanded = ref(false)
const selected = ref(0)
const active = computed(() => props.marks[selected.value])
const bounds = computed(() => active.value === undefined ? null : markBounds(props.notes, props.marks, selected.value))
const shownTime = computed(() => drag.value?.preview ?? active.value)
watch(() => props.marks, (marks, old) => {
  drag.value = null
  const previous = new Set(old)
  const added = marks.findIndex(m => !previous.has(m))
  const kept = marks.indexOf(old[selected.value])
  selected.value = added >= 0 ? added : kept >= 0 ? kept : Math.max(0, Math.min(selected.value, marks.length - 1))
})
const total = computed(() => props.notes[props.notes.length - 1].at)
const canMark = computed(() => props.cursor >= props.notes[0].at && props.cursor < total.value)
const stamp = (ms: number) => clock(ms) + '.' + String(ms % 1000).padStart(3, '0')

function seek(ms: number) {
  emit('seek', Math.round(Math.max(0, Math.min(total.value, ms))))
}

function choose(teaching: boolean) {
  if (props.teaching !== teaching) emit('version', teaching)
}

function select(index: number) {
  selected.value = index
  seek(props.marks[index])
}

function clampMark(ms: number) {
  const { min, max } = bounds.value!
  return Math.max(min, Math.min(max, Math.round(ms)))
}

function adjust(ms: number) {
  emit('adjust', active.value, ms)
}

function nudge(delta: number) {
  const target = clampMark(active.value + delta)
  adjust(target)
  seek(target)
}

function remove(ms: number) {
  if (props.marks.length === 1) expanded.value = false
  emit('remove', ms)
}

function pressMark(event: PointerEvent) {
  if (event.button === 0) emit('mark')
}

// Render a moving window, not thousands of offscreen notes on every frame.
const scale = 0.22
const origin = computed(() => Math.floor(props.cursor / 1000) * 1000)
const place = (at: number) => ({ left: (at - origin.value) * scale + 'px' })
const ticks = computed(() => Array.from({ length: 11 }, (_, i) => origin.value + (i - 4) * 500)
  .filter(at => at >= 0 && at <= total.value))
const flags = computed(() => props.marks.map((at, index) => ({ at, index }))
  .filter(m => m.at >= origin.value - 2000 && m.at <= origin.value + 3000))
const visible = computed(() => {
  const notes = props.notes
  const start = afterTime(notes, origin.value - 2001)
  const end = afterTime(notes, origin.value + 3000)
  const groups: { at: number, pitch: number, label: string, high: boolean, crowded: boolean }[] = []
  for (let i = start; i < end; i++) {
    const { id, at } = notes[i]
    const last = groups[groups.length - 1]
    if (last && last.at === at) last.label += '·' + id
    else groups.push({ at, pitch: id, label: String(id), high: false, crowded: false })
  }
  // Stagger rapid pairs without changing their time coordinates.
  for (let i = 1; i < groups.length; i++) {
    const prev = groups[i - 1], next = groups[i]
    const spacing = 5 + (prev.label.length + next.label.length) * 4
    if ((next.at - prev.at) * scale < spacing) {
      next.high = !prev.high
      prev.crowded = next.crowded = true
    }
  }
  return groups
})

const drag = ref<{ pointer: number, x: number, at: number, tap: number, moved: boolean, preview?: number } | null>(null)
const movingFlag = computed(() => drag.value?.preview !== undefined && drag.value.moved)

function undo() {
  if (movingFlag.value) {
    drag.value = null
    return
  }
  if (props.canUndo) emit('undo')
}

function undoShortcut(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey || !(e.ctrlKey || e.metaKey)) return
  if (e.key.toLowerCase() !== 'z' && e.code !== 'KeyZ') return
  if (e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.matches('textarea, input:not([type="range"])'))) return
  if (!movingFlag.value && !props.canUndo) return
  e.preventDefault()
  if (!e.repeat) undo()
}

onMounted(() => window.addEventListener('keydown', undoShortcut))
onUnmounted(() => window.removeEventListener('keydown', undoShortcut))

function startDrag(e: PointerEvent) {
  if (e.button !== 0 || drag.value) return
  const strip = e.currentTarget as HTMLElement
  const rect = strip.getBoundingClientRect()
  const element = e.target as HTMLElement
  const flag = element.closest<HTMLElement>('[data-flag]')
  if (flag) selected.value = Number(flag.dataset.flag)
  const target = element.closest<HTMLElement>('[data-at]')
  const tap = target ? Number(target.dataset.at) : props.cursor + (e.clientX - rect.left - rect.width / 2) / scale
  drag.value = { pointer: e.pointerId, x: e.clientX, at: props.cursor, tap, moved: false,
    preview: flag ? active.value : undefined }
  strip.setPointerCapture(e.pointerId)
  if (props.playing) seek(props.cursor)
}

function moveDrag(e: PointerEvent) {
  const d = drag.value
  if (!d || d.pointer !== e.pointerId) return
  const distance = d.x - e.clientX
  if (!d.moved && Math.abs(distance) < 3) return
  d.moved = true
  if (d.preview !== undefined) d.preview = clampMark(active.value - distance / scale)
  else seek(d.at + distance / scale)
}

function endDrag(e: PointerEvent) {
  const d = drag.value
  if (!d || d.pointer !== e.pointerId) return
  if (d.preview !== undefined) {
    if (d.moved) adjust(d.preview)
    else select(selected.value)
  } else if (!d.moved) seek(d.tap)
  drag.value = null
}
</script>
