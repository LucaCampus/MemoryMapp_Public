import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from 'react'
import type { ConfiguredUser } from '../data/mapConfig'

const AnimatedUserAvatar = lazy(() => import('./AnimatedUserAvatar.tsx').then((module) => ({
  default: module.AnimatedUserAvatar,
})))

type UserAvatarProps = {
  animated?: boolean
  className?: string
  user: ConfiguredUser
}

export function UserAvatar({ animated = true, className = '', user }: UserAvatarProps) {
  const fallback = <span className="user-avatar-fallback">{user.label.slice(0, 1).toUpperCase()}</span>

  return (
    <span
      className={`user-avatar ${className}`.trim()}
      style={{ backgroundColor: user.color }}
      aria-hidden="true"
    >
      <AvatarBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <AnimatedUserAvatar animated={animated} avatar={user.avatar} />
        </Suspense>
      </AvatarBoundary>
    </span>
  )
}

type AvatarBoundaryProps = { children: ReactNode; fallback: ReactNode }
type AvatarBoundaryState = { failed: boolean }

class AvatarBoundary extends Component<AvatarBoundaryProps, AvatarBoundaryState> {
  state: AvatarBoundaryState = { failed: false }

  static getDerivedStateFromError(): AvatarBoundaryState {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Impossibile mostrare l’animazione dell’avatar.', error, info)
  }

  render() {
    return this.state.failed
      ? this.props.fallback
      : this.props.children
  }
}
