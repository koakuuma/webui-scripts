<template>
  <div class="wheel" :class="{ 'has-unit': unit }">
    <div ref="list" class="wheel-scroll" role="spinbutton" tabindex="0" :aria-label="label"
      :aria-valuemin="min" :aria-valuemax="max" :aria-valuenow="value"
      @scroll="onScroll" @wheel.prevent="step(Math.sign($event.deltaY))"
      @keydown.down.prevent="step(1)" @keydown.up.prevent="step(-1)"
      @pointerdown="start" @pointermove="drag" @pointerup="finish" @pointercancel="cancel"
      @lostpointercapture="cancel">
      <div v-for="(num,index) in options" :key="index" class="wheel-item"
        :class="{active: num === value}" @click="choose(index)">
        {{ String(num).padStart(2,'0') }}{{ suffix }}
      </div>
    </div>
    <span v-if="unit">{{ unit }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  label: string, min?: number, max: number, loop?: boolean, unit?: string, suffix?: string
}>(), { min: 0, loop: true })
const value = defineModel<number>({ required: true })
const list = ref<HTMLElement>()
const count = computed(() => props.max - props.min + 1)
const options = computed(() => Array.from({ length: count.value * (props.loop ? 3 : 1) },
  (_, i) => i % count.value + props.min))
const row = 44
let settle = 0
let mouse: { y: number, top: number } | null = null
let dragged = false

function center() {
  if (list.value) list.value.scrollTop = (value.value - props.min + (props.loop ? count.value : 0)) * row
}
function onScroll() {
  if (!list.value) return
  const index = Math.round(list.value.scrollTop / row)
  if (options.value[index] !== undefined) value.value = options.value[index]
  clearTimeout(settle)
  // Return to the middle copy only after native momentum has finished.
  settle = window.setTimeout(() => { if (!mouse && props.loop) center() }, 180)
}
function step(delta: number) {
  if (!list.value) return
  list.value.scrollTop += delta * row
  onScroll()
}
function choose(index: number) {
  if (!dragged && list.value) list.value.scrollTop = index * row
}
function start(e: PointerEvent) {
  dragged = false
  if (e.pointerType === 'mouse' && e.button === 0 && list.value) {
    mouse = { y: e.clientY, top: list.value.scrollTop }
  }
}
function drag(e: PointerEvent) {
  if (!mouse || !list.value || !(e.buttons & 1)) return
  if (Math.abs(e.clientY - mouse.y) < 3 && !dragged) return
  dragged = true
  list.value.setPointerCapture(e.pointerId)
  list.value.style.scrollSnapType = 'none'
  list.value.scrollTop = mouse.top + mouse.y - e.clientY
}
function finish() {
  if (mouse && dragged && list.value) {
    list.value.scrollTop = Math.round(list.value.scrollTop / row) * row
    onScroll()
  }
  cancel()
}
function cancel() {
  mouse = null
  if (list.value) list.value.style.scrollSnapType = ''
}
watch(count, center, { flush: 'post' })
onMounted(center)
onUnmounted(() => clearTimeout(settle))
</script>

<style scoped>
.wheel { position:relative; flex:1; min-width:0 }
.wheel-scroll {
  height:220px; padding:88px 0; overflow-y:auto; overscroll-behavior:contain;
  scroll-snap-type:y mandatory; scrollbar-width:none; touch-action:pan-y;
  mask-image:linear-gradient(transparent,#000 40%,#000 60%,transparent);
  user-select:none; cursor:ns-resize;
}
.wheel-scroll::-webkit-scrollbar { display:none }
.wheel-item { scroll-snap-align:center; text-align:center; height:44px; line-height:44px; font-size:26px; color:#bbb; cursor:pointer }
.has-unit .wheel-item { padding-right:18px }
.wheel-item.active { color:white }
html[data-theme=light] .wheel-item { color:#777 }
html[data-theme=light] .wheel-item.active { color:#222 }
span { position:absolute; top:50%; transform:translateY(-50%); left:calc(50% + 15px); pointer-events:none }
@media(max-width:420px) { .wheel-item { font-size:21px } }
</style>
