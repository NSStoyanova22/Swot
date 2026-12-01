import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  Copy,
  ChevronDown,
  FileDown,
  Save,
} from 'lucide-react'

import { getMe, updatePreferences } from '@/api/me'
import { getCalendarFeedStatus, regenerateCalendarFeed } from '@/api/calendar-feed'
import { ApiError } from '@/api/client'
import type { UpdatePreferencesDto } from '@/api/dtos'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { useFocusSoundPreferences } from '@/hooks/use-focus-sound-preferences'
import { type ThemeName, useTheme } from '@/hooks/use-theme'
import { generateAccentShades, normalizeHexColor } from '@/theme/accent'
import { normalizeTheme } from '@/theme/applyTheme'

function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  id: string
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="scroll-mt-24 border-b border-border/70 py-6 first:pt-0 last:border-b-0">
      <div className="mb-5">
        <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">{title}</h2>
        {description ? <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}

function SettingsSwitch({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string
  label: string
  description?: string
  checked: boolean
  onChange: () => void
}) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-1">
      <div className="min-w-0">
        <p id={`${id}-label`} className="text-sm font-medium">{label}</p>
        {description ? <p id={`${id}-description`} className="mt-0.5 text-sm leading-5 text-muted-foreground">{description}</p> : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-description` : undefined}
        onClick={onChange}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${checked ? 'border-primary bg-primary' : 'border-input bg-muted'}`}
      >
        <span className={`h-5 w-5 rounded-full bg-background shadow-sm transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
        <span className="sr-only">{checked ? 'On' : 'Off'}</span>
      </button>
    </div>
  )
}

const weekdayOrder: Array<{ day: string; weekday: number }> = [
  { day: 'Mon', weekday: 1 },
  { day: 'Tue', weekday: 2 },
  { day: 'Wed', weekday: 3 },
  { day: 'Thu', weekday: 4 },
  { day: 'Fri', weekday: 5 },
  { day: 'Sat', weekday: 6 },
  { day: 'Sun', weekday: 7 },
]

const defaultForm: UpdatePreferencesDto = {
  settings: {
    cutoffTime: '05:00',
    soundsEnabled: true,
    shortSessionMinutes: 10,
    longSessionMinutes: 50,
    breakSessionMinutes: 25,
    adaptiveEnabled: true,
    riskEnabled: true,
    riskThresholdMode: 'score',
    riskScoreThreshold: 70,
    riskGradeThresholdByScale: {
      bulgarian: 4.5,
      german: 3.5,
      percentage: 70,
    },
    riskLookback: 'currentTerm',
    riskMinDataPoints: 2,
    riskUseTermFinalIfAvailable: true,
    riskShowOnlyIfBelowThreshold: true,
    celebrationEnabled: true,
    celebrationScoreThreshold: 90,
    celebrationCooldownHours: 24,
    celebrationShowFor: 'all',
  },
  targets: weekdayOrder.map(({ weekday }) => ({ weekday, targetMinutes: 90 })),
  uiPreferences: {
    workspaceName: 'Study Hub',
    avatar: 'S',
    accentColor: '#3b82f6',
    dashboardBackground:
      'radial-gradient(circle at 0% 0%, rgba(219, 234, 254, 0.7), transparent 38%), radial-gradient(circle at 95% 10%, rgba(224, 242, 254, 0.7), transparent 34%)',
    themePreset: 'system',
    widgetStyle: 'soft',
    layoutDensity: 'comfortable',
  },
}

function createFormFromMe(meData: Awaited<ReturnType<typeof getMe>>): UpdatePreferencesDto {
  const settings = meData.settings
  const targetsByWeekday = new Map(meData.targets.map((target) => [target.weekday, target.targetMinutes]))
  const uiPreferences = meData.uiPreferences ?? defaultForm.uiPreferences

  return {
    settings: {
      cutoffTime: settings?.cutoffTime ?? '05:00',
      soundsEnabled: settings?.soundsEnabled ?? true,
      shortSessionMinutes: settings?.shortSessionMinutes ?? 10,
      breakSessionMinutes: settings?.breakSessionMinutes ?? 25,
      longSessionMinutes: settings?.longSessionMinutes ?? 50,
      adaptiveEnabled: settings?.adaptiveEnabled ?? true,
      riskEnabled: settings?.riskEnabled ?? true,
      riskThresholdMode: settings?.riskThresholdMode ?? 'score',
      riskScoreThreshold: settings?.riskScoreThreshold ?? 70,
      riskGradeThresholdByScale: {
        bulgarian: settings?.riskGradeThresholdByScale?.bulgarian ?? 4.5,
        german: settings?.riskGradeThresholdByScale?.german ?? 3.5,
        percentage: settings?.riskGradeThresholdByScale?.percentage ?? 70,
      },
      riskLookback: settings?.riskLookback ?? 'currentTerm',
      riskMinDataPoints: settings?.riskMinDataPoints ?? 2,
      riskUseTermFinalIfAvailable: settings?.riskUseTermFinalIfAvailable ?? true,
      riskShowOnlyIfBelowThreshold: settings?.riskShowOnlyIfBelowThreshold ?? true,
      celebrationEnabled: settings?.celebrationEnabled ?? true,
      celebrationScoreThreshold: settings?.celebrationScoreThreshold ?? 90,
      celebrationCooldownHours: settings?.celebrationCooldownHours ?? 24,
      celebrationShowFor: settings?.celebrationShowFor ?? 'all',
    },
    targets: weekdayOrder.map(({ weekday }) => ({
      weekday,
      targetMinutes: targetsByWeekday.get(weekday) ?? 90,
    })),
    uiPreferences: {
      ...uiPreferences,
      themePreset: normalizeTheme(uiPreferences.themePreset),
    },
  }
}

export function SettingsPage() {
  const { toast } = useToast()
  const { preferences: soundPrefs, updatePreferences: updateSoundPrefs } = useFocusSoundPreferences()
  const { theme, setTheme, options: themeOptions } = useTheme()
  const queryClient = useQueryClient()
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: ({ signal }) => getMe(signal),
  })

  const [form, setForm] = useState<UpdatePreferencesDto>(defaultForm)
  const [savedForm, setSavedForm] = useState<UpdatePreferencesDto | null>(null)
  const [soundDraft, setSoundDraft] = useState(soundPrefs)
  const [savedSoundDraft, setSavedSoundDraft] = useState(soundPrefs)
  const [isInitialized, setIsInitialized] = useState(false)
  const [calendarFeedToken, setCalendarFeedToken] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [downloadingReport, setDownloadingReport] = useState(false)
  const [confirmRegenerateOpen, setConfirmRegenerateOpen] = useState(false)
  const [showDebug, setShowDebug] = useState(false)

  const calendarFeedStatusQuery = useQuery({
    queryKey: ['calendar-feed-status'],
    queryFn: ({ signal }) => getCalendarFeedStatus(signal),
  })
  const calendarFeedMutation = useMutation({
    mutationFn: regenerateCalendarFeed,
    onSuccess: ({ token }) => {
      setCalendarFeedToken(token)
      setCopied(false)
      queryClient.setQueryData(['calendar-feed-status'], { configured: true })
      toast({
        variant: 'success',
        title: calendarFeedStatusQuery.data?.configured ? 'Calendar link regenerated' : 'Calendar link generated',
        description: 'Save the new link now. Any previous feed link has been revoked.',
      })
    },
    onError: () => toast({ variant: 'error', title: 'Could not generate calendar link' }),
  })
  const calendarFeedUrl = useMemo(() => {
    const apiUrl = import.meta.env.VITE_API_URL as string | undefined
    if (!apiUrl || !calendarFeedToken) return ''
    const base = apiUrl.endsWith('/') ? apiUrl.slice(0, -1) : apiUrl
    return `${base}/calendar.ics?token=${encodeURIComponent(calendarFeedToken)}`
  }, [calendarFeedToken])

  useEffect(() => {
    if (!meQuery.data) return
    if (!isInitialized) {
      const nextForm = createFormFromMe(meQuery.data)
      setForm(nextForm)
      setSavedForm(nextForm)
      if (import.meta.env.DEV && showDebug) {
        console.debug('[settings] loaded settings object', {
          meSettings: meQuery.data.settings,
          targets: meQuery.data.targets,
          uiPreferences: meQuery.data.uiPreferences,
          mappedForm: nextForm,
        })
      }
      setIsInitialized(true)
    }
  }, [isInitialized, meQuery.data, showDebug])

  useEffect(() => {
    if (!import.meta.env.DEV || !showDebug) return
    if (!isInitialized || !meQuery.data) return
    console.debug('[settings] loaded settings object', {
      meSettings: meQuery.data.settings,
      targets: meQuery.data.targets,
      uiPreferences: meQuery.data.uiPreferences,
      mappedForm: form,
    })
  }, [isInitialized, meQuery.data, showDebug])

  const mutation = useMutation({
    mutationFn: updatePreferences,
    onSuccess: (updated) => {
      updateSoundPrefs(soundDraft)
      setSavedSoundDraft(soundDraft)
      queryClient.setQueryData(['me'], updated)
      queryClient.invalidateQueries({ queryKey: ['streak'] })
      queryClient.invalidateQueries({ queryKey: ['productivity'] })
      queryClient.invalidateQueries({ queryKey: ['timer-recommendation'] })
      setForm(createFormFromMe(updated))
      setSavedForm(createFormFromMe(updated))
      toast({
        variant: 'success',
        title: 'Settings saved',
        description: 'Your preferences were updated successfully.',
      })
    },
    onError: (error) => {
      const message =
        error instanceof ApiError &&
        typeof error.details === 'object' &&
        error.details !== null &&
        'error' in error.details &&
        typeof (error.details as { error?: unknown }).error === 'string'
          ? String((error.details as { error: string }).error)
          : error instanceof ApiError
            ? `Request failed (${error.status})`
            : 'Could not save preferences. Please try again.'
      toast({
        variant: 'error',
        title: 'Save failed',
        description: message,
      })
    },
  })

  const fieldErrors = useMemo(() => {
    const errors: Partial<Record<string, string>> = {}
    const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/
    if (!timePattern.test(form.settings.cutoffTime)) {
      errors.cutoffTime = 'Use HH:MM format.'
    }

    if (!Number.isFinite(form.settings.shortSessionMinutes) || form.settings.shortSessionMinutes <= 0) {
      errors.shortSessionMinutes = 'Must be greater than 0.'
    }
    if (!Number.isFinite(form.settings.breakSessionMinutes) || form.settings.breakSessionMinutes <= 0) {
      errors.breakSessionMinutes = 'Must be greater than 0.'
    }
    if (!Number.isFinite(form.settings.longSessionMinutes) || form.settings.longSessionMinutes <= 0) {
      errors.longSessionMinutes = 'Must be greater than 0.'
    }

    const invalidTarget = form.targets.some((item) => !Number.isFinite(item.targetMinutes) || item.targetMinutes < 0)
    if (invalidTarget) {
      errors.targets = 'Daily targets must be 0 or greater.'
    }

    const riskScore = Number(form.settings.riskScoreThreshold ?? 0)
    if (!Number.isFinite(riskScore) || riskScore < 0 || riskScore > 100) {
      errors.riskScoreThreshold = 'Must be between 0 and 100.'
    }
    const bulgarian = Number(form.settings.riskGradeThresholdByScale?.bulgarian ?? 0)
    if (!Number.isFinite(bulgarian) || bulgarian < 2 || bulgarian > 6) {
      errors.riskBulgarian = 'Range: 2 to 6.'
    }
    const german = Number(form.settings.riskGradeThresholdByScale?.german ?? 0)
    if (!Number.isFinite(german) || german < 1 || german > 6) {
      errors.riskGerman = 'Range: 1 to 6.'
    }
    const percentage = Number(form.settings.riskGradeThresholdByScale?.percentage ?? 0)
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
      errors.riskPercentage = 'Range: 0 to 100.'
    }

    if (!Number.isFinite(form.settings.riskMinDataPoints ?? 0) || (form.settings.riskMinDataPoints ?? 0) < 1) {
      errors.riskMinDataPoints = 'Must be at least 1.'
    }

    if (!Number.isFinite(form.settings.celebrationScoreThreshold ?? 0) || (form.settings.celebrationScoreThreshold ?? 0) < 0 || (form.settings.celebrationScoreThreshold ?? 0) > 100) {
      errors.celebrationScoreThreshold = 'Must be between 0 and 100.'
    }
    if (!Number.isFinite(form.settings.celebrationCooldownHours ?? 0) || (form.settings.celebrationCooldownHours ?? 0) < 1) {
      errors.celebrationCooldownHours = 'Must be at least 1.'
    }

    return errors
  }, [form])

  const validationError = useMemo(() => {
    const firstError = Object.values(fieldErrors).find((value) => Boolean(value))
    return firstError ?? null
  }, [fieldErrors])

  const canSave = !validationError && !mutation.isPending
  const hasUnsavedChanges = Boolean(savedForm && (
    JSON.stringify(form) !== JSON.stringify(savedForm) ||
    JSON.stringify(soundDraft) !== JSON.stringify(savedSoundDraft)
  ))

  useEffect(() => {
    if (!hasUnsavedChanges) return
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const confirmSidebarNavigation = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !target.closest('aside nav button')) return
      if (!window.confirm('You have unsaved settings. Leave this page and discard them?')) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    document.addEventListener('click', confirmSidebarNavigation, true)
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload)
      document.removeEventListener('click', confirmSidebarNavigation, true)
    }
  }, [hasUnsavedChanges])

  const accentPreview = useMemo(() => {
    const normalized = normalizeHexColor(form.uiPreferences?.accentColor)
    if (!normalized) return null
    return generateAccentShades(normalized)
  }, [form.uiPreferences?.accentColor])

  const applyPreset = () => {
    setForm((current) => ({
      ...current,
      settings: {
        ...current.settings,
        shortSessionMinutes: 10,
        breakSessionMinutes: 25,
        longSessionMinutes: 50,
      },
    }))
  }

  const handleSave = () => {
    if (validationError) return
    if (import.meta.env.DEV && showDebug) {
      console.debug('[settings] outgoing updatePreferences payload', form)
    }
    if (form.uiPreferences?.themePreset) {
      setTheme(form.uiPreferences.themePreset as ThemeName)
    }
    mutation.mutate(form)
  }

  const handleCopy = async () => {
    if (!calendarFeedUrl) {
      toast({
        variant: 'error',
        title: 'Link unavailable',
        description: 'Calendar feed URL could not be generated in this environment.',
      })
      return
    }
    try {
      await navigator.clipboard.writeText(calendarFeedUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
      toast({
        variant: 'success',
        title: 'Link copied',
        description: 'Calendar feed URL copied to clipboard.',
      })
    } catch {
      setCopied(false)
      toast({
        variant: 'error',
        title: 'Copy failed',
        description: 'Clipboard permission denied. Copy manually from the field.',
      })
    }
  }

  const handleDownloadReport = async () => {
    const apiUrl = import.meta.env.VITE_API_URL as string | undefined
    const base = apiUrl && apiUrl.length > 0
      ? (apiUrl.endsWith('/') ? apiUrl.slice(0, -1) : apiUrl)
      : (typeof window !== 'undefined' ? window.location.origin : '')
    const url = `${base}/reports/study.pdf`

    setDownloadingReport(true)
    try {
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`Report request failed (${response.status})`)
      }
      const blob = await response.blob()
      const downloadUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = 'swot-study-report.pdf'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(downloadUrl)

      toast({
        variant: 'success',
        title: 'Report ready',
        description: 'Study report PDF downloaded successfully.',
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not generate study report right now.'
      toast({
        variant: 'error',
        title: 'Download failed',
        description: message,
      })
    } finally {
      setDownloadingReport(false)
    }
  }

  if (meQuery.isPending) {
    return (
      <section className="grid gap-4 xl:grid-cols-2">
        <Card className="shadow-soft">
          <CardHeader>
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-4 w-72" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </CardContent>
        </Card>
        <Card className="shadow-soft">
          <CardHeader>
            <Skeleton className="h-6 w-28" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      </section>
    )
  }

  if (meQuery.isError || !meQuery.data) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        Could not load settings. Verify backend is running and refresh.
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-5xl pb-24">
      <header className="mb-3 border-b border-border/70 pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Preferences</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">Tune your study routine, timer, and appearance. Save your changes when you are ready.</p>
      </header>

      <SettingsSection id="study" title="Study" description="Set your weekly study goals and timer defaults.">
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-sm font-medium">Daily targets <span className="font-normal text-muted-foreground">· minutes</span></p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {weekdayOrder.map(({ day, weekday }) => (
                <label key={weekday} className="min-w-0 space-y-1.5">
                  <span className="text-sm text-muted-foreground">{day}</span>
                  <Input
                    aria-label={`${day} daily target in minutes`}
                    type="number"
                    min={0}
                    value={form.targets.find((item) => item.weekday === weekday)?.targetMinutes ?? 0}
                    onChange={(event) => {
                      const nextValue = Number(event.target.value)
                      setForm((current) => ({
                        ...current,
                        targets: current.targets.map((target) => target.weekday === weekday
                          ? { ...target, targetMinutes: Number.isNaN(nextValue) ? 0 : nextValue }
                          : target),
                      }))
                    }}
                  />
                </label>
              ))}
            </div>
            {fieldErrors.targets ? <p className="mt-2 text-sm text-destructive">{fieldErrors.targets}</p> : null}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Study day starts at</span>
              <Input
                type="time"
                value={form.settings.cutoffTime}
                aria-describedby="cutoff-help"
                onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, cutoffTime: event.target.value } }))}
              />
              <span id="cutoff-help" className="block text-sm text-muted-foreground">Sessions after midnight count toward the previous day until this time.</span>
              {fieldErrors.cutoffTime ? <span className="block text-sm text-destructive">{fieldErrors.cutoffTime}</span> : null}
            </label>
            <div>
              <p className="mb-1.5 text-sm font-medium">Quick session buttons <span className="font-normal text-muted-foreground">· minutes</span></p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['shortSessionMinutes', 'Focus 1'],
                  ['breakSessionMinutes', 'Focus 2'],
                  ['longSessionMinutes', 'Focus 3'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="min-w-0 space-y-1.5">
                    <span className="text-sm text-muted-foreground">{label}</span>
                    <Input
                      aria-label={`${label} duration in minutes`}
                      type="number"
                      min={1}
                      value={form.settings[key]}
                      onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, [key]: Number(event.target.value || 0) } }))}
                    />
                  </label>
                ))}
              </div>
              {fieldErrors.shortSessionMinutes || fieldErrors.breakSessionMinutes || fieldErrors.longSessionMinutes ? (
                <p className="mt-2 text-sm text-destructive">Enter a duration greater than zero for each button.</p>
              ) : null}
              <Button type="button" variant="ghost" size="sm" className="mt-1 -ml-3" onClick={applyPreset}>Restore 10 / 25 / 50 defaults</Button>
            </div>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection id="timer-sound" title="Timer & sound" description="Choose how the Pomodoro timer adapts and which focus sound starts by default.">
        <div className="space-y-3">
          <SettingsSwitch
            id="adaptive-pomodoro"
            label="Adaptive Pomodoro"
            description="Adjusts focus duration using your recent focus and break patterns."
            checked={form.settings.adaptiveEnabled ?? true}
            onChange={() => setForm((current) => ({ ...current, settings: { ...current.settings, adaptiveEnabled: !(current.settings.adaptiveEnabled ?? true) } }))}
          />
          <SettingsSwitch
            id="sound-effects"
            label="Timer sound effects"
            description="Play short sounds for timer actions and session completion."
            checked={form.settings.soundsEnabled ?? true}
            onChange={() => setForm((current) => ({ ...current, settings: { ...current.settings, soundsEnabled: !(current.settings.soundsEnabled ?? true) } }))}
          />
          <div className="grid gap-4 border-t border-border/60 pt-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="text-sm font-medium">Default focus sound</span>
              <select
                className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                value={soundDraft.selectedSound}
                onChange={(event) => setSoundDraft((current) => ({ ...current, selectedSound: event.target.value as typeof current.selectedSound }))}
              >
                <option value="white">White noise</option><option value="rain">Rain</option><option value="cafe">Cafe ambience</option><option value="brown">Brown noise</option><option value="youtube">YouTube lo-fi</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="flex items-center justify-between text-sm font-medium"><span>Default volume</span><span className="text-muted-foreground">{Math.round(soundDraft.volume * 100)}%</span></span>
              <Input
                type="range" min={0} max={1} step={0.01} value={soundDraft.volume}
                aria-label="Default focus sound volume"
                onChange={(event) => setSoundDraft((current) => ({ ...current, volume: Number(event.target.value) }))}
              />
            </label>
          </div>
          {soundDraft.selectedSound === 'youtube' ? (
            <details className="group border-t border-border/60 pt-3">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /> Advanced sound options
              </summary>
              <label className="mt-3 block space-y-1.5">
                <span className="text-sm font-medium">YouTube embed URL</span>
                <Input value={soundDraft.youtubeUrl} onChange={(event) => setSoundDraft((current) => ({ ...current, youtubeUrl: event.target.value }))} placeholder="https://www.youtube.com/embed/…" />
                <span className="block text-sm text-muted-foreground">Use an embed URL. It is saved with your local sound preferences.</span>
              </label>
            </details>
          ) : null}
        </div>
      </SettingsSection>

      <SettingsSection id="appearance" title="Appearance" description="Theme and accent are saved to your signed-in account and follow you across devices.">
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Theme</span>
            <select
              className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              value={form.uiPreferences?.themePreset ?? theme}
              onChange={(event) => {
                const nextTheme = event.target.value as ThemeName
                setTheme(nextTheme)
                setForm((current) => ({ ...current, uiPreferences: { ...current.uiPreferences, themePreset: nextTheme } }))
              }}
            >
              {themeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <span className="block text-sm text-muted-foreground">{themeOptions.find((option) => option.value === form.uiPreferences?.themePreset)?.description}</span>
          </label>
          <label className="flex min-h-11 items-center gap-3">
            <span className="text-sm font-medium">Accent</span>
            <Input
              className="h-11 w-16 cursor-pointer p-1"
              type="color"
              aria-label="Accent color"
              value={form.uiPreferences?.accentColor ?? '#3b82f6'}
              onChange={(event) => setForm((current) => ({ ...current, uiPreferences: { ...current.uiPreferences, accentColor: event.target.value } }))}
            />
          </label>
        </div>
        {accentPreview ? (
          <div className="mt-5 flex flex-wrap items-center gap-4 rounded-lg bg-muted/40 p-3">
            <div className="flex items-center gap-2" aria-label="Theme and accent preview">
              <span className="h-7 w-7 rounded-full border border-border bg-background" />
              <span className="h-7 w-7 rounded-full bg-primary" />
              <span className="h-2 w-24 overflow-hidden rounded-full bg-muted"><span className="block h-full w-2/3 rounded-full bg-primary" /></span>
              <Button type="button" size="sm" className="pointer-events-none">Preview</Button>
            </div>
            <div className="flex items-center gap-1.5" aria-label="Generated accent shades">
              {Object.entries(accentPreview.preview).map(([key, color]) => <span key={key} className="h-5 w-5 rounded-full border border-border/70" style={{ backgroundColor: color }} title={`${key} accent shade`} />)}
            </div>
          </div>
        ) : null}
      </SettingsSection>

      <SettingsSection id="academic-risk" title="Academic risk" description="Controls when courses are marked as needing attention. Advanced thresholds are optional.">
        <SettingsSwitch
          id="risk-tracking"
          label="Needs attention tracking"
          description="Use your grades to flag courses that may need extra focus."
          checked={form.settings.riskEnabled ?? true}
          onChange={() => setForm((current) => ({ ...current, settings: { ...current.settings, riskEnabled: !(current.settings.riskEnabled ?? true) } }))}
        />
        <details className="group mt-3 border-t border-border/60 pt-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /> Threshold and calculation options
          </summary>
          <div className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5"><span className="text-sm font-medium">Threshold mode</span>
                <select className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring" value={form.settings.riskThresholdMode ?? 'score'} onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, riskThresholdMode: event.target.value as 'score' | 'grade' } }))}>
                  <option value="score">Normalized score (0–100)</option><option value="grade">Course grade scale</option>
                </select>
                <span className="block text-sm text-muted-foreground">Choose a common score or use each course’s grading scale.</span>
              </label>
              <label className="space-y-1.5"><span className="text-sm font-medium">Lookback period</span>
                <select className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring" value={form.settings.riskLookback ?? 'currentTerm'} onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, riskLookback: event.target.value as 'currentTerm' | 'previousTerm' | 'academicYear' } }))}>
                  <option value="currentTerm">Current term</option><option value="previousTerm">Previous term</option><option value="academicYear">Academic year</option>
                </select>
                <span className="block text-sm text-muted-foreground">Grades in this period are used to calculate the signal.</span>
              </label>
            </div>
            {(form.settings.riskThresholdMode ?? 'score') === 'score' ? (
              <label className="block max-w-sm space-y-1.5"><span className="text-sm font-medium">Score threshold</span>
                <Input type="number" min={0} max={100} value={form.settings.riskScoreThreshold ?? 70} onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, riskScoreThreshold: Number(event.target.value || 0) } }))} />
                <span className="block text-sm text-muted-foreground">Courses below this score can be flagged.</span>
                {fieldErrors.riskScoreThreshold ? <span className="block text-sm text-destructive">{fieldErrors.riskScoreThreshold}</span> : null}
              </label>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {([
                  ['bulgarian', 'Bulgarian (2–6)', 2, 6, 0.1],
                  ['german', 'German (1–6)', 1, 6, 0.1],
                  ['percentage', 'Percentage (0–100)', 0, 100, 1],
                ] as const).map(([key, label, min, max, step]) => (
                  <label key={key} className="space-y-1.5"><span className="text-sm font-medium">{label}</span>
                    <Input type="number" min={min} max={max} step={step} value={form.settings.riskGradeThresholdByScale?.[key] ?? (key === 'bulgarian' ? 4.5 : key === 'german' ? 3.5 : 70)} onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, riskGradeThresholdByScale: { ...(current.settings.riskGradeThresholdByScale ?? { bulgarian: 4.5, german: 3.5, percentage: 70 }), [key]: Number(event.target.value || 0) } } }))} />
                  </label>
                ))}
                {fieldErrors.riskBulgarian || fieldErrors.riskGerman || fieldErrors.riskPercentage ? <p className="text-sm text-destructive">Check the grade thresholds against the displayed ranges.</p> : null}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1.5"><span className="text-sm font-medium">Minimum data points</span><Input type="number" min={1} value={form.settings.riskMinDataPoints ?? 2} onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, riskMinDataPoints: Number(event.target.value || 1) } }))} /><span className="block text-sm text-muted-foreground">Wait for this many grades before evaluating.</span>{fieldErrors.riskMinDataPoints ? <span className="text-sm text-destructive">{fieldErrors.riskMinDataPoints}</span> : null}</label>
              <SettingsSwitch id="risk-term-final" label="Prefer term final" description="Use a term final when one is available." checked={form.settings.riskUseTermFinalIfAvailable ?? true} onChange={() => setForm((current) => ({ ...current, settings: { ...current.settings, riskUseTermFinalIfAvailable: !(current.settings.riskUseTermFinalIfAvailable ?? true) } }))} />
              <SettingsSwitch id="risk-below-only" label="Show only below threshold" description="Hide courses that meet the threshold." checked={form.settings.riskShowOnlyIfBelowThreshold ?? true} onChange={() => setForm((current) => ({ ...current, settings: { ...current.settings, riskShowOnlyIfBelowThreshold: !(current.settings.riskShowOnlyIfBelowThreshold ?? true) } }))} />
            </div>
          </div>
        </details>
      </SettingsSection>

      <SettingsSection id="celebrations" title="Celebrations" description="Choose which grade milestones trigger a celebration and how often one can appear.">
        <SettingsSwitch id="celebrations-enabled" label="Enable celebrations" description="Show a brief celebration when a selected milestone is reached." checked={form.settings.celebrationEnabled ?? true} onChange={() => setForm((current) => ({ ...current, settings: { ...current.settings, celebrationEnabled: !(current.settings.celebrationEnabled ?? true) } }))} />
        <div className="mt-4 grid gap-4 border-t border-border/60 pt-4 sm:grid-cols-3">
          <label className="space-y-1.5"><span className="text-sm font-medium">Trigger</span>
            <select className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring" value={form.settings.celebrationShowFor ?? 'all'} onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, celebrationShowFor: event.target.value as 'gradeItem' | 'termFinal' | 'courseAverage' | 'all' } }))}>
              <option value="all">All milestones</option><option value="gradeItem">Grade item</option><option value="termFinal">Term final</option><option value="courseAverage">Course average increase</option>
            </select>
          </label>
          <label className="space-y-1.5"><span className="text-sm font-medium">Minimum score</span><Input type="number" min={0} max={100} value={form.settings.celebrationScoreThreshold ?? 90} onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, celebrationScoreThreshold: Number(event.target.value || 0) } }))} /><span className="block text-sm text-muted-foreground">Score required to celebrate.</span>{fieldErrors.celebrationScoreThreshold ? <span className="text-sm text-destructive">{fieldErrors.celebrationScoreThreshold}</span> : null}</label>
          <label className="space-y-1.5"><span className="text-sm font-medium">Cooldown · hours</span><Input type="number" min={1} value={form.settings.celebrationCooldownHours ?? 24} onChange={(event) => setForm((current) => ({ ...current, settings: { ...current.settings, celebrationCooldownHours: Number(event.target.value || 1) } }))} /><span className="block text-sm text-muted-foreground">Minimum time between celebrations.</span>{fieldErrors.celebrationCooldownHours ? <span className="text-sm text-destructive">{fieldErrors.celebrationCooldownHours}</span> : null}</label>
        </div>
      </SettingsSection>

      <SettingsSection id="calendar-integration" title="Calendar integration" description="Subscribe to your study sessions and planned blocks from Google Calendar, Apple Calendar, or Outlook.">
        <div className="rounded-lg bg-muted/40 p-3 text-sm leading-6 text-muted-foreground">
          This private link grants access to your calendar entries to anyone who has it. Keep it private; regenerate it to revoke the previous link.
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          {calendarFeedUrl ? <Input aria-label="Private calendar feed URL" value={calendarFeedUrl} readOnly className="min-w-0 flex-1" /> : null}
          {calendarFeedUrl ? <Button type="button" variant="secondary" className="w-full sm:w-auto" onClick={handleCopy}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? 'Copied' : 'Copy link'}</Button> : null}
          <Button
            type="button"
            variant={calendarFeedStatusQuery.data?.configured ? 'outline' : 'default'}
            className="w-full sm:w-auto"
            disabled={calendarFeedMutation.isPending || calendarFeedStatusQuery.isPending}
            onClick={() => calendarFeedStatusQuery.data?.configured ? setConfirmRegenerateOpen(true) : calendarFeedMutation.mutate()}
          >
            {calendarFeedMutation.isPending ? 'Generating…' : calendarFeedStatusQuery.data?.configured ? 'Regenerate link' : 'Generate link'}
          </Button>
        </div>
        {calendarFeedStatusQuery.data?.configured && !calendarFeedUrl ? <p className="mt-2 text-sm text-muted-foreground">The link is stored securely and cannot be displayed again. Generate a replacement to copy it; the previous link will stop working.</p> : null}
      </SettingsSection>

      <SettingsSection id="reports" title="Reports" description="Download a portable summary of your study activity.">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-sm font-medium">Study report</p><p className="text-sm text-muted-foreground">Totals, streaks, course breakdown, charts, and recent sessions.</p></div>
          <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={handleDownloadReport} disabled={downloadingReport}><FileDown className="h-4 w-4" />{downloadingReport ? 'Preparing report…' : 'Download PDF'}</Button>
        </div>
      </SettingsSection>

      {validationError || mutation.isError ? (
        <div role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {validationError ?? 'Could not save preferences. Please try again.'}
        </div>
      ) : null}
      {import.meta.env.DEV ? (
        <div className="mt-3 text-right"><Button type="button" variant="ghost" size="sm" onClick={() => setShowDebug((value) => !value)}>{showDebug ? 'Hide debug' : 'Show debug'}</Button></div>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-background/95 px-4 py-3 backdrop-blur-md md:left-64 md:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <p aria-live="polite" className="min-w-0 text-sm text-muted-foreground">
            {hasUnsavedChanges ? 'Unsaved changes' : mutation.isSuccess ? 'Changes saved' : 'All changes saved'}
          </p>
          <Button type="button" onClick={handleSave} disabled={!canSave || !hasUnsavedChanges} className="min-w-32 shrink-0">
            <Save className="h-4 w-4" />{mutation.isPending ? 'Saving…' : 'Save settings'}
          </Button>
        </div>
      </div>

      <Dialog open={confirmRegenerateOpen} onOpenChange={setConfirmRegenerateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Regenerate calendar link?</DialogTitle>
            <DialogDescription>This immediately revokes the current link. Calendar apps using it will stop syncing until you replace their subscription with the new link.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col-reverse sm:flex-row">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setConfirmRegenerateOpen(false)}>Keep current link</Button>
            <Button type="button" className="w-full sm:w-auto" disabled={calendarFeedMutation.isPending} onClick={() => { setConfirmRegenerateOpen(false); calendarFeedMutation.mutate() }}>Revoke and generate</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
