import { createRequestInit } from './request-init'

const API_URL = import.meta.env.VITE_API_URL

if (!API_URL) {
  throw new Error('Missing VITE_API_URL. Set it in apps/web/.env.local or your environment.')
}

type ApiRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: Record<string, string | number | boolean | undefined>
  body?: unknown
  headers?: HeadersInit
  signal?: AbortSignal
}

const REQUEST_TIMEOUT_MS = 30_000

function createRequestSignal(signal?: AbortSignal) {
  const controller = new AbortController()
  const timeoutId = globalThis.setTimeout(() => controller.abort(new Error('Request timed out')), REQUEST_TIMEOUT_MS)
  const abort = () => controller.abort(signal?.reason)

  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort, { once: true })

  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timeoutId)
      signal?.removeEventListener('abort', abort)
    },
  }
}

export class ApiError extends Error {
  status: number
  details?: unknown

  constructor(message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

function buildUrl(path: string, query?: ApiRequestOptions['query']) {
  const base = API_URL.endsWith('/') ? API_URL.slice(0, -1) : API_URL
  const normalized = path.startsWith('/') ? path : `/${path}`
  const url = new URL(`${base}${normalized}`)

  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value === undefined) return
      url.searchParams.set(key, String(value))
    })
  }

  return url.toString()
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { method = 'GET', query, body, headers, signal } = options
  const requestSignal = createRequestSignal(signal)
  try {
    const requestInit = createRequestInit({ method, body, headers, signal: requestSignal.signal })
    const response = await fetch(buildUrl(path, query), requestInit)

    const contentType = response.headers.get('content-type')
    const isJson = contentType?.includes('application/json')
    const payload = isJson ? await response.json() : await response.text()

    if (!response.ok) {
      throw new ApiError(`Request failed with status ${response.status}`, response.status, payload)
    }

    return payload as T
  } finally {
    requestSignal.cleanup()
  }
}
