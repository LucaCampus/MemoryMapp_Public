import { useCallback, useEffect, useRef, useState } from 'react'
import { COMPLAINT_TITLE, emotionEmojiFromTitle, type KissEvent, type KissMessage } from '../../shared/kiss'
import type { ConfiguredUser } from '../data/mapConfig'
import { readCloudAccessKey } from '../utils/cloudCredentials'
import { KISS_POLL_INTERVAL_MS } from '../config/timing.ts'
import { isAnimatedKiss, mergeKissQueue, nextKissBatch } from '../utils/kissQueue'
import { needsHomeScreenInstall, readyPushWorker, subscriptionMatchesKey, supportsPush } from '../utils/pushSupport'

export type KissAlertStatus =
  | 'checking'
  | 'denied'
  | 'disabled'
  | 'enabled'
  | 'unavailable'
  | 'unsupported'
  | 'install-required'

export type KissToast = {
  kind: 'error' | 'success'
  message: string
}

type UseKissesInput = {
  activeUser: ConfiguredUser | null
  deviceId: string
  receiver: ConfiguredUser | null
  pollKisses?: boolean
}

export function useKisses({ activeUser, deviceId, receiver, pollKisses = true }: UseKissesInput) {
  const [kissQueue, setKissQueue] = useState<KissEvent[]>([])
  const [complaints, setComplaints] = useState<KissEvent[]>([])
  const [lastReceivedEmotion, setLastReceivedEmotion] = useState<{ receiverId: string; emoji: string | null } | null>(null)
  const [alertStatus, setAlertStatus] = useState<KissAlertStatus>(initialAlertStatus)
  const [sending, setSending] = useState(false)
  const [toast, setToast] = useState<KissToast | null>(null)
  const completedIds = useRef(new Set<string>())
  const currentUserId = useRef(activeUser?.id ?? null)
  const pushBusy = useRef(false)
  const sendBusy = useRef(false)
  const displayedBatch = nextKissBatch(kissQueue.filter((kiss) => kiss.receiverId === activeUser?.id))
  const displayedKiss = displayedBatch[0] ?? null

  useEffect(() => {
    currentUserId.current = activeUser?.id ?? null
  }, [activeUser?.id])

  const refresh = useCallback(async () => {
    const receiverId = activeUser?.id
    const key = readCloudAccessKey()
    if (!receiverId || !key || document.visibilityState !== 'visible') return

    try {
      const response = await fetch(`/api/kisses?receiverId=${encodeURIComponent(receiverId)}`, {
        headers: authorizedHeaders(key),
      })
      if (!response.ok || currentUserId.current !== receiverId) return
      const body = await response.json() as { kisses: KissEvent[] }
      if (currentUserId.current !== receiverId) return
      setKissQueue((current) => mergeKissQueue(current, body.kisses, receiverId, completedIds.current))
      const complaintsResponse = await fetch(`/api/kisses?receiverId=${encodeURIComponent(receiverId)}&view=complaints&scope=all`, {
        headers: authorizedHeaders(key),
      })
      if (complaintsResponse.ok && currentUserId.current === receiverId) {
        const complaintsBody = await complaintsResponse.json() as { complaints: KissEvent[] }
        setComplaints(complaintsBody.complaints)
      }
      const latestResponse = await fetch(`/api/kisses?receiverId=${encodeURIComponent(receiverId)}&view=last-emotion`, {
        headers: authorizedHeaders(key),
      })
      if (latestResponse.ok && currentUserId.current === receiverId) {
        const latestBody = await latestResponse.json() as { emotion: KissEvent | null }
        setLastReceivedEmotion({ receiverId, emoji: latestBody.emotion ? emotionEmojiFromTitle(latestBody.emotion.message?.title) : null })
      }
    } catch {
      // Polling is best-effort. A later visibility change or poll retries automatically.
    }
  }, [activeUser?.id])

  useEffect(() => {
    completedIds.current.clear()
    if (!activeUser || !pollKisses) return

    const initial = window.setTimeout(() => void refresh(), 0)
    const poll = window.setInterval(() => void refresh(), KISS_POLL_INTERVAL_MS)
    const refreshVisiblePage = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const refreshFromPush = (event: MessageEvent) => {
      if (isKissPushMessage(event.data)) void refresh()
    }

    window.addEventListener('focus', refreshVisiblePage)
    document.addEventListener('visibilitychange', refreshVisiblePage)
    navigator.serviceWorker?.addEventListener('message', refreshFromPush)

    return () => {
      window.clearTimeout(initial)
      window.clearInterval(poll)
      window.removeEventListener('focus', refreshVisiblePage)
      document.removeEventListener('visibilitychange', refreshVisiblePage)
      navigator.serviceWorker?.removeEventListener('message', refreshFromPush)
    }
  }, [activeUser, refresh, pollKisses])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), toast.kind === 'success' ? 2_500 : 5_000)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const syncPushSubscription = useCallback(async (requestPermission: boolean) => {
    if (needsHomeScreenInstall()) {
      setAlertStatus('install-required')
      return
    }
    if (!supportsPush()) {
      setAlertStatus('unsupported')
      return
    }
    if (!import.meta.env.PROD) {
      setAlertStatus('unavailable')
      return
    }

    const key = readCloudAccessKey()
    if (!activeUser || !key) {
      setAlertStatus('unavailable')
      if (requestPermission) {
        setToast({ kind: 'error', message: 'Connettiti al cloud prima di attivare gli avvisi dei baci.' })
      }
      return
    }

    if (pushBusy.current) return
    pushBusy.current = true
    try {
      let permission = Notification.permission
      if (requestPermission && permission === 'default') {
        permission = await Notification.requestPermission()
      }
      if (permission === 'denied') {
        setAlertStatus('denied')
        return
      }
      if (permission !== 'granted') {
        setAlertStatus('disabled')
        return
      }

      setAlertStatus('checking')
      const configResponse = await fetch('/api/push-subscriptions', {
        headers: authorizedHeaders(key),
        signal: AbortSignal.timeout(15_000),
      })
      const config = await configResponse.json() as { configured: boolean; publicKey: string | null; error?: string }
      if (!configResponse.ok) throw new Error(config.error || 'Impossibile caricare la configurazione delle notifiche.')
      if (!config.configured || !config.publicKey) throw new Error('Le notifiche push non sono configurate.')

      const registration = await readyPushWorker()
      let existing = await registration.pushManager.getSubscription()
      const applicationServerKey = urlBase64ToUint8Array(config.publicKey)
      if (existing && !subscriptionMatchesKey(existing, applicationServerKey)) {
        if (!requestPermission) {
          setAlertStatus('disabled')
          return
        }
        await existing.unsubscribe()
        existing = null
      }
      // New subscriptions require an explicit tap, including after expiration.
      if (!existing && !requestPermission) {
        setAlertStatus('disabled')
        return
      }
      if (currentUserId.current !== activeUser.id) return
      const subscription = existing ?? await registration.pushManager.subscribe({
        applicationServerKey,
        userVisibleOnly: true,
      })
      if (currentUserId.current !== activeUser.id) return
      const saveResponse = await fetch('/api/push-subscriptions', {
        body: JSON.stringify({
          deviceId,
          subscription: subscription.toJSON(),
          userId: activeUser.id,
        }),
        headers: authorizedHeaders(key, true),
        method: 'POST',
        signal: AbortSignal.timeout(15_000),
      })
      if (!saveResponse.ok) throw new Error('Impossibile salvare l’iscrizione alle notifiche.')
      if (currentUserId.current !== activeUser.id) return

      setAlertStatus('enabled')
      if (requestPermission) {
        setToast({ kind: 'success', message: 'Gli avvisi dei baci sono attivi su questo dispositivo.' })
      }
    } catch (error) {
      console.error('Could not enable kiss alerts', error)
      setAlertStatus('unavailable')
      if (requestPermission) {
        setToast({
          kind: 'error',
          message: error instanceof Error ? error.message : 'Impossibile attivare gli avvisi. Controlla la connessione e riprova.',
        })
      }
    } finally {
      pushBusy.current = false
    }
  }, [activeUser, deviceId])

  useEffect(() => {
    if (!supportsPush() || Notification.permission !== 'granted') return
    const refreshAlerts = () => {
      if (document.visibilityState === 'visible') void syncPushSubscription(false)
    }
    const sync = window.setTimeout(refreshAlerts, 0)
    window.addEventListener('online', refreshAlerts)
    document.addEventListener('visibilitychange', refreshAlerts)
    return () => {
      window.clearTimeout(sync)
      window.removeEventListener('online', refreshAlerts)
      document.removeEventListener('visibilitychange', refreshAlerts)
    }
  }, [syncPushSubscription])

  const sendKiss = useCallback(async (message?: KissMessage): Promise<boolean> => {
    const isRequest = message?.title === COMPLAINT_TITLE
    if (!activeUser || !receiver || sendBusy.current) return false
    const key = readCloudAccessKey()
    if (!key) {
      setToast({ kind: 'error', message: `Connettiti al cloud prima di inviare ${isRequest ? 'una richiesta di modifica' : 'un messaggio'}.` })
      return false
    }

    sendBusy.current = true
    setSending(true)
    try {
      const response = await fetch('/api/kisses', {
        body: JSON.stringify({
          receiverId: isRequest ? 'andrea' : receiver.id,
          senderId: activeUser.id,
          senderLabel: activeUser.label,
          ...(message ? { message } : {}),
        }),
        headers: authorizedHeaders(key, true),
        method: 'POST',
      })
      if (!response.ok) throw new Error(await responseError(response))
      const body = await response.json() as { kiss: KissEvent }
      setToast({
        kind: 'success',
        message: isRequest ? 'Richiesta inviata.' : 'Messaggio inviato ♥',
      })
      if (isRequest) {
        setComplaints((current) => [body.kiss, ...current.filter((item) => item.id !== body.kiss.id)])
        void refresh()
      }
      return true
    } catch (error) {
      console.error('Could not send kiss', error)
      setToast({
        kind: 'error',
        message: error instanceof Error ? error.message : `Impossibile inviare ${isRequest ? 'la richiesta di modifica' : 'il messaggio'}. Riprova.`,
      })
      return false
    } finally {
      sendBusy.current = false
      setSending(false)
    }
  }, [activeUser, receiver, refresh])

  const deleteComplaint = useCallback(async (id: string): Promise<boolean> => {
    if (!activeUser) return false
    const key = readCloudAccessKey()
    if (!key) return false
    try {
      const response = await fetch('/api/kisses', {
        method: 'DELETE',
        headers: authorizedHeaders(key, true),
        body: JSON.stringify({ receiverId: complaints.find((item) => item.id === id)?.receiverId ?? activeUser.id, kissId: id }),
      })
      if (!response.ok) return false
      const result = await response.json() as { deleted: boolean }
      if (result.deleted) setComplaints((current) => current.filter((item) => item.id !== id))
      return result.deleted
    } catch {
      return false
    }
  }, [activeUser, complaints])

  const completeKiss = useCallback(async (count: number) => {
    if (!displayedKiss || !activeUser) return
    // Only acknowledge kisses actually shown. Arrivals during the walk home wait.
    const batch = displayedBatch.slice(0, count)
    const ids = new Set(batch.map((kiss) => kiss.id))
    for (const id of ids) completedIds.current.add(id)
    setKissQueue((current) => current.filter((kiss) => !ids.has(kiss.id)))

    const key = readCloudAccessKey()
    if (!key) return
    try {
      await Promise.allSettled(batch.map((kiss) => fetch('/api/kisses', {
        body: JSON.stringify({ kissId: kiss.id, receiverId: activeUser.id }),
        headers: authorizedHeaders(key, true),
        method: 'PATCH',
      })))
    } finally {
      void refresh()
    }
  }, [activeUser, displayedBatch, displayedKiss, refresh])

  return {
    activeKiss: displayedKiss,
    complaints,
    lastReceivedEmoji: lastReceivedEmotion && lastReceivedEmotion.receiverId === activeUser?.id ? lastReceivedEmotion.emoji : null,
    kissCount: displayedBatch.length,
    kissMessages: displayedBatch.map((kiss) => kiss.message),
    unreadNotificationCount: kissQueue.filter((kiss) => kiss.receiverId === activeUser?.id && !isAnimatedKiss(kiss)).length,
    alertStatus,
    completeKiss,
    deleteComplaint,
    enableAlerts: () => syncPushSubscription(true),
    sendKiss,
    sending,
    toast,
  }
}

function authorizedHeaders(key: string, json = false): Headers {
  const headers = new Headers({ Authorization: `Bearer ${key}` })
  if (json) headers.set('Content-Type', 'application/json')
  return headers
}

function initialAlertStatus(): KissAlertStatus {
  if (needsHomeScreenInstall()) return 'install-required'
  if (!supportsPush()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission === 'default') return 'disabled'
  return 'checking'
}

function isKissPushMessage(value: unknown): value is { type: 'kiss-received' } {
  return Boolean(value && typeof value === 'object' && 'type' in value && value.type === 'kiss-received')
}

async function responseError(response: Response): Promise<string> {
  try {
    const body = await response.json() as { error?: string }
    return body.error || 'Impossibile inviare il bacio. Riprova.'
  } catch {
    return 'Impossibile inviare il bacio. Riprova.'
  }
}

export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]{87}$/.test(value)) {
    throw new Error('La chiave pubblica VAPID del server non è valida. Correggi MAPMEMORY_VAPID_PUBLIC_KEY su Netlify e ripubblica l’app.')
  }
  const padding = '='.repeat((4 - value.length % 4) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  if (raw.length !== 65 || raw.charCodeAt(0) !== 4) {
    throw new Error('La chiave pubblica VAPID del server deve essere una chiave P-256 non compressa. Controlla la configurazione delle notifiche su Netlify.')
  }
  const output = new Uint8Array(new ArrayBuffer(raw.length))
  for (let index = 0; index < raw.length; index += 1) output[index] = raw.charCodeAt(index)
  return output
}
