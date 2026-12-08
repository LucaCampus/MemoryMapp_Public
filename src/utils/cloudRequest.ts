import { describeDiagnosticError } from './diagnostics.ts'

// Bound requests so a stalled connection does not leave the UI busy forever.
export async function cloudRequest(input: RequestInfo | URL, init?: RequestInit, timeoutMs = 30_000): Promise<Response> {
  const controller = new AbortController()
  const method = init?.method ?? 'GET'
  const path = typeof input === 'string' ? new URL(input, globalThis.location?.origin ?? 'https://mapmemory.invalid').pathname
    : input instanceof URL ? input.pathname : new URL(input.url).pathname
  const startedAt = Date.now()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(input, { ...init, signal: controller.signal })
  } catch (error) {
    const context = `${method} ${path} after ${Date.now() - startedAt}ms (online: ${typeof navigator !== 'undefined' ? navigator.onLine : 'unknown'})`
    if (controller.signal.aborted) {
      throw new Error(`${context} timed out. The local memories remain on this device.`, { cause: error })
    }
    throw new Error(`${context} failed: ${describeDiagnosticError(error)}`, { cause: error })
  } finally {
    clearTimeout(timeout)
  }
}
