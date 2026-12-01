import { useEffect } from 'react'

import type { UiPreferencesDto } from '@/api/dtos'
import { generateAccentShades, normalizeHexColor } from '@/theme/accent'

const legacyDefaultAccents = new Set(['#e11d77', '#1f1b1d'])

export function useUiPersonalization(prefs: UiPreferencesDto | null | undefined) {
  useEffect(() => {
    if (!prefs) return
    const root = document.documentElement
    const normalizedAccent = normalizeHexColor(prefs.accentColor)
    if (normalizedAccent && !legacyDefaultAccents.has(normalizedAccent)) {
      const shades = generateAccentShades(normalizedAccent)
      if (shades) {
        root.style.setProperty('--primary', shades.css.primary)
        root.style.setProperty('--ring', shades.css.ring)
        root.style.setProperty('--chart-1', shades.css.chart1)
        root.style.setProperty('--chart-2', shades.css.chart2)
        root.style.setProperty('--chart-3', shades.css.chart3)
        root.style.setProperty('--card-hover', shades.css.cardHover)
      }
    } else {
      root.style.removeProperty('--primary')
      root.style.removeProperty('--ring')
      root.style.removeProperty('--chart-1')
      root.style.removeProperty('--chart-2')
      root.style.removeProperty('--chart-3')
      root.style.removeProperty('--card-hover')
    }

    root.style.removeProperty('--user-bg-accent')
    root.removeAttribute('data-density')
    root.removeAttribute('data-widget-style')
  }, [prefs])
}
