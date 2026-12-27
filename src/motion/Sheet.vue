<template>
  <Transition :css="false" @enter="enter" @leave="leave"><slot /></Transition>
</template>

<script setup lang="ts">
import { canMove } from './runtime'
import { origin, offset } from './vue'

const props = defineProps<{ alert?: boolean }>()
let animation: Animation | undefined
function panel(el: Element) {
  return el.querySelector<HTMLElement>('.dialog-box') ?? el as HTMLElement
}

function enter(el: Element, done: () => void) {
  if (!canMove()) return done()
  const target = panel(el)
  if (!props.alert) origin(target)
  const base = getComputedStyle(target).transform
  const end = base === 'none' ? '' : base
  const from = end + ' ' + offset(target)
  target.style.setProperty('--sheet-from', from)
  animation = target.animate([
    { transform:from, opacity:0 },
    { transform:end + ' scale(1.012)', opacity:1, offset:.78 },
    { transform:end + ' scale(1)', opacity:1 }
  ], { duration:410, easing:'cubic-bezier(.22,.55,.28,1)' })
  animation.onfinish = done
}

function leave(el: Element, done: () => void) {
  const target = panel(el)
  if (!canMove() || !target.style.getPropertyValue('--sheet-from')) return done()
  ;(el as HTMLElement).inert = true
  ;(el as HTMLElement).style.pointerEvents = 'none'
  if (animation?.playState === 'running' && animation.effect instanceof KeyframeEffect && animation.effect.target === target) {
    animation.onfinish = done
    animation.reverse()
    return
  }
  const exit = target.animate([{ transform:target.style.getPropertyValue('--sheet-from'), opacity:0 }],
    { duration:300, easing:'cubic-bezier(.4,0,.5,1)' })
  exit.onfinish = done
}
</script>
