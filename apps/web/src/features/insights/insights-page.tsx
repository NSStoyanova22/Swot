import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AlertTriangle, Clock3, Lock, Sparkles, Target } from 'lucide-react'

import { getAnalyticsInsights } from '@/api/analytics'
import { getAcademicRisk } from '@/api/grades'
import { createOrganizationTask } from '@/api/organization'
import { autoAddPlannerBlocks } from '@/api/planner'
import { getSessions } from '@/api/sessions'
import { PageContainer, PageHeader, SectionGrid } from '@/components/layout/page-layout'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { cn } from '@/lib/utils'

function formatMinutes(value: number) {
  if (value < 60) return `${Math.round(value)}m`
  const hours = Math.floor(value / 60)
  const minutes = Math.round(value % 60)
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name?: string; value?: number }>; label?: string }) {
  if (!active || !payload?.length) return null

  return (
    <div className="rounded-lg border border-border/80 bg-card px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-foreground">{label}</p>
      {payload.map((item) => (
        <p key={item.name} className="text-muted-foreground">
          {item.name}: {item.value ?? 0}
        </p>
      ))}
    </div>
  )
}

function shortenHourRangeLabel(label: string) {
  const normalized = label.toLowerCase()
  if (normalized.includes('morning')) return 'Morning'
  if (normalized.includes('noon') || normalized.includes('midday')) return 'Noon'
  if (normalized.includes('evening')) return 'Eve'
  if (normalized.includes('night')) return 'Night'
  return label
}

function scrollToAnchor(anchorId: string) {
  const target = document.getElementById(anchorId)
  if (!target) return false
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return true
}

export function InsightsPage({
  pendingAnchorId,
  onPendingAnchorHandled,
}: {
  pendingAnchorId?: string | null
  onPendingAnchorHandled?: () => void
}) {
  const [isCompact, setIsCompact] = useState(false)
  const [highlightedAnchorId, setHighlightedAnchorId] = useState<string | null>(null)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 768px)')
    const onChange = () => setIsCompact(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!pendingAnchorId) return
    const didScroll = scrollToAnchor(pendingAnchorId)
    if (!didScroll) return
    setHighlightedAnchorId(pendingAnchorId)
    window.setTimeout(() => setHighlightedAnchorId((current) => (current === pendingAnchorId ? null : current)), 1000)
    onPendingAnchorHandled?.()
  }, [onPendingAnchorHandled, pendingAnchorId])

  const insightsQuery = useQuery({
    queryKey: ['analytics-insights'],
    queryFn: ({ signal }) => getAnalyticsInsights(signal),
    staleTime: 5 * 60 * 1000,
  })
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const sessionsQuery = useQuery({
    queryKey: ['sessions'],
    queryFn: ({ signal }) => getSessions({}, signal),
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
        weekStartDate: (() => {
          const date = new Date()
          date.setHours(0, 0, 0, 0)
          date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
          return date.toISOString()
        })(),
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['planner-blocks'] })
      queryClient.invalidateQueries({ queryKey: ['planner-overview'] })
      toast({
        variant: 'success',
        title: 'Added to Calendar',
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

  const sessions = sessionsQuery.data ?? []
  const courseMinutes = useMemo(() => {
    const totals = new Map<string, { course: string; minutes: number }>()
    sessions.forEach((session) => {
      const current = totals.get(session.courseId)
      totals.set(session.courseId, {
        course: session.course?.name ?? 'Unknown course',
        minutes: (current?.minutes ?? 0) + session.durationMinutes,
      })
    })
    const colors = [
      'hsl(var(--chart-1))',
      'hsl(var(--chart-2))',
      'hsl(var(--chart-3))',
      'hsl(var(--primary) / 0.78)',
      'hsl(var(--primary) / 0.58)',
      'hsl(var(--primary) / 0.38)',
    ]
    return Array.from(totals.entries())
      .map(([courseId, value], index) => ({ courseId, ...value, color: colors[index % colors.length] }))
      .sort((a, b) => b.minutes - a.minutes)
  }, [sessions])
  const weekdaySessionCounts = useMemo(() => {
    const counts = Array.from({ length: 7 }, () => 0)
    sessions.forEach((session) => {
      const dayIndex = (new Date(session.startTime).getDay() + 6) % 7
      counts[dayIndex] += 1
    })
    return counts
  }, [sessions])

  if (insightsQuery.isPending) {
    return (
      <PageContainer>
        <SectionGrid className="xl:[&>*]:col-span-1">
          {Array.from({ length: 5 }).map((_, index) => (
            <Card key={index} className="shadow-soft">
              <CardHeader className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-8 w-28" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-4 w-36" />
              </CardContent>
            </Card>
          ))}
        </SectionGrid>
      </PageContainer>
    )
  }

  if (insightsQuery.isError || !insightsQuery.data) {
    return (
      <PageContainer>
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          Could not load insights right now.
        </div>
      </PageContainer>
    )
  }

  const insights = insightsQuery.data

  if (!insights.unlocked) {
    const remaining = Math.max(0, 5 - insights.sessionCount)

    return (
      <PageContainer>
        <PageHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Lock className="h-4 w-4 text-primary" />
              Insights Locked
            </span>
          }
          subtitle="Log a few more sessions and we will unlock your personalized learning patterns."
        />
        <Card className="mx-auto w-full max-w-2xl shadow-soft">
          <CardContent className="space-y-3 pt-6 text-sm">
            <p>
              You have <span className="font-semibold">{insights.sessionCount}</span> session(s). Add{' '}
              <span className="font-semibold">{remaining}</span> more to unlock Insights.
            </p>
            <div className="h-2 rounded-full bg-secondary">
              <div
                className="h-2 rounded-full bg-primary transition-all"
                style={{ width: `${Math.min(100, (insights.sessionCount / 5) * 100)}%` }}
              />
            </div>
          </CardContent>
        </Card>
      </PageContainer>
    )
  }

  const totalStudyMinutes = insights.charts.hourRangeMinutes.reduce((sum, item) => sum + item.minutes, 0)
  const bestHourShare = totalStudyMinutes > 0 && insights.bestStudyHourRange
    ? Math.round((insights.bestStudyHourRange.minutes / totalStudyMinutes) * 100)
    : 0
  const bestWeekdayIndex = insights.bestStudyWeekday ? insights.bestStudyWeekday.weekday - 1 : -1
  const bestWeekdaySessions = bestWeekdayIndex >= 0 ? weekdaySessionCounts[bestWeekdayIndex] ?? 0 : 0
  const riskItems = (academicRiskQuery.data ?? [])
    .filter((item) => item.riskLevel !== 'low')
    .sort((a, b) => b.riskScore - a.riskScore)

  return (
    <PageContainer className="space-y-4 py-4">
      <PageHeader
        title="Insights"
        subtitle="Personalized study patterns, trend signals, and recommendations."
        actions={<Badge variant="outline">{insights.sessionCount} sessions analyzed</Badge>}
      />

      <section aria-label="Key study metrics" className="grid grid-cols-2 divide-x divide-y divide-border/60 rounded-2xl border border-border/60 bg-card/40 sm:grid-cols-3 xl:grid-cols-5 xl:divide-y-0">
        <div className="p-3 sm:p-4">
          <p className="text-xs font-medium text-muted-foreground">Best Day</p>
          <p className="mt-1 text-lg font-semibold">{insights.bestStudyWeekday?.label ?? '-'}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatMinutes(insights.bestStudyWeekday?.minutes ?? 0)} across {bestWeekdaySessions} session{bestWeekdaySessions === 1 ? '' : 's'}
          </p>
        </div>
        <div className="p-3 sm:p-4">
          <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><Clock3 className="h-3.5 w-3.5 text-primary" />Best Hour Range</p>
          <p className="mt-1 text-lg font-semibold">{insights.bestStudyHourRange?.label ?? '-'}</p>
          <p className="mt-1 text-xs text-muted-foreground">{bestHourShare}% of logged study time</p>
        </div>
        <div className="p-3 sm:p-4">
          <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><Sparkles className="h-3.5 w-3.5 text-primary" />Avg Session</p>
          <p className="mt-1 text-lg font-semibold">{formatMinutes(insights.averageSessionDurationMinutes)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Across {insights.sessionCount} sessions</p>
        </div>
        <div className="p-3 sm:p-4">
          <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><Target className="h-3.5 w-3.5 text-primary" />Consistency</p>
          <p className="mt-1 text-lg font-semibold">{insights.consistencyScore}/100</p>
          <p className="mt-1 text-xs text-muted-foreground">Daily rhythm stability</p>
        </div>
        <div className="col-span-2 p-3 sm:p-4 sm:col-span-1">
          <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><AlertTriangle className="h-3.5 w-3.5 text-primary" />Burnout Risk</p>
          <p className={cn('mt-1 text-lg font-semibold', insights.burnoutRisk.level === 'high' && 'text-destructive')}>
            {insights.burnoutRisk.level.toUpperCase()}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Score {insights.burnoutRisk.score}/100</p>
        </div>
      </section>

      <section
        id="insights-recommendations"
        className={cn(
          'rounded-2xl border border-border/60 bg-card/40 p-4 md:p-5',
          highlightedAnchorId === 'insights-recommendations' &&
            'evidence-highlight-pulse ring-2 ring-primary ring-offset-2 ring-offset-background',
        )}
      >
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">Recommendations</h2>
          <p className="text-xs text-muted-foreground">Personalized from your study patterns</p>
        </div>
        <p className="mb-3 text-sm text-muted-foreground">{insights.explanation}</p>
        <div className="divide-y divide-border/50">
          {insights.recommendations.map((item) => (
            <p key={item} className="py-2 text-sm first:pt-0 last:pb-0">{item}</p>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Risk context: {insights.burnoutRisk.reason}</p>
      </section>

      <section
        id="insights-study-trends"
        className={cn(
          'rounded-2xl border border-border/60 bg-card/40 p-4 md:p-5',
          highlightedAnchorId === 'insights-study-trends' &&
            'evidence-highlight-pulse ring-2 ring-primary ring-offset-2 ring-offset-background',
        )}
      >
        <div className="mb-4">
          <h2 className="text-base font-semibold">Session & Productivity Trend</h2>
          <p className="text-sm text-muted-foreground">Weekly study volume alongside recent daily productivity scores.</p>
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 xl:divide-x xl:divide-border/50">
          <div className="min-w-0 xl:pr-5">
            <h3 className="mb-2 text-sm font-medium">Weekly Productivity Trend</h3>
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={200}>
                <AreaChart data={insights.charts.productivityTrend}>
                  <defs>
                    <linearGradient id="insightsProductivityFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--chart-glow))" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="hsl(var(--chart-glow))" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--chart-grid))" />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} tickFormatter={(value) => value.slice(5)} />
                  <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={40} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area type="monotone" dataKey="score" name="Score" stroke="hsl(var(--chart-1))" fill="url(#insightsProductivityFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="min-w-0 border-t border-border/50 pt-4 xl:border-l-0 xl:border-t-0 xl:pl-5 xl:pt-0">
            <h3 className="mb-2 text-sm font-medium">Sessions & Minutes by Week</h3>
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={200}>
                <ComposedChart data={insights.charts.sessionTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--chart-grid))" />
                  <XAxis dataKey="week" tickLine={false} axisLine={false} />
                  <YAxis yAxisId="minutes" tickLine={false} axisLine={false} width={46} tickFormatter={(value) => `${value}m`} />
                  <YAxis yAxisId="sessions" orientation="right" tickLine={false} axisLine={false} width={34} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend />
                  <Bar yAxisId="minutes" dataKey="minutes" name="Minutes" fill="hsl(var(--chart-1))" radius={[5, 5, 0, 0]} />
                  <Line yAxisId="sessions" type="monotone" dataKey="sessions" name="Sessions" stroke="hsl(var(--chart-2))" strokeWidth={2} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Study patterns" className="rounded-2xl border border-border/60 bg-card/40 p-4 md:p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold">Study Patterns</h2>
          <p className="text-sm text-muted-foreground">Compare your time across subjects, weekdays, and parts of the day.</p>
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="min-w-0 border-b border-border/50 pb-4 lg:pr-4">
            <h3 className="text-sm font-medium">Minutes by Course</h3>
            <p className="mb-2 text-xs text-muted-foreground">Focused time grouped by subject.</p>
            <div className="h-[260px] w-full min-w-0">
              {courseMinutes.length === 0 ? (
                <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No sessions yet to visualize.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={200}>
                  <PieChart>
                    <Pie data={courseMinutes} dataKey="minutes" nameKey="course" innerRadius={54} outerRadius={92} paddingAngle={3}>
                      {courseMinutes.map((entry) => <Cell key={entry.courseId} fill={entry.color} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
          <div id="insights-weekday-analysis" className="min-w-0 border-b border-border/50 pb-4 lg:pl-4">
            <h3 className="text-sm font-medium">Minutes by Weekday</h3>
            <p className="mb-2 text-xs text-muted-foreground">Total focused minutes for each weekday.</p>
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={200}>
                <BarChart data={insights.charts.weekdayMinutes} barCategoryGap={18}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--chart-grid))" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} />
                  <YAxis tickLine={false} axisLine={false} width={46} tickFormatter={(value) => `${value}m`} />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="minutes" name="Minutes" fill="hsl(var(--chart-1))" radius={[7, 7, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="min-w-0 pt-1 lg:col-span-2">
            <h3 className="text-sm font-medium">Minutes by Hour Range</h3>
            <p className="mb-2 text-xs text-muted-foreground">Study minutes across the day; the summary above gives the peak window’s share.</p>
            <div className="h-[280px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={220}>
                <BarChart data={insights.charts.hourRangeMinutes} barCategoryGap={18} margin={{ top: 8, right: 8, left: 4, bottom: isCompact ? 40 : 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--chart-grid))" />
                  <XAxis dataKey="range" tickLine={false} axisLine={false} interval="preserveStartEnd" tickFormatter={(value: string) => (isCompact ? shortenHourRangeLabel(value) : value)} angle={isCompact ? -25 : 0} textAnchor={isCompact ? 'end' : 'middle'} height={isCompact ? 52 : 30} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} width={46} tickFormatter={(value) => `${value}m`} />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="minutes" name="Minutes" fill="hsl(var(--chart-2))" radius={[7, 7, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      <section
        id="insights-at-risk"
        aria-label="At risk courses"
        className={cn(
          'rounded-2xl border border-border/60 bg-card/40 p-4 md:p-5',
          highlightedAnchorId === 'insights-at-risk' &&
            'evidence-highlight-pulse ring-2 ring-primary ring-offset-2 ring-offset-background',
        )}
      >
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">At Risk</h2>
            <p className="text-sm text-muted-foreground">Courses flagged by grades, study time, trend, or deadlines.</p>
          </div>
          <Badge variant="outline">{riskItems.length} to review</Badge>
        </div>
        {academicRiskQuery.isPending ? (
          <p className="text-sm text-muted-foreground">Loading course risk…</p>
        ) : riskItems.length === 0 ? (
          <p className="border-t border-border/50 pt-3 text-sm text-muted-foreground">No courses currently need attention.</p>
        ) : (
          <div className="divide-y divide-border/50">
            {riskItems.slice(0, 4).map((item) => (
              <div key={item.courseId} className="py-3 first:pt-1 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{item.courseName}</p>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className={item.riskLevel === 'high' ? 'bg-destructive/15 text-destructive' : undefined}>
                      {item.riskLevel.toUpperCase()}
                    </Badge>
                    <span className="text-xs text-muted-foreground">Risk {item.riskScore}</span>
                  </div>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{item.reasons[0]}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => addRiskToPlannerMutation.mutate({ courseId: item.courseId, minutes: item.recommendedMinutes })} disabled={addRiskToPlannerMutation.isPending}>
                    Add {item.recommendedMinutes}m this week
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => scheduleRevisionMutation.mutate({ courseId: item.courseId, courseName: item.courseName })} disabled={scheduleRevisionMutation.isPending}>
                    Schedule revision
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => createChecklistMutation.mutate({ courseId: item.courseId, courseName: item.courseName, actions: item.suggestedActions })} disabled={createChecklistMutation.isPending}>
                    Create checklist
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </PageContainer>
  )
}
