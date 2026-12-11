import { type ComponentType, type ReactNode, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import {
  Award,
  CalendarDays,
  Flame,
  Goal,
  Medal,
  Sparkles,
  Timer,
} from 'lucide-react'
import { getAnalyticsPrediction } from '@/api/analytics'
import { getMe } from '@/api/me'
import { getProductivityOverview } from '@/api/productivity'
import { getSessions } from '@/api/sessions'
import { getStreakOverview } from '@/api/streak'
import type { SessionDto } from '@/api/dtos'
import { PageContainer } from '@/components/layout/page-layout'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

const sessionsQueryKey = ['sessions'] as const
const meQueryKey = ['me'] as const

type WidgetId =
  | 'today'
  | 'week'
  | 'month'
  | 'streak'
  | 'productivity'
  | 'prediction'
  | 'medals'
  | 'heatmap'

type SummaryWidgetId = Exclude<WidgetId, 'heatmap' | 'streak'>

const summaryWidgets: SummaryWidgetId[] = ['today', 'week', 'month', 'productivity', 'prediction', 'medals']

function startOfDay(date: Date) {
  const value = new Date(date)
  value.setHours(0, 0, 0, 0)
  return value
}

function addDays(date: Date, days: number) {
  const value = new Date(date)
  value.setDate(value.getDate() + days)
  return value
}

function isoWeekNumber(date: Date) {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = target.getUTCDay() || 7
  target.setUTCDate(target.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1))
  return Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

function formatMinutes(value: number) {
  if (value < 60) return `${value}m`
  const hours = Math.floor(value / 60)
  const minutes = value % 60
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`
}

function sumSessions(sessions: SessionDto[], start: Date, end: Date) {
  const startMs = start.getTime()
  const endMs = end.getTime()

  return sessions.reduce((total, session) => {
    const sessionMs = new Date(session.startTime).getTime()
    if (sessionMs < startMs || sessionMs >= endMs) return total
    return total + session.durationMinutes
  }, 0)
}

function dateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function startOfWeekMonday(date: Date) {
  const dayIndex = (date.getDay() + 6) % 7
  return addDays(date, -dayIndex)
}

function endOfWeekSunday(date: Date) {
  const dayIndex = (date.getDay() + 6) % 7
  return addDays(date, 6 - dayIndex)
}

function heatmapCellClass(minutes: number) {
  if (minutes >= 180) return 'bg-primary'
  if (minutes >= 120) return 'bg-primary/85'
  if (minutes >= 60) return 'bg-primary/70'
  if (minutes >= 30) return 'bg-primary/50'
  if (minutes > 0) return 'bg-primary/30'
  return 'bg-muted/60'
}

function Tile({
  title,
  value,
  description,
  icon: Icon,
  extra,
}: {
  title: string
  value: string
  description: string
  icon: ComponentType<{ className?: string }>
  extra?: ReactNode
}) {
  return (
    <div className="flex h-full min-h-[112px] flex-col py-2">
      <div className="flex items-center justify-between text-sm font-medium text-muted-foreground">
          {title}
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground">{value}</p>
      <div className="mt-2 flex-1 space-y-2">
        <p className="text-sm text-muted-foreground">{description}</p>
        {extra}
      </div>
    </div>
  )
}

type DashboardDeepLinkTarget = {
  nav: 'Dashboard' | 'Insights'
  anchorId: string
}

function scrollToAnchor(anchorId: string) {
  const target = document.getElementById(anchorId)
  if (!target) return false
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return true
}

export function DashboardPage({
  onDeepLink,
  pendingAnchorId,
  onPendingAnchorHandled,
}: {
  onDeepLink?: (target: DashboardDeepLinkTarget) => void
  pendingAnchorId?: string | null
  onPendingAnchorHandled?: () => void
}) {
  const [heatmapCourseId, setHeatmapCourseId] = useState('all')
  const [heatmapYear, setHeatmapYear] = useState(new Date().getFullYear())
  const [highlightedAnchorId, setHighlightedAnchorId] = useState<string | null>(null)

  const sessionsQuery = useQuery({
    queryKey: sessionsQueryKey,
    queryFn: ({ signal }) => getSessions({}, signal),
  })
  const meQuery = useQuery({
    queryKey: meQueryKey,
    queryFn: ({ signal }) => getMe(signal),
  })
  const streakQuery = useQuery({
    queryKey: ['streak'],
    queryFn: ({ signal }) => getStreakOverview(signal),
  })
  const productivityQuery = useQuery({
    queryKey: ['productivity'],
    queryFn: ({ signal }) => getProductivityOverview(signal),
  })
  const predictionQuery = useQuery({
    queryKey: ['analytics-prediction'],
    queryFn: ({ signal }) => getAnalyticsPrediction(signal),
  })
  const now = new Date()
  const todayStart = startOfDay(now)
  const tomorrow = addDays(todayStart, 1)
  const mondayOffset = (todayStart.getDay() + 6) % 7
  const weekStart = addDays(todayStart, -mondayOffset)
  const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1)

  const sessions = sessionsQuery.data ?? []
  const essentialLoading = sessionsQuery.isPending || meQuery.isPending
  const metrics = useMemo(() => {
    const todayMinutes = sumSessions(sessions, todayStart, tomorrow)
    const weekMinutes = sumSessions(sessions, weekStart, tomorrow)
    const monthMinutes = sumSessions(sessions, monthStart, tomorrow)

    const byDay = new Map<string, number>()

    sessions.forEach((session) => {
      const startedAt = new Date(session.startTime)
      const day = startOfDay(startedAt)
      const key = dateKey(day)
      byDay.set(key, (byDay.get(key) ?? 0) + session.durationMinutes)

    })

    let bronze = 0
    let silver = 0
    let gold = 0
    byDay.forEach((minutes) => {
      if (minutes >= 180) {
        gold += 1
      } else if (minutes >= 120) {
        silver += 1
      } else if (minutes >= 60) {
        bronze += 1
      }
    })

    return {
      todayMinutes,
      weekMinutes,
      monthMinutes,
      medals: { bronze, silver, gold },
    }
  }, [monthStart, sessions, todayStart, tomorrow, weekStart])

  const isoWeekday = now.getDay() === 0 ? 7 : now.getDay()
  const todayTarget = meQuery.data?.targets.find((target) => target.weekday === isoWeekday)?.targetMinutes ?? 90
  const todayProgress = Math.min(100, Math.round((metrics.todayMinutes / Math.max(todayTarget, 1)) * 100))

  const streak = streakQuery.data
  const cutoffParts = (streak?.cutoffTime ?? '05:00').split(':').map(Number)
  const cutoffMinutes = (cutoffParts[0] ?? 5) * 60 + (cutoffParts[1] ?? 0)
  const studyDateToday = new Date(now)
  if (now.getHours() * 60 + now.getMinutes() < cutoffMinutes) {
    studyDateToday.setDate(studyDateToday.getDate() - 1)
  }
  const streakActiveToday = streak?.heatmap.find((day) => day.date === dateKey(studyDateToday))?.metTarget ?? false
  const courseOptions = useMemo(() => {
    const map = new Map<string, string>()
    sessions.forEach((session) => {
      if (!map.has(session.courseId)) {
        map.set(session.courseId, session.course?.name ?? 'Unknown')
      }
    })
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }))
  }, [sessions])

  const availableYears = useMemo(() => {
    const years = new Set<number>()
    sessions.forEach((session) => years.add(new Date(session.startTime).getFullYear()))
    years.add(new Date().getFullYear())
    return Array.from(years).sort((a, b) => b - a)
  }, [sessions])

  const heatmap = useMemo(() => {
    const filtered = heatmapCourseId === 'all'
      ? sessions
      : sessions.filter((session) => session.courseId === heatmapCourseId)

    const start = startOfWeekMonday(new Date(heatmapYear, 0, 1))
    const end = endOfWeekSunday(new Date(heatmapYear, 11, 31))

    const dayMap = new Map<string, { minutes: number; sessions: number }>()
    filtered.forEach((session) => {
      const day = startOfDay(new Date(session.startTime))
      if (day.getFullYear() !== heatmapYear) return
      const key = dateKey(day)
      const current = dayMap.get(key) ?? { minutes: 0, sessions: 0 }
      dayMap.set(key, {
        minutes: current.minutes + session.durationMinutes,
        sessions: current.sessions + 1,
      })
    })

    const weeks: Array<Array<{ date: Date; inYear: boolean; minutes: number; sessions: number }>> = []
    const monthLabels: Array<{ month: string; column: number }> = []
    let column = 0

    for (let cursor = new Date(start); cursor.getTime() <= end.getTime(); cursor = addDays(cursor, 7)) {
      const weekDays: Array<{ date: Date; inYear: boolean; minutes: number; sessions: number }> = []
      for (let i = 0; i < 7; i += 1) {
        const day = addDays(cursor, i)
        const key = dateKey(day)
        const value = dayMap.get(key) ?? { minutes: 0, sessions: 0 }
        weekDays.push({
          date: day,
          inYear: day.getFullYear() === heatmapYear,
          minutes: value.minutes,
          sessions: value.sessions,
        })
      }
      if (weekDays.some((day) => day.date.getDate() === 1 && day.inYear)) {
        const labelDay = weekDays.find((day) => day.date.getDate() === 1 && day.inYear)
        if (labelDay) {
          monthLabels.push({
            month: labelDay.date.toLocaleDateString(undefined, { month: 'short' }),
            column,
          })
        }
      }
      weeks.push(weekDays)
      column += 1
    }

    return { weeks, monthLabels }
  }, [heatmapCourseId, heatmapYear, sessions])

  const tileDeepLinks: Partial<Record<WidgetId, DashboardDeepLinkTarget>> = {
    today: { nav: 'Insights', anchorId: 'insights-weekday-analysis' },
    week: { nav: 'Insights', anchorId: 'insights-weekday-analysis' },
    month: { nav: 'Insights', anchorId: 'insights-weekday-analysis' },
    productivity: { nav: 'Insights', anchorId: 'insights-study-trends' },
    prediction: { nav: 'Insights', anchorId: 'insights-recommendations' },
    heatmap: { nav: 'Dashboard', anchorId: 'dashboard-study-heatmap' },
  }

  const activateDeepLink = (widget: WidgetId) => {
    const target = tileDeepLinks[widget]
    if (!target) return

    if (target.nav === 'Dashboard') {
      const didScroll = scrollToAnchor(target.anchorId)
      if (didScroll) {
        setHighlightedAnchorId(target.anchorId)
        window.setTimeout(() => setHighlightedAnchorId((current) => (current === target.anchorId ? null : current)), 1000)
      }
      return
    }

    onDeepLink?.(target)
  }

  useEffect(() => {
    if (!pendingAnchorId) return
    const didScroll = scrollToAnchor(pendingAnchorId)
    if (didScroll) {
      setHighlightedAnchorId(pendingAnchorId)
      window.setTimeout(() => setHighlightedAnchorId((current) => (current === pendingAnchorId ? null : current)), 1000)
      onPendingAnchorHandled?.()
    }
  }, [onPendingAnchorHandled, pendingAnchorId])

  const widgetContent: Record<WidgetId, ReactNode> = {
    today: (
      <Tile
        title="Today Minutes"
        value={essentialLoading ? 'Loading…' : formatMinutes(metrics.todayMinutes)}
        description={`Target: ${formatMinutes(todayTarget)}`}
        icon={Timer}
        extra={
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-secondary">
              <div
                className="h-2 rounded-full bg-primary transition-all"
                style={{ width: `${todayProgress}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground">{todayProgress}% of daily target</p>
          </div>
        }
      />
    ),
    week: (
      <Tile
        title="Week Minutes"
        value={sessionsQuery.isPending ? 'Loading…' : formatMinutes(metrics.weekMinutes)}
        description="Monday to today"
        icon={CalendarDays}
      />
    ),
    month: (
      <Tile
        title="Month Minutes"
        value={sessionsQuery.isPending ? 'Loading…' : formatMinutes(metrics.monthMinutes)}
        description="Current month total"
        icon={Goal}
      />
    ),
    streak: (
      <Tile
        title="Streak"
        value={streakQuery.isPending ? 'Loading…' : `${streak?.currentStreak ?? 0} day${(streak?.currentStreak ?? 0) === 1 ? '' : 's'}`}
        description={`Longest: ${streak?.longestStreak ?? 0} • Missed: ${streak?.missedDays ?? 0}`}
        icon={Flame}
      />
    ),
    productivity: (
      <Tile
        title="Productivity"
        value={productivityQuery.isPending ? 'Loading…' : `${productivityQuery.data?.todayScore ?? 0}/100`}
        description={`Weekly avg: ${Math.round(productivityQuery.data?.weeklyAverage ?? 0)}`}
        icon={Goal}
        extra={
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-secondary">
              <div
                className="h-2 rounded-full bg-primary transition-all"
                style={{ width: `${productivityQuery.data?.todayScore ?? 0}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {productivityQuery.data?.explanation.summary ?? 'Productivity score updates from your sessions.'}
            </p>
          </div>
        }
      />
    ),
    prediction: (
      <Tile
        title="Tomorrow Prediction"
        value={predictionQuery.isPending ? 'Loading…' : formatMinutes(predictionQuery.data?.predictedMinutes ?? 0)}
        description={`Study probability: ${Math.round((predictionQuery.data?.studyProbability ?? 0) * 100)}%`}
        icon={Sparkles}
        extra={
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-secondary">
              <div
                className="h-2 rounded-full bg-primary transition-all"
                style={{ width: `${Math.round((predictionQuery.data?.studyProbability ?? 0) * 100)}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Confidence {predictionQuery.data?.confidenceScore ?? 0}/100
            </p>
            <p className="text-xs text-muted-foreground">
              {predictionQuery.data?.explanation ?? 'Prediction adapts as your study pattern evolves.'}
            </p>
          </div>
        }
      />
    ),
    medals: (
      <Tile
        title="Medals"
        value={`${metrics.medals.gold + metrics.medals.silver + metrics.medals.bronze}`}
        description="Daily performance awards"
        icon={Award}
        extra={
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-primary">
              <Medal className="h-3.5 w-3.5" /> G {metrics.medals.gold}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-1 text-secondary-foreground">
              <Medal className="h-3.5 w-3.5" /> S {metrics.medals.silver}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/5 px-2 py-1 text-primary/80">
              <Medal className="h-3.5 w-3.5" /> B {metrics.medals.bronze}
            </span>
          </div>
        }
      />
    ),
    heatmap: (
      <Card
        hoverEffect={false}
        id="dashboard-study-heatmap"
        className={cn(
          'h-fit',
          highlightedAnchorId === 'dashboard-study-heatmap' &&
            'evidence-highlight-pulse ring-2 ring-primary ring-offset-2 ring-offset-background',
        )}
      >
        <CardHeader className="p-4 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Study Heatmap</CardTitle>
              <CardDescription>
                GitHub-style year view. Hover cells for minutes and sessions.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
                value={heatmapCourseId}
                onChange={(event) => setHeatmapCourseId(event.target.value)}
              >
                <option value="all">All courses</option>
                {courseOptions.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.name}
                  </option>
                ))}
              </select>
              <select
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
                value={String(heatmapYear)}
                onChange={(event) => setHeatmapYear(Number(event.target.value))}
              >
                {availableYears.map((year) => (
                  <option key={year} value={String(year)}>
                    {year}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="border-t border-border/50 p-2">
          {heatmap.weeks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No study data yet.</p>
          ) : (
            <div className="overflow-x-auto pb-1">
              <div className="w-max text-[11px] text-muted-foreground">
                <div
                  className="relative mb-1 h-4"
                  style={{ width: `${heatmap.weeks.length * 14 + (heatmap.weeks.length - 1) * 4}px` }}
                >
                  {heatmap.monthLabels.map((label) => (
                    <span
                      key={`${label.month}-${label.column}`}
                      className="absolute top-0 whitespace-nowrap"
                      style={{ left: `${label.column * 18}px` }}
                    >
                      {label.month}
                    </span>
                  ))}
                </div>
                <div className="flex gap-1">
                  {heatmap.weeks.map((week, weekIndex) => (
                    <div key={weekIndex} className="grid w-3.5 shrink-0 grid-rows-7 gap-1">
                    {week.map((day, dayIndex) => (
                      <div
                        key={`${weekIndex}-${dayIndex}`}
                        title={`${day.date.toLocaleDateString()}: ${day.minutes} min, ${day.sessions} session${day.sessions === 1 ? '' : 's'}`}
                        className={cn(
                          'heatmap-cell h-3.5 w-3.5 rounded-[3px] transition-all hover:scale-125 hover:ring-1 hover:ring-ring/60',
                          day.inYear ? heatmapCellClass(day.minutes) : 'bg-transparent',
                        )}
                        style={{ animationDelay: `${(weekIndex * 7 + dayIndex) * 3}ms` }}
                      />
                    ))}
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-muted/60" /> 0 min</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-primary/30" /> 1-29</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-primary/50" /> 30-59</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-primary/70" /> 60-119</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-primary/85" /> 120-179</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-primary" /> 180+</span>
                <Badge variant="outline">Cutoff: {streak?.cutoffTime ?? '05:00'}</Badge>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    ),

  }

  return (
    <PageContainer className="space-y-3 py-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
              {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
            </h1>
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-border/60 px-2.5 py-1 text-sm font-medium text-muted-foreground"
              aria-label={`${streak?.currentStreak ?? 0} day study streak${streakActiveToday ? ', active today' : ''}`}
              title={streakActiveToday ? 'Streak active today' : 'Today’s streak target is not met yet'}
            >
              <Flame className={cn('h-4 w-4', streakActiveToday ? 'fill-primary text-primary' : 'fill-none')} />
              {streak?.currentStreak ?? 0}
            </span>
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <CalendarDays className="h-4 w-4 text-primary" />
            <span>Calendar week {isoWeekNumber(now)}</span>
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {sessionsQuery.isError || meQuery.isError || streakQuery.isError || productivityQuery.isError || predictionQuery.isError ? (
          <p role="alert" className="text-sm text-muted-foreground">
            Some dashboard data could not be loaded. The available sections remain usable; retry from the affected page if needed.
          </p>
        ) : null}
        <section aria-label="Study overview" className="rounded-2xl border border-border/60 bg-card/60 px-4 py-2 md:px-6">
          <div className="grid grid-cols-1 items-start gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
            {summaryWidgets.map((widget) => {
              const isInteractive = Boolean(tileDeepLinks[widget])
              return (
                <motion.div
                  layout
                  key={widget}
                  className={cn(
                    'relative rounded-xl px-2 py-2 transition-colors duration-200 hover:bg-primary/5 hover:ring-1 hover:ring-inset hover:ring-primary/20 sm:py-3',
                    isInteractive &&
                      'cursor-pointer focus-visible:outline-none focus-visible:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary/35 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                  )}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  role={isInteractive ? 'link' : undefined}
                  tabIndex={isInteractive ? 0 : -1}
                  onClick={(event) => {
                    if (!isInteractive) return
                    const target = event.target as HTMLElement
                    if (target.closest('button,select,input,textarea,a,[role="button"]')) return
                    activateDeepLink(widget)
                  }}
                  onKeyDown={(event) => {
                    if (!isInteractive) return
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      activateDeepLink(widget)
                    }
                  }}
                >
                  <div>{widgetContent[widget]}</div>
                </motion.div>
              )
            })}
          </div>
        </section>
        {widgetContent.heatmap}
      </div>
    </PageContainer>
  )
}
