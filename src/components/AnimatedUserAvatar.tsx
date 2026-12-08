import { useEffect, useRef } from 'react'
import lottie from 'lottie-web/build/player/lottie_light'
import type { ConfiguredUser } from '../data/mapConfig.ts'

type AnimatedUserAvatarProps = {
  animated: boolean
  avatar: ConfiguredUser['avatar']
}

export function AnimatedUserAvatar({ animated, avatar }: AnimatedUserAvatarProps) {
  const containerRef = useRef<HTMLSpanElement | null>(null)

  useEffect(() => {
    if (!containerRef.current) return

    const container = containerRef.current
    let cancelled = false
    let animation: import('lottie-web').AnimationItem | undefined
    let visible = typeof IntersectionObserver === 'undefined'
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncPlayback = () => {
      if (animated && visible && !document.hidden && !reducedMotion.matches) animation?.play()
      else animation?.pause()
    }
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting)
      syncPlayback()
    })
    observer?.observe(container)
    document.addEventListener('visibilitychange', syncPlayback)
    reducedMotion.addEventListener('change', syncPlayback)

    void loadAvatarData(avatar).then((animationData) => {
      if (cancelled) return
      animation = lottie.loadAnimation({
        animationData: structuredClone(animationData),
        autoplay: false,
        container,
        loop: animated,
        renderer: 'svg',
        rendererSettings: { progressiveLoad: true },
      })
      syncPlayback()
    }).catch((error) => {
      console.error('Impossibile caricare l’animazione dell’avatar.', error)
    })

    return () => {
      cancelled = true
      observer?.disconnect()
      document.removeEventListener('visibilitychange', syncPlayback)
      reducedMotion.removeEventListener('change', syncPlayback)
      animation?.destroy()
    }
  }, [animated, avatar])

  return (
    <span
      ref={containerRef}
      style={{ display: 'block', height: '100%', width: '100%' }}
    />
  )
}

function loadAvatarData(avatar: ConfiguredUser['avatar']): Promise<unknown> {
  return avatar === 'pink'
    ? import('../assets/defaultAvatar_pink.json').then((module) => module.default)
    : import('../assets/defaultAvatar_purple.json').then((module) => module.default)
}
