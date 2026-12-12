<template>
  <svg class="clock-face" viewBox="-100 -100 200 200" aria-hidden="true">
    <circle r="100" fill="#fafafa"/>
    <path v-for="i in 60" :key="i" :d="i % 5 ? 'M0 -97v4' : 'M0 -97v7'"
      :stroke="i % 5 ? '#818183' : '#111'" :stroke-width="i % 5 ? 1 : 2" :transform="'rotate('+i*6+')'"/>
    <text v-for="i in 12" :key="i" text-anchor="middle" y="7" font-size="21"
      :transform="'rotate('+i*30+') translate(0 -76) rotate('+ -i*30+')'">{{ i }}</text>
    <g stroke-linecap="round" stroke="#151516" stroke-width="6">
      <path d="M0 4V-47" :transform="'rotate('+hour+')'"/>
      <path d="M0 4V-83" :transform="'rotate('+minute+')'"/>
      <path d="M0 16V-91" stroke="#ff920a" stroke-width="2" :transform="'rotate('+second+')'"/>
    </g>
    <circle r="4" fill="#ff920a"/><circle r="1.8"/>
  </svg>
</template>
<script setup lang="ts">
defineProps<{hour:number, minute:number, second:number}>()
</script>
