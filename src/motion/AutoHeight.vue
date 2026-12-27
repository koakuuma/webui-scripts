<template>
  <div ref="shell" class="sizing" :inert="!open">
    <div ref="content" class="sizing-inner"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { canMove } from './runtime'

const props = withDefaults(defineProps<{ open?: boolean }>(), { open:true })
const shell = ref<HTMLElement>()
const content = ref<HTMLElement>()
let observer: ResizeObserver
let height = -1
let animation: Animation | undefined

function resize() {
  if (!shell.value || !content.value) return
  const target = shell.value
  const next = props.open ? content.value.offsetHeight : 0
  if (next === height) return
  const last = animation ? target.offsetHeight : height
  animation?.cancel()
  height = next
  target.style.height = next + 'px'
  if (last < 0 || !canMove()) return
  animation = target.animate([{ height:last + 'px' }, { height:next + 'px' }],
    { duration:270, easing:'cubic-bezier(.2,.8,.25,1)' })
  animation.onfinish = () => { animation = undefined }
}
onMounted(() => {
  resize()
  observer = new ResizeObserver(resize)
  observer.observe(content.value!)
})
watch(() => props.open, resize, { flush:'post' })
onUnmounted(() => {
  observer?.disconnect()
  animation?.cancel()
})
</script>

<style scoped>
.sizing { overflow:clip; min-width:0; transition:opacity var(--hover) }
.sizing[inert] { opacity:0 }
.sizing-inner { display:flow-root }
</style>
