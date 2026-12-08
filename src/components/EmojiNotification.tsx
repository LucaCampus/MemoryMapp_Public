import { motion } from 'framer-motion'
import type { KissEvent } from '../../shared/kiss'

type EmojiNotificationProps = {
  event: KissEvent
  onClose: () => void
  unreadCount: number
}

export function EmojiNotification({ event, onClose, unreadCount }: EmojiNotificationProps) {
  return (
    <motion.section
      className="emoji-notification"
      key={event.id}
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: -24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -24 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      <div className="emoji-notification-heading">
        <span>{event.senderLabel}</span>
        <span className="emoji-notification-count" aria-label={`${unreadCount} notifiche da leggere`}>
          {unreadCount} da leggere
        </span>
        <button type="button" className="emoji-notification-close" aria-label="Chiudi e mostra la prossima notifica" onClick={onClose}>×</button>
      </div>
      <strong className="emoji-notification-title">{event.message?.title}</strong>
      {event.message?.body && <p>{event.message.body}</p>}
    </motion.section>
  )
}
