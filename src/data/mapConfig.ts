export type ConfiguredUser = {
  avatar: 'pink' | 'purple'
  color: string
  id: string
  label: string
}

export const MAP_NAME = 'MemoryMapp'

// These are the only identities that can be selected in the app. Change the
// labels, avatar variants, and colors here to personalize the startup screen.
export const USERS: ConfiguredUser[] = [
  { avatar: 'pink', color: '#E85C9D', id: 'sofia', label: 'Sofia🐙' },
  { avatar: 'purple', color: '#8B5CF6', id: 'andrea', label: 'Andrea🐙' },
]

export function configuredUserById(userId: string | null): ConfiguredUser | null {
  return USERS.find((user) => user.id === userId) ?? null
}
