import assert from 'node:assert/strict'
import test from 'node:test'
import { describeDiagnosticError } from './diagnostics.ts'

test('diagnostics explain Safari-style errors without serializing arbitrary object fields', () => {
  assert.equal(describeDiagnosticError({ name: 'NetworkError', message: 'The connection was lost', code: 19, secret: 'private' }),
    'NetworkError [code 19]: The connection was lost')
  assert.equal(describeDiagnosticError({ status: 503, error: 'Service unavailable', token: 'private' }),
    'Error (HTTP 503): Service unavailable')
})
