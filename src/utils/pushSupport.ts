export function needsHomeScreenInstall(): boolean {
  // iPadOS can identify itself as macOS. This is guidance only; capability
  // detection below remains the authority for actual push support.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return ios && !window.matchMedia('(display-mode: standalone)').matches
    && !(navigator as Navigator & { standalone?: boolean }).standalone
}

export function supportsPush(): boolean {
  return window.isSecureContext && 'Notification' in window
    && 'serviceWorker' in navigator && 'PushManager' in window
}

export async function readyPushWorker(): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('The app is still updating. Reload and try enabling alerts again.')), 12_000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export function subscriptionMatchesKey(subscription: PushSubscription, key: Uint8Array): boolean {
  const current = subscription.options.applicationServerKey
  return !!current && new Uint8Array(current).length === key.length
    && new Uint8Array(current).every((value, index) => value === key[index])
}
