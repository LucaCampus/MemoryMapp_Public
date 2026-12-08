import { useEffect, useRef } from 'react'
import lottie from 'lottie-web/build/player/lottie_light'
import animationData from '../assets/likeAnimation.json'

export function LikeAnimation({ onComplete }: { onComplete: () => void }) {
  const containerRef = useRef<HTMLSpanElement>(null)
  const onCompleteRef = useRef(onComplete)

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const timeout = window.setTimeout(() => onCompleteRef.current(), 500)
      return () => window.clearTimeout(timeout)
    }

    const animation = lottie.loadAnimation({
      animationData: structuredClone(animationData),
      autoplay: true,
      container,
      loop: false,
      renderer: 'svg',
    })
    const finish = () => onCompleteRef.current()
    animation.addEventListener('complete', finish)
    animation.playSegments([animationData.ip, (animationData.ip + animationData.op) / 2], true)
    return () => {
      animation.removeEventListener('complete', finish)
      animation.destroy()
    }
  }, [])

  return <span ref={containerRef} className="lightbox-like-animation" aria-hidden="true" />
}
