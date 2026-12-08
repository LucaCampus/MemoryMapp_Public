import { useEffect, useEffectEvent, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { ConfiguredUser } from '../data/mapConfig'
import { UserAvatar } from './UserAvatar'
import { DEFAULT_KISS_BODY, type KissMessage } from '../../shared/kiss'

type KissAnimationProps = {
  count: number
  messages: (KissMessage | undefined)[]
  onComplete: (count: number) => void
  receiver: ConfiguredUser
  sender: ConfiguredUser
}

type Visit = { phase: 'arriving' | 'kissing' | 'leaving' | 'fading'; shown: number }

export function KissAnimation({ count, messages, onComplete, receiver, sender }: KissAnimationProps) {
  const reduceMotion = useReducedMotion()
  const [visit, setVisit] = useState<Visit>({ phase: 'arriving', shown: 0 })
  const { phase, shown } = visit
  const travelTime = reduceMotion ? 300 : 1450

  // Read new arrivals without restarting the current step on polling or map renders.
  const advanceVisit = useEffectEvent(() => {
    if (phase === 'arriving') setVisit({ phase: 'kissing', shown: 1 })
    else if (phase === 'kissing') {
      setVisit(shown < count
        ? { phase: 'kissing', shown: shown + 1 }
        : { phase: 'leaving', shown })
    } else if (phase === 'leaving') setVisit({ phase: 'fading', shown })
    else onComplete(shown)
  })

  useEffect(() => {
    const delay = phase === 'arriving' || phase === 'leaving' ? travelTime : phase === 'kissing' ? 1400 : 200
    const timeout = window.setTimeout(advanceVisit, delay)
    return () => window.clearTimeout(timeout)
  }, [phase, shown, travelTime])

  const together = phase === 'arriving' || phase === 'kissing'
  const total = phase === 'leaving' || phase === 'fading' ? shown : count
  const message = messages[Math.max(0, shown - 1)]

  return (
    <motion.section
      className="kiss-animation-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: phase === 'fading' ? 0 : 1 }}
      transition={{ duration: 0.2 }}
      role="status"
      aria-live="polite"
      aria-label={`${sender.label} ha inviato a ${receiver.label} ${total === 1 ? 'un bacio' : `${total} baci`}`}
    >
      <div className="kiss-animation-card">
        <button type="button" className="kiss-animation-close" aria-label="Chiudi messaggio"
          onClick={() => onComplete(count)}>×</button>
        <div className="kiss-animation-stage" aria-hidden="true">
          <motion.div
            className="kiss-animation-person is-sender"
            initial={reduceMotion ? { scale: 0.92 } : { x: '0%' }}
            animate={reduceMotion ? { scale: together ? 1 : 0.92 } : { x: together ? '400%' : '0%' }}
            transition={{ duration: travelTime / 1000, ease: 'easeInOut' }}
          >
            <UserAvatar className="kiss-animation-avatar" user={sender} />
          </motion.div>

          <div className="kiss-animation-affection">
            {phase === 'kissing' && shown > 0 && (
              <motion.span
                key={shown}
                className="kiss-animation-heart"
                initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.4, y: 0 }}
                animate={{ opacity: [0, 1, 1, 0], scale: reduceMotion ? 1 : [0.4, 1.2, 1, 0.7], y: reduceMotion ? 0 : -24 }}
                transition={{ duration: 0.7 }}
              >
                {'\u2665'}
              </motion.span>
            )}
            <span className="kiss-animation-counter">{'\u2665'} {shown} / {total}</span>
          </div>

          <div className="kiss-animation-person is-receiver">
            <UserAvatar className="kiss-animation-avatar" user={receiver} />
          </div>
        </div>

        <p><strong>{sender.label}</strong> ti ha inviato {total === 1 ? 'un bacio' : `${total} baci`}</p>
        {(message ? message.body : DEFAULT_KISS_BODY) &&
          <p className="kiss-animation-description">{message ? message.body : DEFAULT_KISS_BODY}</p>}
      </div>
    </motion.section>
  )
}
