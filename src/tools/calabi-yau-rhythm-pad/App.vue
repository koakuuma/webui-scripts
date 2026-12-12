<template>
  <main>
    <section class="studio" :class="{ learning, editing: canShare && !learning && !importing }" aria-label="卡拉彼丘 Pad 琴">
      <header>
        <a href="../" aria-label="返回工具箱" title="返回工具箱">
          <svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>
        </a>
        <h1>卡拉彼丘 <span>Pad 琴</span></h1>
        <div class="readout" role="status">
          <button v-if="error" class="retry" @click="retry">加载失败，点此重试</button>
          <span v-else-if="loaded < 16">加载音色 {{ loaded }}/16</span>
          <span v-else-if="learning" class="step">
            {{ demo ? '示例 · ' : '' }}第 {{ section + 1 }} / {{ phrases.length }} 节
          </span>
          <span v-else class="status" :class="{ recording, playing, invalid: message }">
            {{ playing ? (paused ? '已暂停' : '播放中') : message || completed || status }}
            <button v-if="playing" class="stop" aria-label="停止播放" @click="seek(0)">停止</button>
          </span>
        </div>
        <button class="learn" :aria-pressed="learning" :disabled="!learning && (busy || loaded < 16 || (importing && !field.trim()))"
          @click="togglePractice">
          <svg v-if="!learning" viewBox="0 0 24 24"><path d="M2 8.5 12 4l10 4.5L12 13zM6 11v5c3 3 9 3 12 0v-5M22 9v6"/></svg>
          {{ learning ? '退出跟学' : '跟学模式' }}
        </button>
      </header>

      <div class="instrument">
        <div class="console">
          <div class="mix">
            <i aria-hidden="true"></i><i aria-hidden="true"></i>
            <input type="range" min="0" max="100" v-model.number="volume" aria-label="音量" title="音量">
          </div>
          <div class="monitor">
            <button class="record" :aria-pressed="recording" :title="recordLabel" :aria-label="recordLabel"
              :disabled="learning || playing || reading || (!recording && loaded < 16)"
              @click="toggleRecord">
              <span>{{ recording ? '停止' : '录制' }}</span>
            </button>
            <button class="copy" :title="teaching ? '复制教学版' : '复制原版'" :disabled="learning || importing || !canShare" @click="clearStatus(); copy()">
              <span>复制</span>
            </button>
            <button class="export" :title="teaching ? '导出教学版 TXT' : '导出原版 TXT'" :disabled="learning || importing || !canShare" @click="download">
              <span>导出</span>
            </button>
            <button class="play" :aria-label="playLabel" :title="playLabel" :disabled="!canPlay" @click="togglePlay">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-if="playing && !learning && !paused" d="M6 5h4v14H6zm8 0h4v14h-4z"/>
                <path v-else d="M7 4l13 8-13 8z"/>
              </svg>
            </button>
          </div>
        </div>
        <div ref="board" class="board" @pointerdown.prevent="press" @pointermove="move"
          @lostpointercapture="release" @pointerup="release" @pointercancel="release" @contextmenu.prevent>
          <button v-for="pad in pads" :key="pad.id" :data-pad="pad.id" :aria-label="'Pad ' + pad.id"
            :class="{ active: lit.has(pad.id) }" :aria-disabled="blocked"
            :aria-description="[pad.degree, pad.note, pad.key].join(' · ')"
            @click="!$event.detail && strike(pad.id)">
            <strong>{{ !learning ? 'PAD ' : '' }}{{ pad.id }}</strong>
            <span v-if="learning">{{ pad.note }}</span>
          </button>
        </div>
      </div>

      <footer v-if="learning" class="lesson">
        <div class="phase" role="status" :class="{ missed }">
          <strong v-if="phase === 'watch'">正在演示</strong>
          <strong v-else-if="phase === 'rest'">本节完成</strong>
          <strong v-else-if="phase === 'paused'">演示已暂停</strong>
          <strong v-else>{{ missed ? '按错了，从头弹' : '轮到你了' }}</strong>
          <span v-if="phase === 'rest'">准备下一节</span>
          <span v-else>{{ position }} / {{ phrase.length }} 音</span>
        </div>
        <div class="meter" aria-label="每分钟 80 拍，四组八拍">
          <div v-for="group in 4" :key="group">
            <i v-for="n in 8" :key="n" :class="{ on: position && beat === (group - 1) * 8 + n - 1 }"></i>
          </div>
        </div>
        <button class="replay" @click="replaySection">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11a9 9 0 1 1 3 8M3 5v6h6"/></svg>
          重试此节
        </button>
      </footer>
      <footer v-else>
        <TakeTimeline v-if="canShare && !importing" :notes="saved" :marks="marks" :cursor="cursor"
          :teaching="teaching" :playing="playing" :paused="paused" :can-play="canPlay" :play-label="playLabel"
          :can-undo="canUndo" @undo="clearStatus(); undoMark()"
          @play="togglePlay" @seek="seek" @mark="setMark" @remove="removeSection" @adjust="moveSection"
          @version="switchVersion" @replace="importing = true; clearStatus()" />
        <form v-else class="playbar" aria-label="导入演奏" @submit.prevent="acceptText">
          <input ref="picker" type="file" hidden accept=".txt,text/plain" @change="selectFile">
          <button class="add" type="button" title="选择 TXT 文件" aria-label="选择 TXT 文件"
            :disabled="busy" @click="picker?.click()">
            <svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>
          </button>
          <input type="search" aria-label="粘贴录制文本" :disabled="busy" v-model="field"
            :placeholder="recording ? '停止录制后可标记分节' : '粘贴录制文本或导入 TXT'"
            :aria-invalid="!!message" spellcheck="false" autocomplete="off"
            @paste="paste" @input="clearStatus">
          <button v-if="field.trim()" class="accept" :disabled="busy" type="submit">载入</button>
          <button v-if="importing" class="cancel" type="button" :disabled="busy" @click="cancelImport">取消</button>
        </form>
      </footer>
    </section>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { createTrigger, pads, parseRecording, sampleInterval } from './pad'
import TakeTimeline from './TakeTimeline.vue'
import { useInstrument } from './useInstrument'
import { usePractice } from './usePractice'
import { useRecording } from './useRecording'

const { sound, lit, volume, loaded, error, retry, unlock, playing, paused, play, togglePause, stop,
  cursor, currentTime, seek } = useInstrument()
const { recording, saved, marks, teaching, selectedMarks, canShare, status,
  record, toggle, copy, download, loadTake, mark, removeMark, moveMark, canUndo, undoMark } = useRecording()
const { phrases, phrase, section, position, phase, beat, learning, missed, demo,
  begin, end, attempt, replay, pauseDemo } = usePractice(play, stop)
const blocked = computed(() => playing.value || phase.value === 'paused')
const completed = ref('')
const trigger = createTrigger(id => {
  if (learning.value) lit.clear()
  return sound(id)
})
const board = ref<HTMLElement>()
type Pointer = { x: number, y: number, timer: number, last?: number }
const pointers = new Map<number, Pointer>()
const picker = ref<HTMLInputElement>()
const field = ref('')
const importing = ref(false)
const message = ref('')
const reading = ref(false)
const busy = computed(() => recording.value || playing.value || learning.value || reading.value)
const recordLabel = computed(() => recording.value ? '停止录制' : '录制模式')
const playLabel = computed(() => !playing.value || learning.value ? '开始播放' : paused.value ? '继续播放' : '暂停播放')
const canPlay = computed(() => !learning.value && !recording.value && !reading.value && loaded.value === 16
  && !!(field.value.trim() || (!importing.value && saved.value.length)))

function clearStatus() {
  message.value = ''
  completed.value = ''
}

function toggleRecord() {
  clearStatus()
  if (!recording.value) cancelImport()
  toggle()
  if (!recording.value) seek(0)
}

function setMark() {
  if (learning.value || !canShare.value || importing.value) return
  clearStatus()
  mark(currentTime())
}

function removeSection(at: number) {
  if (playing.value) stop()
  clearStatus()
  removeMark(at)
}

function moveSection(at: number, target: number) {
  if (playing.value) stop()
  clearStatus()
  moveMark(at, target)
}

function switchVersion(value: boolean) {
  if (playing.value) stop()
  teaching.value = value
  clearStatus()
}

function togglePractice() {
  resetPointers()
  if (learning.value) return end()
  if (busy.value || loaded.value < 16) return
  clearStatus()
  try {
    if ((field.value.trim() || importing.value) && !acceptText()) return
    begin(saved.value, marks.value)
  } catch (err) {
    end()
    message.value = err instanceof Error ? err.message : '无法读取录制内容'
  }
}

function replaySection() {
  resetPointers()
  replay()
}

function cancelImport() {
  clearStatus()
  field.value = ''
  importing.value = false
}

function acceptText() {
  try {
    const { notes, marks } = parseRecording(field.value)
    loadTake(notes, marks)
    seek(0)
    cancelImport()
    return true
  } catch (err) {
    message.value = err instanceof Error ? err.message : '无法读取录制内容'
    return false
  }
}

function paste(e: ClipboardEvent) {
  const text = e.clipboardData?.getData('text/plain')
  if (!text) return
  e.preventDefault()
  field.value = text
  acceptText()
}

async function selectFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  reading.value = true
  clearStatus()
  try {
    field.value = await file.text()
    acceptText()
  } catch {
    message.value = '无法读取文件'
  } finally {
    reading.value = false
  }
}

function togglePlay() {
  if (!canPlay.value) return
  if (playing.value) return togglePause()
  if (field.value.trim() && !acceptText()) return
  clearStatus()
  resetPointers()
  // Snapshot the next boundary. New marks must not interrupt the first listen.
  const through = selectedMarks.value.find(ms => ms > cursor.value || (ms === 0 && cursor.value === 0))
  play(saved.value, undefined, through)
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
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.isComposing) return
  if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return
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
