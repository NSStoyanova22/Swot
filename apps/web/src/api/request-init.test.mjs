import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequestInit } from './request-init.ts'

test('bodyless POST omits JSON content type and includes cookies', () => {
  const init = createRequestInit({ method: 'POST', body: undefined })
  assert.equal(init.method, 'POST')
  assert.equal(init.headers.has('Content-Type'), false)
  assert.equal(init.body, undefined)
  assert.equal(init.credentials, 'include')
})

test('JSON request body is serialized with JSON content type and cookies', () => {
  const init = createRequestInit({ method: 'POST', body: { ok: true } })
  assert.equal(init.headers.get('Content-Type'), 'application/json')
  assert.equal(init.body, '{"ok":true}')
  assert.equal(init.credentials, 'include')
})

test('FormData request preserves browser-managed content type', () => {
  const body = new FormData()
  body.append('field', 'value')
  const init = createRequestInit({ method: 'POST', body, headers: { 'Content-Type': 'application/json' } })
  assert.equal(init.headers.has('Content-Type'), false)
  assert.equal(init.body, body)
})
