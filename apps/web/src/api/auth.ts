import { apiRequest } from './client'

export type AuthUser = { id: string; email: string; name: string }
export type AuthSession = { user: AuthUser; expiresAt: string }

export function getAuthSession(signal?: AbortSignal) {
  return apiRequest<AuthSession>('/auth/session', { signal })
}

export function login(payload: { email: string; password: string }) {
  return apiRequest<AuthSession>('/auth/login', { method: 'POST', body: payload })
}

export function register(payload: { email: string; password: string; name: string }) {
  return apiRequest<AuthSession>('/auth/register', { method: 'POST', body: payload })
}

export function logout() {
  return apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST' })
}
