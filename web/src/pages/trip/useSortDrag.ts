import { useEffect, useRef } from 'react'

export function useSortDrag(index: number, move?: (to: number) => void) {
  const dragged = useRef(false)
  const cancel = useRef<() => void>(() => {})
  useEffect(() => () => cancel.current(), [])

  function begin(e: React.PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0 || !move) return
    dragged.current = false
    const commit = move
    const heading = e.currentTarget
    const grid = heading.closest<HTMLElement>('[data-sortable]')
    if (!grid) return
    const scroller = grid.scrollHeight > grid.clientHeight ? grid : heading.closest('.content')

    const cards = Array.from(grid.children) as HTMLElement[]
    const ordered = [...cards]
    const source = cards[index]
    const id = e.pointerId
    let x = e.clientX, y = e.clientY, target = index, frame = 0
    const rect = source.getBoundingClientRect()
    const offsetX = x - rect.left, offsetY = y - rect.top
    const tilt = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1.5
    const touch = e.pointerType === 'touch'
    let preview: HTMLElement | undefined
    let inside = false, lastTop = e.clientY - grid.getBoundingClientRect().top + grid.scrollTop
    const animations = new Map<HTMLElement, Animation>()
    if (!touch) heading.setPointerCapture(id)

    // CSS order keeps React's cards mounted and pointer capture intact.
    // Measure layout offsets so in-flight animations never affect hit testing.
    function locate() {
      if (!grid) return
      const bounds = grid.getBoundingClientRect()
      inside = x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
      if (!inside) return
      const positions = ordered.map(card => ({ x: card.offsetLeft, y: card.offsetTop }))
      const left = x - bounds.left, top = y - bounds.top + grid.scrollTop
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
      if (!tilt) return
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

    function position() {
      if (!preview) return
      preview.style.transform = `translate(${x - offsetX}px, ${y - offsetY}px) rotate(${tilt}deg)`
      locate()
    }

    function lift() {
      if (touch) heading.setPointerCapture(id)
      dragged.current = true
      preview = source.cloneNode(true) as HTMLElement
      preview.inert = true
      preview.setAttribute('aria-hidden', 'true')
      preview.classList.add('sort-preview')
      preview.style.width = rect.width + 'px'
      preview.style.transformOrigin = `${offsetX}px ${offsetY}px`
      document.body.append(preview)
      source.classList.add('sort-dragging')
      position()
      scroll()
    }

    // Let a swipe scroll until a long press has lifted the card.
    const hold = touch ? window.setTimeout(lift, 300) : undefined
    function onTouchMove(event: TouchEvent) {
      if (event.touches.length > 1) stop()
      else if (preview && event.cancelable) event.preventDefault()
    }

    function track(event: PointerEvent) {
      if (event.pointerId !== id) return
      x = event.clientX
      y = event.clientY
      if (preview) position()
      else if (Math.hypot(x - e.clientX, y - e.clientY) >= (touch ? 9 : 5)) {
        if (touch) stop()
        else lift()
      }
    }

    function finish(event: PointerEvent) {
      if (event.pointerId !== id) return
      if (preview) track(event)
      stop()
      if (inside && target !== index) commit(target)
    }

    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') stop()
    }

    function stop() {
      window.clearTimeout(hold)
      heading.removeEventListener('touchmove', onTouchMove)
      heading.removeEventListener('pointercancel', stop)
      cancelAnimationFrame(frame)
      source.classList.remove('sort-dragging')
      preview?.remove()
      animations.forEach(animation => animation.cancel())
      cards.forEach(card => card.style.removeProperty('order'))
      heading.removeEventListener('pointermove', track)
      heading.removeEventListener('pointerup', finish)
      heading.removeEventListener('lostpointercapture', stop)
      document.removeEventListener('keydown', escape)
      if (heading.hasPointerCapture(id)) heading.releasePointerCapture(id)
      cancel.current = () => {}
    }
    cancel.current = stop
    if (touch) heading.addEventListener('touchmove', onTouchMove, { passive: false })
    heading.addEventListener('pointercancel', stop)
    heading.addEventListener('pointermove', track)
    heading.addEventListener('pointerup', finish)
    heading.addEventListener('lostpointercapture', stop)
    document.addEventListener('keydown', escape)
  }

  if (!move) return {}
  return {
    'aria-keyshortcuts': 'ArrowUp ArrowDown',
    'aria-description': 'Drag or use the up and down arrows to reorder',
    onPointerDown: begin,
    onClickCapture(e: React.MouseEvent<HTMLButtonElement>) {
      // The browser can dispatch a click after pointerup, even on a cancelled drag.
      if (dragged.current && e.detail !== 0) e.stopPropagation()
    },
    onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        move(index + (e.key === 'ArrowUp' ? -1 : 1))
      }
    },
  }
}
