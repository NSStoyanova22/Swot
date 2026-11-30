export function createRequestInit(options: {
  method: string
  body: unknown
  headers?: HeadersInit
  signal?: AbortSignal
}) {
  const { method, body, headers, signal } = options
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  const resolvedHeaders = new Headers(headers)

  if (body === undefined || isFormData) {
    resolvedHeaders.delete('Content-Type')
  } else {
    resolvedHeaders.set('Content-Type', 'application/json')
  }

  return {
    method,
    headers: resolvedHeaders,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
    signal,
    credentials: 'include' as const,
  }
}
