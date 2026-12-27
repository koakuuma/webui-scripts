<template>
  <div>
    <h3>用 AI 扒谱</h3>
    <p>推荐模型 <strong>GPT6 3 Astra</strong>。先把提示词发给 AI，等它询问后，再上传完整音频或视频。</p>
  </div>
  <div class="prompt">
    <div>
      <a href="./LLM.TXT" target="_blank" rel="noopener">LLM.TXT ↗</a>
      <button v-if="failed" type="button" @click="load">重新加载</button>
      <button v-else type="button" :disabled="!text" @click="copy">
        <svg viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M4 16q-1-1-1-3V6q0-3 3-3h8q2 0 2 1"/></svg>
        <span role="status">{{ copied ? '已复制' : '复制提示词' }}</span>
      </button>
    </div>
    <pre :class="{skeleton: !text && !failed}" :aria-busy="!text && !failed" tabindex="0" aria-label="扒谱提示词"><code v-reveal="!!text" ref="code">{{ text || (failed ? '提示词加载失败，请重试。' : '正在读取提示词…') }}</code></pre>
  </div>
  <p v-if="manual" role="status">已选中提示词，请手动复制。</p>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const code = ref<HTMLElement>()
const text = ref('')
const failed = ref(false)
const copied = ref(false)
const manual = ref(false)

const controller = new AbortController()
onUnmounted(() => controller.abort())
async function load() {
  failed.value = false
  try {
    const response = await fetch('./LLM.TXT', { signal:controller.signal })
    if (!response.ok) throw new Error()
    text.value = await response.text()
    failed.value = !text.value.trim()
  } catch {
    failed.value = true
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(text.value)
    copied.value = true
    manual.value = false
  } catch {
    if (code.value) window.getSelection()?.selectAllChildren(code.value)
    manual.value = true
  }
}

onMounted(load)
</script>
