<template>
  <dialog ref="box" aria-labelledby="dialogTitle" @click.self="box?.close()" @close="cancelRequest">
    <form v-reveal v-if="market" class="market" @submit.prevent>
      <div class="dialog-title">
        <button type="button" aria-label="返回导入琴谱" @click="showMarket(false)">
          <svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>
        </button>
        <h2 id="dialogTitle">琴谱市场</h2>
        <button type="button" aria-label="关闭" @click="box?.close()">
          <svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg>
        </button>
      </div>
      <input v-if="scores.length > 1" v-model="query" type="search" placeholder="搜索曲名" aria-label="搜索曲名">
      <p role="status" :class="{ invalid: marketError }">
        {{ marketError || (matches.length ? '载入后，按播放键或空格开始演奏。' : '没有找到匹配的琴谱') }}
      </p>
      <ul v-reveal="query">
        <li data-glow v-for="score in matches" :key="score.url">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17V6l12-3v12M9 10l12-3"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/></svg>
          <div><strong>{{ score.name }}</strong>
            <a :href="score.url" :download="score.name + '.txt'">下载 TXT</a>
          </div>
          <button type="button" :aria-label="'载入 ' + score.name" class="busy" :aria-busy="loading === score.url" :disabled="!!loading" @click="choose(score.url)">
            {{ loading === score.url ? '载入中…' : '载入' }}
          </button>
        </li>
      </ul>
    </form>
    <form v-reveal v-else @submit.prevent="submit">
      <div class="dialog-title">
        <h2 id="dialogTitle">{{ manual ? '请手动复制琴谱' : '导入琴谱' }}</h2>
        <button type="button" aria-label="关闭" @click="box?.close()">
          <svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg>
        </button>
      </div>
      <button v-if="!manual" ref="browse" type="button" class="browse" @click="showMarket(true)">
        <svg viewBox="0 0 24 24"><path d="M4 11v9h16v-9M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M9 20v-5h6v5"/></svg>
        浏览琴谱市场
        <svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
      </button>
      <textarea ref="editor" v-model="field" :readonly="manual" spellcheck="false"
        :aria-label="manual ? '复制琴谱' : '请粘贴琴谱'" :aria-invalid="!!error"
        placeholder="粘贴带有毫秒间隔的 Pad 琴谱…" @paste="paste" @input="reset" />
      <p role="status" :class="{ invalid: error }">{{ error || result || (manual ? '已选中全部内容，请复制后关闭。' : '粘贴后自动载入，也可以选择 TXT 文件。') }}</p>
      <div class="dialog-actions">
        <input ref="picker" type="file" hidden accept=".txt,text/plain" @change="selectFile">
        <button v-if="!manual" class="add" type="button" @click="picker?.click()">
          <svg viewBox="0 0 24 24"><path d="M3 19V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v11z"/></svg>选择 TXT 文件
        </button>
        <button class="accept" :disabled="!field.trim()">{{ result || manual ? '完成' : '载入琴谱' }}</button>
      </div>
    </form>
  </dialog>
</template>

<script setup lang="ts">
import { openDialog } from '../../motion/vue'
import { computed, nextTick, onUnmounted, ref } from 'vue'
import { parseRecording, type Note } from './pad'

const emit = defineEmits<{ load: [notes: Note[], marks: number[]] }>()
const box = ref<HTMLDialogElement>()
const editor = ref<HTMLTextAreaElement>()
const picker = ref<HTMLInputElement>()
const field = ref('')
const manual = ref(false)
const error = ref('')
const result = ref('')
let request = 0
let controller: AbortController | undefined
function cancelRequest() {
  request++
  controller?.abort()
  loading.value = ''
}
onUnmounted(cancelRequest)

// Only bundle the URLs. Each score is fetched on demand, including on GitHub Pages.
const files = import.meta.glob<string>('./scores/*.txt', { eager: true, query: '?url', import: 'default' })
const scores = Object.entries(files).map(([path, url]) => ({
  name: path.slice('./scores/'.length, -4), url
})).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
const market = ref(false)
const browse = ref<HTMLButtonElement>()
const query = ref('')
const loading = ref('')
const marketError = ref('')
const matches = computed(() => scores.filter(s => s.name.toLowerCase().includes(query.value.trim().toLowerCase())))

async function showMarket(visible: boolean) {
  cancelRequest()
  market.value = visible
  loading.value = query.value = marketError.value = ''
  await nextTick()
  if (visible) box.value?.querySelector<HTMLButtonElement>('.dialog-title button')?.focus()
  else browse.value?.focus()
}

async function choose(url: string) {
  const id = ++request
  loading.value = url
  marketError.value = ''
  try {
    controller = new AbortController()
    const response = await fetch(url, { signal:controller.signal })
    if (!response.ok) throw new Error()
    const text = await response.text()
    if (id !== request || !box.value?.open) return
    const { notes, marks } = parseRecording(text)
    emit('load', notes, marks)
    box.value.close()
  } catch {
    if (id === request) marketError.value = '琴谱载入失败，请重新载入或下载 TXT。'
  } finally {
    if (id === request) loading.value = ''
  }
}

function reset() {
  cancelRequest()
  result.value = error.value = ''
}

async function open(copyText = '') {
  reset()
  market.value = false
  manual.value = !!copyText
  field.value = copyText
  await nextTick()
  openDialog(box.value)
  if (manual.value) {
    editor.value?.focus()
    editor.value?.select()
  } else if (window.matchMedia('(pointer: fine)').matches) editor.value?.focus()
}

function load(text: string) {
  reset()
  field.value = text
  try {
    const { notes, marks } = parseRecording(text)
    emit('load', notes, marks)
    result.value = '已载入 ' + notes.length + ' 音，可以关闭窗口了。'
  } catch (err) {
    error.value = err instanceof Error ? err.message : '无法读取琴谱'
  }
}
function submit() {
  if (!result.value && !manual.value) load(field.value)
  if (result.value || manual.value) box.value?.close()
}
function paste(e: ClipboardEvent) {
  const text = e.clipboardData?.getData('text/plain')
  if (!text || manual.value) return
  e.preventDefault()
  load(text)
}
async function selectFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  const id = ++request
  try {
    const text = await file.text()
    if (request === id) load(text)
  } catch {
    if (request === id) error.value = '无法读取文件'
  }
}
defineExpose({ open })
</script>
