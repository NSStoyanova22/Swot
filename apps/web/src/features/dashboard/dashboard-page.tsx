import { type ComponentType, type ReactNode, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Award,
  CalendarDays,
  Flame,
  Goal,
  Medal,
  Sparkles,
  Timer,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { getAnalyticsPrediction } from '@/api/analytics'
import { getDistractionAnalytics } from '@/api/distractions'
import { getAcademicRisk } from '@/api/grades'
import { getMe } from '@/api/me'
import { createOrganizationTask } from '@/api/organization'
import { autoAddPlannerBlocks } from '@/api/planner'
import { getProductivityOverview } from '@/api/productivity'
import { getSessions } from '@/api/sessions'
import { getStreakOverview } from '@/api/streak'
import type { SessionDto } from '@/api/dtos'
import { PageContainer } from '@/components/layout/page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/components/ui/toast'
import { cn } from '@/lib/utils'

const sessionsQueryKey = ['sessions'] as const
const meQueryKey = ['me'] as const

const schoolLabels = ['School Year 2025/26 - Grade 10', 'School Year 2025/26 - Grade 11', 'School Year 2025/26 - Grade 12']
const fallbackCourseColors = [
  'hsl(var(--chart-1))',
  'hsl(var(--chart-2))',
  'hsl(var(--chart-3))',
  'hsl(var(--primary) / 0.78)',
  'hsl(var(--primary) / 0.58)',
  'hsl(var(--primary) / 0.38)',
]
type WidgetId =
  | 'today'
  | 'week'
  | 'month'
  | 'streak'
  | 'productivity'
  | 'prediction'
  | 'medals'
  | 'focusInsights'
  | 'heatmap'
  | 'trend'
  | 'courseChart'
  | 'timeAnalysis'
  | 'atRisk'

const dashboardWidgets: WidgetId[] = [
  'today',
  'week',
  'month',
  'streak',
  'productivity',
  'prediction',
  'medals',
  'focusInsights',
  'trend',
  'courseChart',
  'timeAnalysis',
  'atRisk',
  'heatmap',
]

const evidenceWidgetSet = new Set<WidgetId>(['trend', 'courseChart', 'timeAnalysis', 'atRisk', 'heatmap'])
const summaryWidgets = dashboardWidgets.filter((widget) => !evidenceWidgetSet.has(widget))
const evidenceWidgets = dashboardWidgets.filter((widget) => evidenceWidgetSet.has(widget))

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

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name?: string; value?: number; payload?: { minutes?: number } }>; label?: string }) {
  if (!active || !payload?.length) return null

  return (
    <div className="rounded-lg border border-border/80 bg-card px-3 py-2 text-sm shadow-lg">
      {label ? <p className="font-semibold text-foreground">{label}</p> : null}
      {payload.map((item) => (
        <p key={item.name} className="text-muted-foreground">
          {item.name}: <span className="font-medium text-foreground">{formatMinutes(item.value ?? item.payload?.minutes ?? 0)}</span>
        </p>
      ))}
    </div>
  )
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
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [schoolLabel, setSchoolLabel] = useState(schoolLabels[1])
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
  const distractionQuery = useQuery({
    queryKey: ['distractions-analytics'],
    queryFn: ({ signal }) => getDistractionAnalytics(30, signal),
  })
  const academicRiskQuery = useQuery({
    queryKey: ['academic-risk'],
    queryFn: ({ signal }) => getAcademicRisk({}, signal),
  })
  const addRiskToPlannerMutation = useMutation({
    mutationFn: ({ courseId, minutes }: { courseId: string; minutes: number }) =>
      autoAddPlannerBlocks({
        courseId,
        totalMinutes: minutes,
        weekStartDate: startOfWeekMonday(new Date()).toISOString(),
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['planner-blocks'] })
      queryClient.invalidateQueries({ queryKey: ['planner-overview'] })
      toast({
        variant: 'success',
        title: 'Added to Planner',
        description: `Added ${result.blocksCount} block${result.blocksCount === 1 ? '' : 's'} to ${result.dayLabels.join(' + ') || 'this week'}.`,
      })
    },
  })
  const scheduleRevisionMutation = useMutation({
    mutationFn: ({ courseId, courseName }: { courseId: string; courseName: string }) =>
      createOrganizationTask({
        title: `Revision: ${courseName}`,
        kind: 'exam',
        priority: 'high',
        courseId,
        dueAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['org-tasks'] })
      toast({ variant: 'success', title: 'Revision scheduled' })
    },
  })
  const createChecklistMutation = useMutation({
    mutationFn: ({ courseId, courseName, actions }: { courseId: string; courseName: string; actions: string[] }) =>
      createOrganizationTask({
        title: `Checklist: ${courseName}`,
        kind: 'task',
        priority: 'medium',
        courseId,
        subtasks: actions.slice(0, 3).map((title) => ({ title })),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['org-tasks'] })
      toast({ variant: 'success', title: 'Checklist created' })
    },
  })

  const now = new Date()
  const todayStart = startOfDay(now)
  const tomorrow = addDays(todayStart, 1)
  const mondayOffset = (todayStart.getDay() + 6) % 7
  const weekStart = addDays(todayStart, -mondayOffset)
  const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1)

  const sessions = sessionsQuery.data ?? []
  const metrics = useMemo(() => {
    const todayMinutes = sumSessions(sessions, todayStart, tomorrow)
    const weekMinutes = sumSessions(sessions, weekStart, tomorrow)
    const monthMinutes = sumSessions(sessions, monthStart, tomorrow)

    const byDay = new Map<string, number>()
    const byCourse = new Map<string, { name: string; minutes: number }>()
    const byWeekday = [0, 0, 0, 0, 0, 0, 0]

    sessions.forEach((session) => {
      const startedAt = new Date(session.startTime)
      const day = startOfDay(startedAt)
      const key = dateKey(day)
      byDay.set(key, (byDay.get(key) ?? 0) + session.durationMinutes)

      const courseId = session.courseId
      const courseName = session.course?.name || 'Unknown'
      const existing = byCourse.get(courseId)
      byCourse.set(courseId, {
        name: courseName,
        minutes: (existing?.minutes ?? 0) + session.durationMinutes,
      })

      const dayIndex = (startedAt.getDay() + 6) % 7
      byWeekday[dayIndex] += session.durationMinutes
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

    const courseChart = Array.from(byCourse.entries())
      .map(([courseId, value], index) => ({
        courseId,
        course: value.name,
        minutes: value.minutes,
        color: fallbackCourseColors[index % fallbackCourseColors.length],
      }))
      .sort((a, b) => b.minutes - a.minutes)

    const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    const weekChart = weekdayLabels.map((day, index) => ({ day, minutes: byWeekday[index] }))

    return {
      todayMinutes,
      weekMinutes,
      monthMinutes,
      medals: { bronze, silver, gold },
      courseChart,
      weekChart,
    }
  }, [monthStart, sessions, todayStart, tomorrow, weekStart])

  const isoWeekday = now.getDay() === 0 ? 7 : now.getDay()
  const todayTarget = meQuery.data?.targets.find((target) => target.weekday === isoWeekday)?.targetMinutes ?? 90
  const todayProgress = Math.min(100, Math.round((metrics.todayMinutes / Math.max(todayTarget, 1)) * 100))

  const hasData = sessions.length > 0
  const riskItems = academicRiskQuery.data ?? []
  const streak = streakQuery.data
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
    today: { nav: 'Dashboard', anchorId: 'dashboard-time-analysis' },
    week: { nav: 'Dashboard', anchorId: 'dashboard-time-analysis' },
    month: { nav: 'Dashboard', anchorId: 'dashboard-time-analysis' },
    productivity: { nav: 'Dashboard', anchorId: 'dashboard-productivity-trend' },
    prediction: { nav: 'Insights', anchorId: 'insights-productivity-trend' },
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

  const panelSurfaceClass = 'border-0 bg-transparent shadow-none'
  const widgetContent: Record<WidgetId, ReactNode> = {
    today: (
      <Tile
        title="Today Minutes"
        value={formatMinutes(metrics.todayMinutes)}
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
        value={formatMinutes(metrics.weekMinutes)}
        description="Monday to today"
        icon={CalendarDays}
      />
    ),
    month: (
      <Tile
        title="Month Minutes"
        value={formatMinutes(metrics.monthMinutes)}
        description="Current month total"
        icon={Goal}
      />
    ),
    streak: (
      <Tile
        title="Streak"
        value={`${streak?.currentStreak ?? 0} day${(streak?.currentStreak ?? 0) === 1 ? '' : 's'}`}
        description={`Longest: ${streak?.longestStreak ?? 0} • Missed: ${streak?.missedDays ?? 0}`}
        icon={Flame}
      />
    ),
    productivity: (
      <Tile
        title="Productivity"
        value={`${productivityQuery.data?.todayScore ?? 0}/100`}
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
        value={formatMinutes(predictionQuery.data?.predictedMinutes ?? 0)}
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
    focusInsights: (
      <Card
        hoverEffect={false}
        className={cn('h-fit min-w-0', panelSurfaceClass)}
      >
        <CardHeader>
          <CardTitle>Focus Insights</CardTitle>
          <CardDescription>
            Distractions in the last {distractionQuery.data?.days ?? 30} days.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant="outline">
              Most common: {distractionQuery.data?.mostCommon?.label ?? 'No data'}
            </Badge>
            <Badge variant="outline">
              Time lost: {distractionQuery.data?.totalMinutesLost ?? 0}m
            </Badge>
            <Badge variant="outline">
              Events: {distractionQuery.data?.totalEvents ?? 0}
            </Badge>
          </div>
          <div className="space-y-1">
            {(distractionQuery.data?.suggestions ?? ['Log distractions to unlock suggestions.']).map(
              (suggestion) => (
                <p key={suggestion} className="text-sm text-muted-foreground">
                  • {suggestion}
                </p>
              ),
            )}
          </div>
        </CardContent>
      </Card>
    ),
    heatmap: (
      <Card
        hoverEffect={false}
        id="dashboard-study-heatmap"
        className={cn(
          'h-fit',
          panelSurfaceClass,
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
              <div
                className="grid w-max grid-rows-[16px_auto] gap-x-1 gap-y-1 text-[11px] text-muted-foreground"
                style={{ gridTemplateColumns: `repeat(${heatmap.weeks.length}, 14px)` }}
              >
                {heatmap.monthLabels.map((label) => (
                  <span
                    key={`${label.month}-${label.column}`}
                    className="row-start-1 whitespace-nowrap"
                    style={{ gridColumn: label.column + 1, gridRow: 1 }}
                  >
                    {label.month}
                  </span>
                ))}
                {heatmap.weeks.map((week, weekIndex) => (
                  <div
                    key={weekIndex}
                    className="row-start-2 grid grid-rows-7 gap-1"
                    style={{ gridColumn: weekIndex + 1, gridRow: 2 }}
                  >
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
    trend: (
      <Card
        hoverEffect={false}
        id="dashboard-productivity-trend"
        className={cn(
          'h-fit',
          panelSurfaceClass,
          highlightedAnchorId === 'dashboard-productivity-trend' &&
            'evidence-highlight-pulse ring-2 ring-primary ring-offset-2 ring-offset-background',
        )}
      >
        <CardHeader className="p-4 pb-3">
          <CardTitle>Weekly Productivity Trend</CardTitle>
          <CardDescription>
            Score drivers: target {productivityQuery.data?.explanation.targetCompletion ?? 0}, consistency{' '}
            {productivityQuery.data?.explanation.consistency ?? 0}, session length{' '}
            {productivityQuery.data?.explanation.sessionLength ?? 0}, breaks{' '}
            {productivityQuery.data?.explanation.breaks ?? 0}.
          </CardDescription>
        </CardHeader>
        <CardContent className="h-[196px] min-w-0 border-t border-border/50 px-3 pb-1 pt-2">
          {productivityQuery.data?.weeklyTrend.length ? (
            <ResponsiveContainer width="100%" height={180} minWidth={0} minHeight={180}>
              <AreaChart data={productivityQuery.data.weeklyTrend}>
                <defs>
                  <linearGradient id="productivityFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--chart-glow))" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="hsl(var(--chart-glow))" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--chart-grid))" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
                  tickFormatter={(value) => value.slice(5)}
                />
                <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={40} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null
                    const row = payload[0]?.payload as
                      | {
                          score: number
                          actualMinutes: number
                          sessionsCount: number
                        }
                      | undefined
                    if (!row) return null
                    return (
                      <div className="rounded-lg border border-border/80 bg-card px-3 py-2 text-xs shadow-lg">
                        <p className="font-semibold text-foreground">{label}</p>
                        <p className="text-muted-foreground">Score: {row.score}/100</p>
                        <p className="text-muted-foreground">
                          {row.actualMinutes}m • {row.sessionsCount} session{row.sessionsCount === 1 ? '' : 's'}
                        </p>
                      </div>
                    )
                  }}
                />
                <Area type="monotone" dataKey="score" stroke="hsl(var(--chart-1))" fill="url(#productivityFill)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-muted-foreground">No productivity trend yet.</p>
          )}
        </CardContent>
      </Card>
    ),
    courseChart: (
      <Card
        hoverEffect={false}
        className={cn('h-fit min-w-0', panelSurfaceClass)}
      >
        <CardHeader className="p-4 pb-3">
          <CardTitle>Minutes by Course</CardTitle>
          <CardDescription>Distribution of focused time across your subjects.</CardDescription>
        </CardHeader>
        <CardContent className="h-[244px] min-w-0 border-t border-border/50 px-3 pb-1 pt-2">
          {!hasData ? (
            <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No sessions yet to visualize.</p>
          ) : (
            <ResponsiveContainer width="100%" height={200} minWidth={0} minHeight={200}>
              <PieChart>
                <Pie
                  data={metrics.courseChart}
                  dataKey="minutes"
                  nameKey="course"
                  innerRadius={46}
                  outerRadius={74}
                  paddingAngle={3}
                >
                  {metrics.courseChart.map((entry) => (
                    <Cell key={entry.courseId} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    ),
    timeAnalysis: (
      <Card
        hoverEffect={false}
        id="dashboard-time-analysis"
        className={cn(
          'h-fit',
          'min-w-0',
          panelSurfaceClass,
          highlightedAnchorId === 'dashboard-time-analysis' &&
            'evidence-highlight-pulse ring-2 ring-primary ring-offset-2 ring-offset-background',
        )}
      >
        <CardHeader className="p-4 pb-3">
          <CardTitle>Time Analysis</CardTitle>
          <CardDescription>Minutes by day of week based on your logged sessions.</CardDescription>
        </CardHeader>
        <CardContent className="h-[244px] min-w-0 border-t border-border/50 px-3 pb-1 pt-2">
          {!hasData ? (
            <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No sessions yet to analyze.</p>
          ) : (
            <ResponsiveContainer width="100%" height={200} minWidth={0} minHeight={200}>
              <BarChart data={metrics.weekChart} barCategoryGap={18}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--chart-grid))" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                <YAxis tickFormatter={(value) => `${value}m`} tickLine={false} axisLine={false} width={46} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="minutes" fill="hsl(var(--chart-1))" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    ),
    atRisk: (
      <Card hoverEffect={false} className={cn('h-fit', panelSurfaceClass)}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive" />
            At Risk
          </CardTitle>
          <CardDescription>Courses with elevated academic risk from grades, trend, study time, and upcoming deadlines.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {riskItems.filter((item) => item.riskLevel !== 'low').slice(0, 4).length === 0 ? (
            <p className="text-sm text-muted-foreground">No high-risk courses right now.</p>
          ) : (
            riskItems
              .filter((item) => item.riskLevel !== 'low')
              .slice(0, 4)
              .map((item) => (
                <div key={item.courseId} className="border-t border-border/50 py-3 first:border-t-0 first:pt-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{item.courseName}</p>
                    <Badge
                      variant={item.riskLevel === 'high' ? 'default' : 'secondary'}
                      className={item.riskLevel === 'high' ? 'bg-destructive/15 text-destructive' : undefined}
                    >
                      {item.riskLevel.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{item.reasons[0]}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => addRiskToPlannerMutation.mutate({ courseId: item.courseId, minutes: item.recommendedMinutes })}
                      disabled={addRiskToPlannerMutation.isPending}
                    >
                      Add {item.recommendedMinutes}m this week
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => scheduleRevisionMutation.mutate({ courseId: item.courseId, courseName: item.courseName })}
                      disabled={scheduleRevisionMutation.isPending}
                    >
                      Schedule revision
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        createChecklistMutation.mutate({
                          courseId: item.courseId,
                          courseName: item.courseName,
                          actions: item.suggestedActions,
                        })
                      }
                      disabled={createChecklistMutation.isPending}
                    >
                      Create checklist
                    </Button>
                  </div>
                </div>
              ))
          )}
        </CardContent>
      </Card>
    ),
  }

  return (
    <PageContainer className="space-y-3 py-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
            {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <CalendarDays className="h-4 w-4 text-primary" />
            <span>Calendar week {isoWeekNumber(now)}</span>
            <span aria-hidden="true">·</span>
            <span>{schoolLabel}</span>
          </p>
        </div>
        <label className="flex w-full flex-col gap-1 text-xs font-medium text-muted-foreground sm:w-auto">
          School year
          <select
            aria-label="School year"
            className="h-9 min-w-64 border-0 border-b border-border/70 bg-transparent px-0 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-0"
            value={schoolLabel}
            onChange={(event) => setSchoolLabel(event.target.value)}
          >
            {schoolLabels.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="space-y-3">
        <section aria-label="Study overview" className="rounded-2xl border border-border/60 bg-card/60 px-4 py-2 md:px-6">
        <div className="grid grid-cols-1 items-start gap-x-6 sm:grid-cols-2 xl:grid-cols-4">
          {summaryWidgets.map((widget) => {
          const isInteractive = Boolean(tileDeepLinks[widget])
          return (
          <motion.div
            layout
            key={widget}
            className={cn(
              'relative rounded-xl px-2 py-2 transition-colors duration-200 hover:bg-primary/5 hover:ring-1 hover:ring-inset hover:ring-primary/20 sm:py-3',
              widget === 'focusInsights' ? 'md:col-span-2 xl:col-span-1' : 'col-span-1',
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

        <section aria-label="Study charts and analysis" className="rounded-2xl border border-border/60 bg-card/40 p-2 md:p-3">
        <div className="grid grid-cols-1 items-start gap-x-5 divide-y divide-border/50 xl:grid-cols-2 xl:divide-y-0">
          {evidenceWidgets.map((widget) => {
          const isInteractive = Boolean(tileDeepLinks[widget])
          return (
          <motion.div
            layout
            key={widget}
            className={cn(
              'relative rounded-xl px-2 py-2 transition-colors duration-200 hover:bg-primary/5 hover:ring-1 hover:ring-inset hover:ring-primary/20 first:pt-0 xl:py-3 xl:first:pt-0',
              widget === 'heatmap' ? 'xl:col-span-2' : 'col-span-1',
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
      </div>
    </PageContainer>
  )
}
