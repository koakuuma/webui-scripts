import './motion.css'

export const reduced = matchMedia('(prefers-reduced-motion: reduce)')
export const canMove = () => !reduced.matches && !document.hidden
let transition: ViewTransition | undefined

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

  let frame = 0
  let pointer: PointerEvent
  function draw() {
    frame = 0
    const target = pointer.target as Element
    const card = target.closest<HTMLElement>('[data-glow]')
    if (card) {
      const box = card.getBoundingClientRect()
      card.style.setProperty('--gx', pointer.clientX - box.left + 'px')
      card.style.setProperty('--gy', pointer.clientY - box.top + 'px')
    }
    const row = target.closest<HTMLElement>('.file-item')
    if (row && row.parentElement) place(row.parentElement, row)
  }
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || !canMove() || e.buttons) return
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
  document.addEventListener('focusin', show, { signal })
  document.addEventListener('pointerout', e => { if (!e.relatedTarget) hide() }, { signal })
  for (const event of ['pointerdown','keydown','focusout','scroll','visibilitychange']) {
    document.addEventListener(event, hide, { signal, capture:true })
  }
  return () => {
    controller.abort()
    cancelAnimationFrame(frame)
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
