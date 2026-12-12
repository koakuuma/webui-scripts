<template>
  <main>
    <section class="instrument" aria-label="卡拉彼丘 Pad 琴">
      <header>
        <div>
          <a href="../" aria-label="返回工具箱">
            <svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>
          </a>
          <h1>卡拉彼丘 <span>Pad 琴</span></h1>
        </div>
        <label>
          <svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12"/></svg>
          <input type="range" min="0" max="100" v-model.number="volume" aria-label="音量">
        </label>
      </header>
      <div class="board" @pointermove="sweep" @lostpointercapture="end" @pointerup="end"
        @pointercancel="end" @contextmenu.prevent>
        <button v-for="(pad,i) in pads" :key="pad.id" :data-index="i" :aria-label="'Pad ' + pad.id"
          :class="{ active: lit.has(i) }" :style="{ '--hue': 172 + i * 9 }"
          @pointerdown.prevent="press($event,i)" @click="!$event.detail && play(i)">
          <span>{{ pad.note }}</span><kbd>{{ pad.key }}</kbd>
          <strong>Pad {{ pad.id }}</strong>
        </button>
      </div>
      <footer>
        <button v-if="error" class="retry" @click="reload">音频加载失败，点此重试</button>
        <span v-else role="status" :class="{ready: loaded === 16}">{{ loaded === 16 ? '就绪' : '加载中 ' + loaded + '/16' }}</span>
        <a href="https://github.com/koakuuma/webui-scripts" target="_blank" rel="noopener">CALABI-YAU　/　RHYTHM PAD</a>
      </footer>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, reactive, watch } from 'vue'

const notes = ['C5','B4','A4','G4','F4','E4','D4','C4','C4','B3','A3','G3','F3','E3','D3','C3']
const pads = [4,3,2,1, 8,7,6,5, 12,11,10,9, 16,15,14,13].map((id, i) => ({
  id, note: notes[id - 1], key: '1234QWERASDFZXCV'[i]
}))
const volume = ref(75)
const loaded = ref(0)
const error = ref(false)
const lit = reactive(new Set<number>())
const timers = new Map<number, number>()
const pointers = new Map<number, number>()
const samples: Promise<{ buffer: AudioBuffer, offset: number } | null>[] = []
let audio: AudioContext
let output: GainNode

async function load(id: number) {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}audio/pad/${id}.mp3`)
    if (!response.ok) throw new Error(response.statusText)
    const buffer = await audio.decodeAudioData(await response.arrayBuffer())
    // Skip MP3 padding on the decoded waveform, retaining 2 ms before the attack.
    const channel = buffer.getChannelData(0)
    const start = channel.findIndex(sample => Math.abs(sample) >= 0.015)
    loaded.value++
    return { buffer, offset: Math.max(0, start / buffer.sampleRate - 0.002) }
  } catch {
    error.value = true
    return null
  }
}

function resume() {
  if (audio.state !== 'running') void audio.resume().catch(() => { error.value = true })
}

async function play(i: number) {
  lit.add(i)
  clearTimeout(timers.get(i))
  timers.set(i, window.setTimeout(() => lit.delete(i), 125))
  resume()
  const sample = await samples[i]
  if (!sample || audio.state === 'closed') return
  const source = audio.createBufferSource()
  source.buffer = sample.buffer
  source.connect(output)
  source.start(0, sample.offset)
}

function press(e: PointerEvent, i: number) {
  if (e.button !== 0) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, i)
  void play(i)
}

function sweep(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  const key = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-index]')
  if (!key) return
  const i = Number(key.dataset.index)
  if (pointers.get(e.pointerId) === i) return
  pointers.set(e.pointerId, i)
  void play(i)
}

function end(e: PointerEvent) {
  if (e.type === 'pointerup') resume()
  pointers.delete(e.pointerId)
}

function keydown(e: KeyboardEvent) {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
  const i = pads.findIndex(p => e.code === (/\d/.test(p.key) ? 'Digit' : 'Key') + p.key)
  if (i >= 0) void play(i)
}

function reload() { location.reload() }
function setVolume() { output.gain.value = volume.value / 150 }
watch(volume, setVolume)

onMounted(() => {
  audio = new AudioContext({ latencyHint: 'interactive' })
  output = audio.createGain()
  output.connect(audio.destination)
  setVolume()
  samples.push(...pads.map(p => load(p.id)))
  window.addEventListener('keydown', keydown)
})
onUnmounted(() => {
  timers.forEach(timer => clearTimeout(timer))
  window.removeEventListener('keydown', keydown)
  void audio.close()
})
</script>

<style lang="scss" src="./style.scss"></style>
