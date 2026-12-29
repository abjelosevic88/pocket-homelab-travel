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
    const grid = grip.closest('.checklist-grid')
    const scroller = grip.closest('.content')
    if (!grid) return

    const cards = Array.from(grid.children)
    const source = cards[index]
    const id = e.pointerId
    let x = e.clientX, y = e.clientY, target = -1, frame = 0
    grip.setPointerCapture(id)

    function locate() {
      const card = document.elementFromPoint(x, y)?.closest('.checklist-grid > *')
      const next = card ? cards.indexOf(card) : -1
      if (next === target) return
      cards[target]?.classList.remove('drop-before', 'drop-after')
      target = next
      if (target >= 0 && target !== index) {
        cards[target].classList.add(target < index ? 'drop-before' : 'drop-after')
      }
    }

    function scroll() {
      if (!scroller) return
      const { top, bottom } = scroller.getBoundingClientRect()
      const delta = y < top + 48 ? -10 : y > bottom - 48 ? 10 : 0
      if (delta) {
        scroller.scrollTop += delta
        locate()
      }
      frame = requestAnimationFrame(scroll)
    }

    function track(event: PointerEvent) {
      if (event.pointerId !== id) return
      x = event.clientX
      y = event.clientY
      if (!source.classList.contains('list-dragging')) {
        if (Math.hypot(x - e.clientX, y - e.clientY) < 5) return
        source.classList.add('list-dragging')
        scroll()
      }
      locate()
    }

    function finish(event: PointerEvent) {
      if (event.pointerId !== id) return
      track(event)
      stop()
      if (target >= 0 && target !== index) move(target)
    }

    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') stop()
    }

    function stop() {
      cancelAnimationFrame(frame)
      source.classList.remove('list-dragging')
      cards[target]?.classList.remove('drop-before', 'drop-after')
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
