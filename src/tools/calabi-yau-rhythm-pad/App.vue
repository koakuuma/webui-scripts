<template>
  <main>
    <section class="studio" :class="{ learning, editing: canShare && !learning }" aria-label="卡拉彼丘 Pad 琴">
      <header>
        <a href="../" aria-label="返回工具箱" data-tip="返回工具箱">
          <svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>
        </a>
        <h1>卡拉彼丘 <span>Pad 琴</span></h1>
        <ThemeButton />
        <button class="about" aria-haspopup="dialog" @click="showPrompt = true; openDialog(credits)">关于</button>
        <div class="readout" role="status">
          <span v-if="error" class="invalid">音色加载失败</span>
          <span v-else-if="loaded < 16">加载音色 <Metric :value="loaded"/>/16</span>
          <span v-else-if="learning" class="step">
            {{ demo ? '示例 · ' : '' }}第 <Metric :value="section + 1"/> / {{ phrases.length }} 节
          </span>
          <span v-else class="status" :class="{ recording, playing: playing && !paused }">
            <Metric :value="readout"/>
          </span>
        </div>
      </header>

      <div v-reveal="learning ? 1 : 0" class="instrument">
        <div class="console">
          <div class="mix">
            <i aria-hidden="true"></i><i aria-hidden="true"></i>
            <input id="volume" type="range" min="0" max="100" v-model.number="volume" aria-label="音量"
              :data-tip="'音量 ' + volume + '%'" aria-keyshortcuts="ArrowUp ArrowDown">
            <output for="volume"><Metric :value="volume"/>%</output>
          </div>
          <div class="monitor">
            <button v-if="error" class="retry" @click="retry">重试加载</button>
            <button v-else-if="!learning && (playing || cursor)" class="stop" aria-label="停止播放" data-tip="停止播放" @click="seek(0)">
              <span><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/></svg></span>
            </button>
            <button v-else class="record" :aria-pressed="recording" :data-tip="recordLabel" :aria-label="recordLabel"
              :disabled="learning || playing || (!recording && loaded < 16)" @click="toggleRecord">
              <span><svg aria-hidden="true" viewBox="0 0 24 24">
                <rect v-if="recording" x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/>
                <g v-else><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5" fill="currentColor"/></g>
              </svg></span>
            </button>
            <button class="copy" :data-tip="copyLabel" :aria-label="copyLabel" :disabled="learning || !canShare" @click="copyScore()">
              <span><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M4.5 16A2.5 2.5 0 0 1 3 13.7V6a3 3 0 0 1 3-3h8a2.5 2.5 0 0 1 2 1.5"/></svg></span>
            </button>
            <button class="learn" :aria-pressed="learning" :disabled="!learning && (recording || loaded < 16)" @click="togglePractice"
              :aria-label="learnLabel" :data-tip="learnLabel">
              <span><svg aria-hidden="true" viewBox="0 0 24 24">
                <path v-if="learning" d="m6 6 12 12M6 18 18 6"/>
                <path v-else d="M2 8.5 12 4l10 4.5L12 13zM6 11v5c3 3 9 3 12 0v-5M22 9v6"/>
              </svg></span>
            </button>
            <button v-if="learning" class="replay" aria-label="重试此节" @click="replaySection">
              <svg viewBox="0 0 24 24"><path d="M3 11a9 9 0 1 1 3 8M3 5v6h6"/></svg><span>重试</span>
            </button>
            <button v-else class="play" :aria-label="playLabel" :data-tip="playLabel" aria-keyshortcuts="Space"
              :disabled="recording || loaded < 16" @click="canShare ? togglePlay() : openImport()">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-if="playing && !paused" d="M6 5h4v14H6zm8 0h4v14h-4z"/>
                <path v-else d="M7 4l13 8-13 8z"/>
              </svg>
              <span>{{ playing && !paused ? '暂停' : '播放' }}</span>
            </button>
          </div>
        </div>
        <div ref="board" class="board" @pointerdown.prevent="press" @pointermove="move"
          @lostpointercapture="release" @pointerup="release" @pointercancel="release" @contextmenu.prevent>
          <button v-for="pad in pads" :key="pad.id" :data-pad="pad.id" :aria-label="'Pad ' + pad.id"
            :class="{ active: lit.has(pad.id) }" :aria-disabled="blocked"
            :aria-description="[pad.degree, pad.note, pad.key].join(' · ')"
            @click="!$event.detail && strike(pad.id)">
            <strong :key="latest?.id === pad.id ? latest.serial : 0">{{ learning ? '' : 'PAD ' }}{{ pad.id }}</strong>
            <span v-if="learning">{{ pad.note }}</span>
          </button>
        </div>
      </div>
      <div data-glow class="scorebar">
        <button class="import" aria-haspopup="dialog" :disabled="recording || learning" @click="openImport">
          <svg viewBox="0 0 24 24"><path d="M9 17V6l12-3v12M9 10l12-3"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/></svg>
          导入琴谱
          <svg class="chevron" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <div class="recent" aria-label="最近按键，从左到右">
          <span v-if="!recent.length" class="hint">{{ recording ? '按下琴键开始录制' : '粘贴 · TXT · 琴谱市场' }}</span>
          <template v-else>
            <span class="caption">最近按键</span>
            <b v-for="hit in recent" :key="hit.serial">{{ hit.id }}</b>
          </template>
        </div>
      </div>
      <footer v-if="learning" class="lesson">
        <div class="phase" role="status" :class="{ missed }">
          <strong v-if="phase === 'watch'">正在演示</strong>
          <strong v-else-if="phase === 'rest'">本节完成</strong>
          <strong v-else-if="phase === 'paused'">演示已暂停</strong>
          <strong v-else>{{ missed ? '按错了，从头弹' : '轮到你了' }}</strong>
          <span v-if="phase === 'rest'">准备下一节</span>
          <span v-else><Metric :value="position"/> / {{ phrase.length }} 音</span>
        </div>
        <div class="meter" aria-label="每分钟 80 拍，四组八拍">
          <div v-for="group in 4" :key="group">
            <i v-for="n in 8" :key="n" :class="{ on: position && beat === (group - 1) * 8 + n - 1 }"></i>
          </div>
        </div>
      </footer>
      <TakeTimeline v-reveal v-else-if="canShare" :key="revision" :notes="saved" :marks="marks" :cursor="cursor"
        :teaching="teaching" :can-undo="canUndo" :playing="playing" @undo="undoMark"
        @seek="seek" @mark="setMark" @remove="removeSection" @adjust="moveSection"
        @version="switchVersion" @copy-original="copyScore(false)" />
      <div v-if="!learning" class="shortcuts">
        <span><kbd>空格</kbd>播放 / 暂停</span>
        <span><kbd>←</kbd><kbd>→</kbd>跳转 5 秒</span>
        <span><kbd>↑</kbd><kbd>↓</kbd>音量</span>
      </div>
      <dialog ref="credits" class="credits" aria-labelledby="about-title" @click.self="credits?.close()" @close="showPrompt = false">
        <form method="dialog">
          <div class="dialog-title">
            <h2 id="about-title">关于 Pad 琴</h2>
            <button aria-label="关闭关于"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
          </div>
          <PromptBlock v-if="showPrompt" />
          <dl>
            <dt>琴键音频</dt>
            <dd><a href="https://github.com/16-mier/strinova-piano-sheet" target="_blank" rel="noopener noreferrer">16-mier / strinova-piano-sheet ↗</a>
              <br>取自 assets/notes · <a href="./audio/pad/LICENSE.txt" target="_blank" rel="noopener">MIT 许可</a></dd>
          </dl>
        </form>
      </dialog>
      <ScoreDialog ref="dialog" @load="replaceScore" />
    </section>
  </main>
</template>

<script setup lang="ts">
import { openDialog } from '../../motion/vue'
import Metric from '../../motion/Metric.vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { createTrigger, pads, sampleInterval, type Note } from './pad'
import ScoreDialog from './ScoreDialog.vue'
import PromptBlock from './PromptBlock.vue'
import TakeTimeline from './TakeTimeline.vue'
import { useInstrument } from './useInstrument'
import { usePractice } from './usePractice'
import { useRecording } from './useRecording'

const { sound, lit, recent, volume, loaded, error, retry, unlock, playing, paused, play, togglePause, stop,
  cursor, currentTime, seek } = useInstrument()
const { recording, saved, marks, teaching, canShare, status, notice,
  record, toggle, copy, loadTake, mark, removeMark, moveMark, canUndo, undoMark } = useRecording()
const { phrases, phrase, section, position, phase, beat, learning, missed, demo,
  begin, end, attempt, replay, pauseDemo } = usePractice(play, stop)
const blocked = computed(() => (playing.value && !paused.value) || phase.value === 'paused')
const latest = computed(() => recent.value[recent.value.length - 1])
const completed = ref('')
const readout = computed(() => {
  if (recording.value) return status.value
  if (notice.value || completed.value) return notice.value || completed.value
  if (playing.value && !paused.value) return '播放中'
  return paused.value || cursor.value ? '已暂停 · 可试弹' : status.value
})
const trigger = createTrigger(id => {
  if (learning.value) lit.clear()
  return sound(id)
})
const board = ref<HTMLElement>()
type Pointer = { x: number, y: number, timer: number, last?: number }
const pointers = new Map<number, Pointer>()
const credits = ref<HTMLDialogElement>()
const showPrompt = ref(false)
const dialog = ref<InstanceType<typeof ScoreDialog>>()
const revision = ref(0)
const recordLabel = computed(() => recording.value ? '停止录制' : '录制模式')
const copyLabel = computed(() => marks.value.length ? '复制带标记琴谱' : '复制琴谱')
const learnLabel = computed(() => learning.value ? '退出跟学' : '跟学模式')
const playLabel = computed(() => !canShare.value ? '导入琴谱播放' : playing.value && !paused.value ? '暂停播放' : paused.value || cursor.value ? '继续播放' : '开始播放')

function toggleRecord() {
  completed.value = ''
  toggle()
  if (!recording.value) {
    revision.value++
    seek(0)
  }
}

function setMark() {
  if (!learning.value && canShare.value) mark(currentTime())
}

function removeSection(at: number) {
  if (playing.value) stop()
  removeMark(at)
}

function moveSection(at: number, target: number) {
  if (playing.value) stop()
  moveMark(at, target)
}

function switchVersion(value: boolean) {
  if (playing.value) stop()
  teaching.value = value
}

function togglePractice() {
  resetPointers()
  if (learning.value) return end()
  if (recording.value || loaded.value < 16) return
  completed.value = ''
  begin(saved.value, marks.value)
}

function replaySection() {
  resetPointers()
  replay()
}

function openImport() {
  resetPointers()
  if (playing.value && !paused.value) togglePause()
  dialog.value?.open()
}

async function copyScore(withMarks = true) {
  completed.value = ''
  const fallback = await copy(withMarks)
  if (fallback) dialog.value?.open(fallback)
}

function replaceScore(notes: Note[], sections: number[]) {
  seek(0)
  completed.value = ''
  loadTake(notes, sections)
  revision.value++
}

function togglePlay() {
  if (learning.value || !canShare.value || loaded.value < 16) return
  resetPointers()
  if (playing.value) return togglePause()
  completed.value = ''
  const through = teaching.value ? marks.value.find(ms => ms > cursor.value || (ms === 0 && cursor.value === 0)) : undefined
  play(saved.value, undefined, through)
}

function jump(delta: number) {
  const resume = playing.value && !paused.value
  const last = saved.value[saved.value.length - 1].at
  seek(Math.max(0, Math.min(last, cursor.value + delta)))
  if (resume) togglePlay()
}

function strike(id: number) {
  if (blocked.value) return
  const now = performance.now()
  if (!trigger(id, now)) return
  if (!learning.value) {
    completed.value = ''
    record(id, now)
    return
  }
  attempt(id)
  if (phase.value !== 'repeat') resetPointers()
  if (!learning.value) completed.value = '跟学完成 · ' + phrases.value.length + ' 节'
}

function sample(point: Pointer) {
  const pad = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-pad]')
  const id = pad && board.value?.contains(pad) ? Number(pad.dataset.pad) : undefined
  // In practice a repeated note needs a fresh press or a return to the pad.
  if (learning.value && point.last === id) return
  point.last = id
  if (id !== undefined) strike(id)
}

function press(e: PointerEvent) {
  if (blocked.value || e.button !== 0 || pointers.has(e.pointerId)) return
  board.value?.setPointerCapture(e.pointerId)
  const point = { x: e.clientX, y: e.clientY, timer: 0 }
  pointers.set(e.pointerId, point)
  point.timer = window.setInterval(() => sample(point), sampleInterval)
  sample(point)
}

// Movement only changes the next sample position. Crossing a pad between
// ticks, resting in a gap, or leaving the board cannot trigger that pad.
function move(e: PointerEvent) {
  const point = pointers.get(e.pointerId)
  if (!point) return
  if (!(e.buttons & 1)) return release(e)
  point.x = e.clientX
  point.y = e.clientY
}

function release(e: PointerEvent) {
  const point = pointers.get(e.pointerId)
  if (!point) return
  clearInterval(point.timer)
  pointers.delete(e.pointerId)
  if (e.type === 'pointerup') unlock()
}

function resetPointers() {
  for (const point of pointers.values()) clearInterval(point.timer)
  pointers.clear()
}

function keydown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return
  if (e.target instanceof HTMLElement && (e.target.isContentEditable ||
      e.target.closest('dialog, textarea, input:not([type="range"])'))) return

  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    volume.value = Math.max(0, Math.min(100, volume.value + (e.key === 'ArrowUp' ? 5 : -5)))
    return
  }
  if (canShare.value && !learning.value) {
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault()
      if (!e.repeat) togglePlay()
      return
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      jump(e.key === 'ArrowLeft' ? -5000 : 5000)
      return
    }
  }
  if (e.repeat) return
  if (e.key === 'Escape' && learning.value) return togglePractice()
  if (e.key === 'Escape' && playing.value) return seek(0)
  if (e.code === 'KeyM') return setMark()
  const pad = pads.find(p => e.code === (/\d/.test(p.key) ? 'Digit' : 'Key') + p.key)
  if (pad) strike(pad.id)
}

function visibility() {
  if (document.hidden) {
    resetPointers()
    if (learning.value) pauseDemo()
    else if (playing.value && !paused.value) togglePause()
  }
}
onMounted(() => {
  window.addEventListener('keydown', keydown)
  window.addEventListener('blur', resetPointers)
  window.addEventListener('pagehide', resetPointers)
  document.addEventListener('visibilitychange', visibility)
})
onUnmounted(() => {
  resetPointers()
  window.removeEventListener('keydown', keydown)
  window.removeEventListener('blur', resetPointers)
  window.removeEventListener('pagehide', resetPointers)
  document.removeEventListener('visibilitychange', visibility)
})
</script>

<style lang="scss" src="./style.scss"></style>
