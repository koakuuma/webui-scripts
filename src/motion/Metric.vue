<template>
  <span class="metric" role="img" :title="String(full ?? value)" :aria-label="String(full ?? value)">
    <template v-for="(part,i) in parts" :key="i">
      <Roll v-if="part.digits" :digits="part.text" aria-hidden="true" />
      <template v-else>{{ part.text }}</template>
    </template>
  </span>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onMounted, ref, watch } from 'vue'
import 'number-flow'
import { timing, canMove } from './runtime'
import type NumberFlow from 'number-flow'

const props = defineProps<{ value: string | number; full?: string | number; precise?: boolean }>()
// Preserve leading zeroes, separators, units and version components exactly.
// The sub-second part of a live clock must always show the current sample.
const roll = timing('roll')
const fade = timing('digit-fade')
const parts = computed(() => String(props.value).split(/(\d+)/).map((text, i, all) => ({
  text, digits:i % 2 === 1 && text.length <= 15 && !(props.precise && all[i-1] === '.')
})))

const Roll = defineComponent({
  props:{ digits:{ type:String, required:true } },
  setup(p) {
    const el = ref<NumberFlow>()
    function sync() {
      const flow = el.value!
      if (flow.format?.minimumIntegerDigits !== p.digits.length) {
        flow.format = { minimumIntegerDigits:p.digits.length, useGrouping:false }
      }
      flow.animated = canMove()
      flow.update(Number(p.digits))
    }
    onMounted(() => {
      const flow = el.value!
      flow.locales = 'en-US'
      flow.transformTiming = flow.spinTiming = roll
      flow.opacityTiming = fade
      sync()
    })
    watch(() => p.digits, sync, { flush:'post' })
    return () => h('number-flow', { ref:el })
  }
})
</script>

<style>
.metric { white-space:nowrap; font-variant-numeric:tabular-nums }
.metric number-flow { --number-flow-mask-height:.12em; --number-flow-mask-width:.08em }
</style>
