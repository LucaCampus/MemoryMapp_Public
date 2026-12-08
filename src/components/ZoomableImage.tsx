import { useRef, useState, type PointerEvent, type TouchEvent, type WheelEvent } from 'react'

type Zoom = { scale: number; x: number; y: number }
type Gesture =
  | { kind: 'drag'; x: number; y: number; startX: number; startY: number }
  | { kind: 'pinch'; distance: number; scale: number }

const MIN_SCALE = 1
const MAX_SCALE = 5

export function ZoomableImage({ src, alt, onLoad }: { src: string; alt: string; onLoad?: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const gestureRef = useRef<Gesture | null>(null)
  const [zoom, setZoom] = useState<Zoom>({ scale: 1, x: 0, y: 0 })

  const updateZoom = (scale: number, x = zoom.x, y = zoom.y) => {
    const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale))
    const width = containerRef.current?.clientWidth ?? 0
    const height = containerRef.current?.clientHeight ?? 0
    const maxX = width * (nextScale - 1) / 2
    const maxY = height * (nextScale - 1) / 2
    setZoom({
      scale: nextScale,
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    })
  }

  const distance = (event: TouchEvent<HTMLDivElement>) => {
    const first = event.touches[0]
    const second = event.touches[1]
    return first && second ? Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY) : 0
  }

  const startTouch = (event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length >= 2) {
      gestureRef.current = { kind: 'pinch', distance: distance(event), scale: zoom.scale }
      event.stopPropagation()
    } else if (zoom.scale > 1 && event.touches[0]) {
      gestureRef.current = {
        kind: 'drag', startX: event.touches[0].clientX, startY: event.touches[0].clientY,
        x: zoom.x, y: zoom.y,
      }
      event.stopPropagation()
    }
  }

  const moveTouch = (event: TouchEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current
    if (!gesture) return
    event.preventDefault()
    event.stopPropagation()
    if (gesture.kind === 'pinch' && event.touches.length >= 2) {
      updateZoom(gesture.scale * distance(event) / gesture.distance)
    } else if (gesture.kind === 'drag' && event.touches[0]) {
      updateZoom(zoom.scale, gesture.x + event.touches[0].clientX - gesture.startX,
        gesture.y + event.touches[0].clientY - gesture.startY)
    }
  }

  const endTouch = (event: TouchEvent<HTMLDivElement>) => {
    const wasGesturing = gestureRef.current !== null
    if (wasGesturing || zoom.scale > 1) event.stopPropagation()
    if (event.touches.length === 0) {
      gestureRef.current = null
      return
    }
    if (event.touches.length === 1 && zoom.scale > 1) {
      startTouch(event)
    } else if (wasGesturing) {
      // Keep the parent swipe handler blocked until the last pinch finger lifts.
      gestureRef.current = { kind: 'pinch', distance: 1, scale: zoom.scale }
    }
  }

  const wheelZoom = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault()
    updateZoom(zoom.scale * (event.deltaY < 0 ? 1.2 : 1 / 1.2))
  }

  const startPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || zoom.scale === 1) return
    gestureRef.current = { kind: 'drag', startX: event.clientX, startY: event.clientY, x: zoom.x, y: zoom.y }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const movePointer = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current
    if (event.pointerType !== 'mouse' || gesture?.kind !== 'drag') return
    updateZoom(zoom.scale, gesture.x + event.clientX - gesture.startX,
      gesture.y + event.clientY - gesture.startY)
  }

  return <div className="zoomable-image" ref={containerRef}
    style={{ cursor: zoom.scale > 1 ? 'grab' : 'zoom-in' }} onTouchStart={startTouch}
    onTouchMove={moveTouch} onTouchEnd={endTouch} onTouchCancel={endTouch}
    onPointerDown={startPointer} onPointerMove={movePointer}
    onPointerUp={() => { gestureRef.current = null }} onPointerCancel={() => { gestureRef.current = null }}
    onWheel={wheelZoom} onDoubleClick={(event) => { event.stopPropagation(); updateZoom(zoom.scale === 1 ? 2.5 : 1, 0, 0) }}>
    <img src={src} alt={alt} onLoad={onLoad} draggable={false}
      style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }} />
    {Math.round(zoom.scale * 100) > 100 &&
      <span className="zoomable-image-percentage">{Math.round(zoom.scale * 100)}%</span>}
  </div>
}
