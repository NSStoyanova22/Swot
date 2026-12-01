import { apiRequest } from '@/api/client'

export function getCalendarFeedStatus(signal?: AbortSignal) {
  return apiRequest<{ configured: boolean }>('/me/calendar-feed', { signal })
}

export function regenerateCalendarFeed() {
  return apiRequest<{ token: string }>('/me/calendar-feed', { method: 'POST' })
}
