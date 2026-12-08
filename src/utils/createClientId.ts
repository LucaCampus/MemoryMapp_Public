export function createClientId(prefix = 'item'): string {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID()
  }

  const values = new Uint32Array(4)
  globalThis.crypto?.getRandomValues?.(values)
  const randomPart = Array.from(values, (value) => value.toString(16).padStart(8, '0')).join('')

  return `${prefix}-${Date.now().toString(16)}-${randomPart || Math.random().toString(16).slice(2)}`
}
