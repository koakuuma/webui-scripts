import type { App, ObjectDirective } from 'vue'
import { canMove, installMotion, place, reveal } from './runtime'
import ThemeButton from './ThemeButton.vue'

const observers = new WeakMap<HTMLElement, ResizeObserver>()
const segments: ObjectDirective<HTMLElement> = {
  mounted(el) {
    const measure = () => {
      const active = el.querySelector<HTMLElement>('[aria-pressed=true]')
      if (active) place(el, active)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observers.set(el, observer)
    observer.observe(el)
    for (const child of el.children) observer.observe(child)
  },
  updated(el, { value, oldValue }) {
    if (value === oldValue) return
    const active = el.querySelector<HTMLElement>('[aria-pressed=true]')
    if (!active) return
    place(el, active)
    if (!canMove()) return
    el.classList.add('stretch')
    el.addEventListener('animationend', () => el.classList.remove('stretch'), { once:true })
  },
  unmounted(el) { observers.get(el)?.disconnect() }
}

let trigger: DOMRect | null
const origins = new WeakMap<HTMLElement, DOMRect>()
export function origin(el: HTMLElement) {
  if (trigger) origins.set(el, trigger)
}
export function offset(el: HTMLElement) {
  const b = el.getBoundingClientRect()
  const a = origins.get(el)
  if (!a?.width || !b.width) return 'translate(0,10px) scale(.94)'
  const x = a.left + a.width / 2 - b.left - b.width / 2
  const y = a.top + a.height / 2 - b.top - b.height / 2
  const scale = Math.min(.8, Math.max(.18, a.width / b.width))
  return 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'
}

// Native dialogs stay on the top layer during their discrete exit transition.
export function openDialog(el?: HTMLDialogElement) {
  if (!el || el.open) return
  origin(el)
  // The UA centres a modal in the viewport. Set the source before its first style calculation.
  if (trigger) {
    const x = trigger.left + trigger.width / 2 - innerWidth / 2
    const y = trigger.top + trigger.height / 2 - innerHeight / 2
    el.style.setProperty('--from', 'translate(' + x + 'px,' + y + 'px) scale(.28)')
  }
  el.showModal()
}

export function motion(app: App) {
  const dispose = installMotion()
  const remember = (e: Event) => {
    const button = (e.target as Element).closest('button,.alarm-card,.setting-item')
    trigger = button && !button.matches('[data-pad],.file-item,.nav-item') ? button.getBoundingClientRect() : null
  }
  document.addEventListener('click', remember, true)
  app.component('ThemeButton', ThemeButton)
  app.directive('segments', segments)
  app.directive('reveal', {
    mounted(el: HTMLElement, { value }) { if (value !== false) reveal(el) },
    updated(el: HTMLElement, { value, oldValue }) {
      if (value !== oldValue && value !== false) reveal(el)
    }
  })
  app.onUnmount(() => {
    dispose()
    document.removeEventListener('click', remember, true)
    trigger = null
  })
}
