import './motion.css'

export const reduced = matchMedia('(prefers-reduced-motion: reduce)')
export const canMove = () => !reduced.matches && !document.hidden && !document.documentElement.hasAttribute('data-limited')
let transition: ViewTransition | undefined
const tokens = getComputedStyle(document.documentElement)
export const timing = (name: string, ease = 'ease') => ({
  duration: parseFloat(tokens.getPropertyValue('--' + name)),
  easing: tokens.getPropertyValue('--' + ease).trim()
})

// Keep the old snapshot opaque behind the moving feather. Never queue clicks.
export function refresh(update: () => void) {
  transition?.skipTransition()
  if (!canMove() || !document.startViewTransition) {
    update()
    return
  }
  const current = transition = document.startViewTransition(update)
  current.ready.catch(() => {}) // skipTransition rejects ready
  current.finished.finally(() => { if (current === transition) transition = undefined })
}

export function reveal(el: HTMLElement) {
  if (!canMove()) return
  el.classList.add('refresh-in')
  if (el.dataset.sweeping) {
    const current = el.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'sweep')
    if (current) current.currentTime = 0
    return
  }
  el.dataset.sweeping = 'true'
  function end(e: AnimationEvent) {
    if (e.target !== el || !['sweep','soft-in'].includes(e.animationName)) return
    el.classList.remove('refresh-in')
    delete el.dataset.sweeping
    el.removeEventListener('animationend', end)
    el.removeEventListener('animationcancel', end)
  }
  el.addEventListener('animationend', end)
  el.addEventListener('animationcancel', end)
}

export function toggleTheme() {
  refresh(() => {
    const root = document.documentElement
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light'
    try { localStorage.setItem('webui-theme', root.dataset.theme) } catch { /* private mode */ }
    window.dispatchEvent(new Event('webui-theme'))
  })
}

export function installMotion() {
  const controller = new AbortController()
  const { signal } = controller
  const root = document.documentElement
  const visibility = () => root.toggleAttribute('data-paused', document.hidden)
  document.addEventListener('visibilitychange', visibility, { signal })
  visibility()
  const syncTheme = () => {
    try {
      const theme = localStorage.getItem('webui-theme')
      if (theme && root.dataset.theme !== theme) {
        root.dataset.theme = theme
        window.dispatchEvent(new Event('webui-theme'))
      }
    } catch { /* keep page default */ }
  }
  window.addEventListener('pageshow', syncTheme, { signal })
  window.addEventListener('storage', syncTheme, { signal })
  document.addEventListener('click', e => {
    if ((e.target as Element).closest('.theme-toggle')) toggleTheme()
  }, { signal })

  // Sample a short burst only after input. Recover on the next smooth interaction.
  let sample = 0
  function sampleRate() {
    if (sample || reduced.matches || document.hidden) return
    let last = 0
    let frames = 0
    let slow = 0
    function tick(time: number) {
      sample = 0
      if (document.hidden) return
      if (last && time - last > 34) slow++
      last = time
      if (++frames >= 12 || slow >= 3) {
        root.toggleAttribute('data-limited', slow >= 3)
      } else sample = requestAnimationFrame(tick)
    }
    sample = requestAnimationFrame(tick)
  }
  document.addEventListener('pointerdown', sampleRate, { signal, passive:true })
  let frame = 0
  let pointer: PointerEvent | undefined
  function draw() {
    frame = 0
    if (!pointer) return
    const target = pointer.target as Element
    const card = target.closest<HTMLElement>('[data-glow]')
    if (card && canMove()) {
      const box = card.getBoundingClientRect()
      card.style.setProperty('--gx', pointer.clientX - box.left + 'px')
      card.style.setProperty('--gy', pointer.clientY - box.top + 'px')
    }
    const row = target.closest<HTMLElement>('.file-item')
    if (row && row.parentElement) place(row.parentElement, row)
    pointer = undefined
  }
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || document.hidden || e.buttons) return
    if (!(e.target as Element).closest('[data-glow],.file-item')) return
    pointer = e
    if (!frame) frame = requestAnimationFrame(draw)
  }, { signal, passive:true })

  const tip = document.createElement('div')
  tip.className = 'motion-tip'
  tip.role = 'tooltip'
  let timer = 0
  let anchor: HTMLElement | null = null
  function hide() {
    clearTimeout(timer)
    tip.classList.remove('visible')
    anchor = null
  }
  function show(e: Event) {
    const next = (e.target as Element).closest<HTMLElement>('[data-tip]')
    if (e.type === 'focusin' && !next?.matches(':focus-visible')) return
    if (next === anchor) return
    hide()
    if (!next?.dataset.tip || (e instanceof PointerEvent && e.pointerType !== 'mouse')) return
    anchor = next
    timer = window.setTimeout(() => {
      if (!next.isConnected || !next.dataset.tip) return
      tip.textContent = next.dataset.tip
      ;(next.closest('dialog') || document.body).append(tip)
      const box = next.getBoundingClientRect()
      const x = Math.min(innerWidth - tip.offsetWidth - 8, box.left + (box.width - tip.offsetWidth) / 2)
      tip.style.left = Math.max(8, x) + 'px'
      tip.style.top = (box.bottom + tip.offsetHeight + 12 < innerHeight ? box.bottom + 7 : box.top - tip.offsetHeight - 7) + 'px'
      tip.classList.add('visible')
    }, 360)
  }
  document.addEventListener('pointerover', show, { signal })
  document.addEventListener('click', hide, { signal, capture:true })
  document.addEventListener('focusin', show, { signal })
  document.addEventListener('pointerout', e => { if (!e.relatedTarget) hide() }, { signal })
  for (const event of ['pointerdown','keydown','focusout','scroll','visibilitychange']) {
    document.addEventListener(event, hide, { signal, capture:true })
  }
  return () => {
    controller.abort()
    cancelAnimationFrame(frame)
    cancelAnimationFrame(sample)
    root.removeAttribute('data-limited')
    hide()
    tip.remove()
    transition?.skipTransition()
  }
}

export function place(container: HTMLElement, child: HTMLElement) {
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = child
  const style = container.style
  style.setProperty('--x', offsetLeft + 'px')
  style.setProperty('--y', offsetTop + 'px')
  style.setProperty('--w', offsetWidth + 'px')
  style.setProperty('--h', offsetHeight + 'px')
}
