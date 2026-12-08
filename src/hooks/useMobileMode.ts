import { useEffect, useState } from 'react'

export function useMobileMode(): boolean {
  const [mobileMode, setMobileMode] = useState(() => isMobileViewport())

  useEffect(() => {
    const coarsePointerQuery = window.matchMedia('(pointer: coarse)')
    const narrowViewportQuery = window.matchMedia('(max-width: 900px)')
    const syncMode = () => setMobileMode(isMobileViewport())

    syncMode()
    coarsePointerQuery.addEventListener('change', syncMode)
    narrowViewportQuery.addEventListener('change', syncMode)

    return () => {
      coarsePointerQuery.removeEventListener('change', syncMode)
      narrowViewportQuery.removeEventListener('change', syncMode)
    }
  }, [])

  return mobileMode
}

function isMobileViewport(): boolean {
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    window.matchMedia('(max-width: 900px)').matches
  )
}
