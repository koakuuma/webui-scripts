import { canMove, installMotion, reduced, reveal } from './motion/runtime'
import './index.css'

const ribbons = [...document.querySelectorAll<SVGSVGElement>('.ambient svg')]
const grid = document.querySelector('section')!

function start() {
  const dispose = installMotion()
  const controller = new AbortController()
  const { signal } = controller
  let timer = 0
  let frame = 0
  let taps = 0
  let last = 0
  function wake(flick = false) {
    if (!canMove()) return
    const ribbon = ribbons[Math.floor(Math.random() * ribbons.length)]
    ribbon.style.setProperty('--direction', Math.random() > .5 ? 'reverse' : 'normal')
    ribbon.classList.toggle('flick', flick)
    ribbon.classList.add('awake')
  }
  function schedule() {
    clearTimeout(timer)
    if (canMove()) {
      timer = window.setTimeout(() => {
        wake()
        schedule()
      }, 12000 + Math.random() * 24000)
    } else ribbons.forEach(svg => svg.classList.remove('awake'))
  }
  ribbons.forEach(svg => svg.addEventListener('animationend', e => {
    if (e.target === svg) svg.classList.remove('awake', 'flick')
  }, { signal }))
  document.addEventListener('pointermove', e => {
    if (frame || !canMove() || e.pointerType !== 'mouse' || !ribbons.some(svg => svg.classList.contains('awake'))) return
    frame = requestAnimationFrame(() => {
      frame = 0
      for (const svg of ribbons) {
        if (!svg.classList.contains('awake')) continue
        const rect = svg.getBoundingClientRect()
        svg.classList.toggle('near', e.clientX > rect.left - 26 && e.clientX < rect.right + 26 &&
          e.clientY > rect.top - 26 && e.clientY < rect.bottom + 26)
      }
    })
  }, { signal, passive:true })
  document.addEventListener('click', e => {
    if (!(e.target as Element).matches('main,body,section,.heading,header,nav') ||
      !getSelection()?.isCollapsed || !e.isTrusted || e.button !== 0) {
      taps = 0
      return
    }
    taps = e.timeStamp - last < 540 ? taps + 1 : 1
    last = e.timeStamp
    if (taps >= 3) {
      taps = 0
      wake(true)
    }
  }, { signal })
  document.querySelector('input')!.addEventListener('input', () => reveal(grid), { signal })
  document.addEventListener('visibilitychange', schedule, { signal })
  reduced.addEventListener('change', schedule, { signal })
  schedule()
  window.addEventListener('pagehide', () => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    controller.abort()
    dispose()
  }, { once:true })
}
start()
window.addEventListener('pageshow', e => { if (e.persisted) start() })
