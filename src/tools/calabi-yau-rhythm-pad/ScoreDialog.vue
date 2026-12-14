<template>
  <dialog ref="box" aria-labelledby="dialogTitle" @click.self="box?.close()" @close="request++">
    <form @submit.prevent="submit">
      <div class="dialog-title">
        <h2 id="dialogTitle">{{ manual ? '请手动复制琴谱' : '请粘贴琴谱' }}</h2>
        <button type="button" aria-label="关闭" @click="box?.close()">
          <svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg>
        </button>
      </div>
      <textarea ref="editor" v-model="field" :readonly="manual" spellcheck="false" autofocus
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
import { nextTick, ref } from 'vue'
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

function reset() {
  request++
  result.value = error.value = ''
}

async function open(copyText = '') {
  reset()
  manual.value = !!copyText
  field.value = copyText
  await nextTick()
  box.value?.showModal()
  editor.value?.focus()
  if (manual.value) editor.value?.select()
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
