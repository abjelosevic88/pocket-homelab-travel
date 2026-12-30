import { useEffect, useRef } from 'react'
import { Icon } from '../../components/icons'

// Capture the pointer on the grip only. The rest of the card stays scrollable
// and its text inputs and checkboxes keep their usual behaviour.
export function ChecklistGrip({ name, index, move }: {
  name: string
  index: number
  move: (to: number) => void
}) {
  const cancel = useRef<() => void>(() => {})
  useEffect(() => () => cancel.current(), [])

  function begin(e: React.PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0) return
    const grip = e.currentTarget
    const grid = grip.closest<HTMLElement>('.checklist-grid')
    const scroller = grip.closest('.content')
    if (!grid) return

    const cards = Array.from(grid.children) as HTMLElement[]
    const ordered = [...cards]
    const source = cards[index]
    const id = e.pointerId
    let x = e.clientX, y = e.clientY, target = index, frame = 0
    let preview: HTMLDivElement | undefined
    let inside = false, lastTop = e.clientY - grid.getBoundingClientRect().top
    const animations = new Map<HTMLElement, Animation>()
    grip.setPointerCapture(id)

    // CSS order keeps React's cards mounted and pointer capture intact.
    // Measure layout offsets so in-flight animations never affect hit testing.
    function locate() {
      if (!grid) return
      const bounds = grid.getBoundingClientRect()
      inside = x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
      if (!inside) return
      const positions = ordered.map(card => ({ x: card.offsetLeft, y: card.offsetTop }))
      const left = x - bounds.left, top = y - bounds.top
      // Grid gaps and empty space beneath short cards belong to the nearest slot.
      let next = 0
      for (const [i, pos] of positions.entries()) {
        if (pos.y > top + 8) break
        if (pos.y !== positions[next].y || pos.x <= left + 8) next = i
      }
      // Moving different-height cards can shift a row under a stationary
      // pointer. Only cross rows in the direction the pointer travelled.
      const dy = top - lastTop
      lastTop = top
      if (next === target || (positions[next].y - positions[target].y) * dy < 0) return
      if (!dy && positions[next].y !== positions[target].y) return
      const previous = [...ordered]
      ordered.splice(target, 1)
      ordered.splice(next, 0, source)
      target = next
      ordered.forEach((card, i) => { card.style.order = String(i) })
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      previous.forEach((card, i) => {
        if (card === source) return
        const old = positions[i]
        const dx = old.x - card.offsetLeft, dy = old.y - card.offsetTop
        if (!dx && !dy) return
        animations.get(card)?.cancel()
        animations.set(card, card.animate([
          { transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' },
        ], { duration: 160, easing: 'ease-out' }))
      })
    }

    function scroll() {
      if (!scroller) return
      const { top, bottom } = scroller.getBoundingClientRect()
      const delta = y < top + 48 ? -10 : y > bottom - 48 ? 10 : 0
      if (delta) {
        const before = scroller.scrollTop
        scroller.scrollTop += delta
        if (before !== scroller.scrollTop) locate()
      }
      frame = requestAnimationFrame(scroll)
    }

    function track(event: PointerEvent) {
      if (event.pointerId !== id) return
      x = event.clientX
      y = event.clientY
      if (!preview) {
        if (Math.hypot(x - e.clientX, y - e.clientY) < 5) return
        preview = document.createElement('div')
        preview.className = 'checklist-preview'
        preview.textContent = name
        preview.setAttribute('aria-hidden', 'true')
        document.body.append(preview)
        source.classList.add('list-dragging')
        scroll()
      }
      const px = Math.min(x + 12, window.innerWidth - preview.offsetWidth - 8)
      preview.style.transform = `translate(${px}px, ${y + 12}px)`
      locate()
    }

    function finish(event: PointerEvent) {
      if (event.pointerId !== id) return
      track(event)
      stop()
      if (inside && target !== index) move(target)
    }

    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') stop()
    }

    function stop() {
      cancelAnimationFrame(frame)
      source.classList.remove('list-dragging')
      preview?.remove()
      animations.forEach(animation => animation.cancel())
      cards.forEach(card => card.style.removeProperty('order'))
      grip.removeEventListener('pointermove', track)
      grip.removeEventListener('pointerup', finish)
      grip.removeEventListener('lostpointercapture', stop)
      document.removeEventListener('keydown', escape)
      if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id)
      cancel.current = () => {}
    }
    cancel.current = stop
    grip.addEventListener('pointermove', track)
    grip.addEventListener('pointerup', finish)
    grip.addEventListener('lostpointercapture', stop)
    document.addEventListener('keydown', escape)
  }

  return <button type="button" className="icon-btn checklist-grip"
    aria-label={'Reorder ' + name} aria-keyshortcuts="ArrowUp ArrowDown"
    title="Drag or use the up and down arrows to reorder" onPointerDown={begin}
    onKeyDown={e => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        move(index + (e.key === 'ArrowUp' ? -1 : 1))
      }
    }}>
    <Icon name="grip" size={18} strokeWidth={3} />
  </button>
}
