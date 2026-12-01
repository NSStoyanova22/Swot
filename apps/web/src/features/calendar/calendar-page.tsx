import { type FormEvent, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, GripVertical, Plus, Trash2 } from 'lucide-react'

import { getActivities } from '@/api/activities'
import { getCourses } from '@/api/courses'
import type { CreatePlannerBlockDto, OrganizationTaskDto, PlannerBlockDto } from '@/api/dtos'
import {
  createOrganizationScheduleBlock,
  createOrganizationTask,
  deleteOrganizationTask,
  getOrganizationReminders,
  getOrganizationScheduleBlocks,
  getOrganizationTasks,
  updateOrganizationTask,
} from '@/api/organization'
import { createPlannerBlock, deletePlannerBlock, getPlannerBlocks, updatePlannerBlock } from '@/api/planner'
import { getSessions } from '@/api/sessions'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { MarkdownPreview } from '@/components/ui/markdown-preview'
import { Skeleton } from '@/components/ui/skeleton'
import { useTimerSession } from '@/hooks/use-timer-session'
import { cn } from '@/lib/utils'

const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const plannerBlocksKey = ['planner-blocks'] as const

type BlockEditorState = { mode: 'create' | 'edit'; date: Date; block?: PlannerBlockDto }
type BlockForm = { date: string; start: string; end: string; courseId: string; activityId: string; note: string }

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function parseDate(key: string) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}
function plusDays(date: Date, count: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + count)
  return next
}
function monthStart(date: Date) { return new Date(date.getFullYear(), date.getMonth(), 1) }
function inputTime(date: Date) { return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}` }
function fmtMinutes(minutes: number) {
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`
}

export function CalendarPage({
  onViewSessions,
  onStartFocusTask,
}: {
  onViewSessions?: () => void
  onStartFocusTask?: () => void
}) {
  const queryClient = useQueryClient()
  const timerSession = useTimerSession()
  const [month, setMonth] = useState(() => monthStart(new Date()))
  const [selectedKey, setSelectedKey] = useState(() => dateKey(new Date()))
  const [editor, setEditor] = useState<BlockEditorState | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDue, setTaskDue] = useState('')
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium')
  const [taskCourseId, setTaskCourseId] = useState('')
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [templateTitle, setTemplateTitle] = useState('')
  const [templateDay, setTemplateDay] = useState(1)
  const [templateStart, setTemplateStart] = useState('16:00')
  const [templateEnd, setTemplateEnd] = useState('17:00')
  const [templateRotation, setTemplateRotation] = useState('')
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false)

  const from = monthStart(month)
  const gridFrom = plusDays(from, -((from.getDay() + 6) % 7))
  const gridTo = plusDays(gridFrom, 42)
  const sessionsQuery = useQuery({ queryKey: ['sessions'], queryFn: ({ signal }) => getSessions({}, signal) })
  const activitiesQuery = useQuery({ queryKey: ['activities'], queryFn: ({ signal }) => getActivities(signal) })
  const coursesQuery = useQuery({ queryKey: ['courses'], queryFn: ({ signal }) => getCourses(signal) })
  const blocksQuery = useQuery({
    queryKey: [...plannerBlocksKey, 'calendar-month', gridFrom.toISOString(), gridTo.toISOString()],
    queryFn: ({ signal }) => getPlannerBlocks({ from: gridFrom.toISOString(), to: gridTo.toISOString() }, signal),
  })
  const tasksQuery = useQuery({
    queryKey: ['org-tasks', gridFrom.toISOString(), gridTo.toISOString()],
    queryFn: ({ signal }) => getOrganizationTasks({ from: gridFrom.toISOString(), to: gridTo.toISOString() }, signal),
  })
  const remindersQuery = useQuery({ queryKey: ['org-reminders'], queryFn: ({ signal }) => getOrganizationReminders(signal) })
  const templatesQuery = useQuery({ queryKey: ['org-schedule-blocks'], queryFn: ({ signal }) => getOrganizationScheduleBlocks(signal) })

  const sessions = sessionsQuery.data ?? []
  const blocks = blocksQuery.data ?? []
  const tasks = tasksQuery.data ?? []
  const reminders = remindersQuery.data ?? []
  const courses = coursesQuery.data ?? []
  const activities = activitiesQuery.data ?? []
  const defaultCourseId = courses[0]?.id ?? ''

  const monthDays = useMemo(() => {
    const offset = (from.getDay() + 6) % 7
    const gridStart = plusDays(from, -offset)
    return Array.from({ length: 42 }, (_, index) => plusDays(gridStart, index))
  }, [from.getTime()])

  const activityColors = useMemo(() => {
    const colors = new Map<string, string>()
    activities.forEach((activity) => { if (!colors.has(activity.courseId)) colors.set(activity.courseId, activity.color) })
    return colors
  }, [activities])

  const totals = useMemo(() => {
    const actual = new Map<string, number>()
    const planned = new Map<string, number>()
    const actualColors = new Map<string, string[]>()
    const plannedColors = new Map<string, string[]>()
    sessions.forEach((session) => {
      const key = dateKey(new Date(session.startTime))
      actual.set(key, (actual.get(key) ?? 0) + session.durationMinutes)
      const color = session.activity?.color ?? activityColors.get(session.courseId) ?? 'hsl(var(--primary))'
      const colors = actualColors.get(key) ?? []
      if (!colors.includes(color)) actualColors.set(key, [...colors, color])
    })
    blocks.forEach((block) => {
      const key = dateKey(new Date(block.startTime))
      planned.set(key, (planned.get(key) ?? 0) + block.plannedMinutes)
      const color = block.activity?.color ?? activityColors.get(block.courseId) ?? 'hsl(var(--primary))'
      const colors = plannedColors.get(key) ?? []
      if (!colors.includes(color)) plannedColors.set(key, [...colors, color])
    })
    return { actual, planned, actualColors, plannedColors }
  }, [activityColors, blocks, sessions])

  const selectedDate = parseDate(selectedKey)
  const selectedSessions = sessions.filter((item) => dateKey(new Date(item.startTime)) === selectedKey)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
  const selectedBlocks = blocks.filter((item) => dateKey(new Date(item.startTime)) === selectedKey)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
  const selectedTasks = tasks.filter((item) => item.dueAt && dateKey(new Date(item.dueAt)) === selectedKey)
  const selectedReminders = reminders.filter((item) => dateKey(new Date(item.nextTriggerAt ?? item.remindAt)) === selectedKey)

  const invalidateBlocks = () => {
    queryClient.invalidateQueries({ queryKey: plannerBlocksKey })
    queryClient.invalidateQueries({ queryKey: ['planner-overview'] })
  }
  const saveBlock = useMutation({
    mutationFn: ({ state, payload }: { state: BlockEditorState; payload: CreatePlannerBlockDto }) =>
      state.mode === 'edit' && state.block ? updatePlannerBlock(state.block.id, payload) : createPlannerBlock(payload),
    onSuccess: () => { invalidateBlocks(); setEditor(null) },
  })
  const removeBlock = useMutation({ mutationFn: deletePlannerBlock, onSuccess: invalidateBlocks })
  const moveBlock = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: CreatePlannerBlockDto }) => updatePlannerBlock(id, payload),
    onSuccess: invalidateBlocks,
  })
  const addTask = useMutation({
    mutationFn: createOrganizationTask,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['org-tasks'] })
      setTaskTitle('')
      setTaskDue('')
      setTaskPriority('medium')
      setTaskCourseId('')
      setTaskDialogOpen(false)
    },
  })
  const editTask = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateOrganizationTask>[1] }) => updateOrganizationTask(id, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['org-tasks'] }),
  })
  const removeTask = useMutation({
    mutationFn: deleteOrganizationTask,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['org-tasks'] }),
  })
  const addTemplate = useMutation({
    mutationFn: createOrganizationScheduleBlock,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['org-schedule-blocks'] })
      setTemplateTitle('')
      setTemplateRotation('')
      setTemplateDialogOpen(false)
    },
  })

  const openBlockEditor = (state: BlockEditorState) => setEditor(state)
  const formInitial: BlockForm | null = editor ? editor.mode === 'edit' && editor.block ? {
    date: dateKey(new Date(editor.block.startTime)),
    start: inputTime(new Date(editor.block.startTime)),
    end: inputTime(new Date(editor.block.endTime)),
    courseId: editor.block.courseId,
    activityId: editor.block.activityId ?? '',
    note: editor.block.note ?? '',
  } : { date: dateKey(editor.date), start: '16:00', end: '17:00', courseId: defaultCourseId, activityId: '', note: '' } : null

  const handleBlockSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!editor || !formInitial) return
    const data = new FormData(event.currentTarget)
    const date = String(data.get('date'))
    const start = new Date(`${date}T${String(data.get('start'))}:00`)
    const end = new Date(`${date}T${String(data.get('end'))}:00`)
    if (!String(data.get('courseId')) || end <= start) return
    saveBlock.mutate({
      state: editor,
      payload: {
        courseId: String(data.get('courseId')),
        activityId: String(data.get('activityId')) || undefined,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        note: String(data.get('note')).trim() || undefined,
      },
    })
  }

  const handleDrop = (date: Date) => {
    const block = blocks.find((item) => item.id === draggingId)
    if (!block) return
    const start = new Date(block.startTime)
    const end = new Date(block.endTime)
    const movedStart = new Date(date)
    movedStart.setHours(start.getHours(), start.getMinutes(), 0, 0)
    const movedEnd = new Date(movedStart.getTime() + end.getTime() - start.getTime())
    moveBlock.mutate({
      id: block.id,
      payload: {
        courseId: block.courseId,
        activityId: block.activityId ?? undefined,
        startTime: movedStart.toISOString(),
        endTime: movedEnd.toISOString(),
        note: block.note ?? undefined,
      },
    })
    setSelectedKey(dateKey(date))
    setDraggingId(null)
  }

  const startTaskFocus = (task: OrganizationTaskDto) => {
    const course = courses.find((item) => item.id === task.courseId)
    timerSession.setActiveTask({
      id: task.id,
      name: task.kind === 'exam' ? `Exam: ${task.title}` : task.title,
      description: task.description,
      courseId: task.courseId,
      courseName: course?.name ?? null,
      activityId: task.activityId,
    }, { sessionType: 'pomodoro', sessionStartTime: new Date().toISOString() })
    onStartFocusTask?.()
  }

  if (sessionsQuery.isPending || blocksQuery.isPending) {
    return <section className="grid gap-4 xl:grid-cols-[1.7fr_1fr]"><Card><CardHeader><Skeleton className="h-6 w-40" /></CardHeader><CardContent className="grid grid-cols-7 gap-2">{Array.from({ length: 35 }, (_, i) => <Skeleton key={i} className="h-20" />)}</CardContent></Card><Card><CardContent className="space-y-3 p-5"><Skeleton className="h-8" /><Skeleton className="h-24" /></CardContent></Card></section>
  }

  return (
    <div className="space-y-5">
      <section className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(18rem,0.9fr)]">
        <Card className="min-w-0 shadow-soft">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-primary" />Calendar</CardTitle>
                <CardDescription className="mt-1">Plan study blocks and review your sessions by day.</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button size="icon" variant="outline" aria-label="Previous month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))}><ChevronLeft className="h-4 w-4" /></Button>
                <span className="min-w-36 text-center text-sm font-semibold">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
                <Button size="icon" variant="outline" aria-label="Next month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-primary" />Actual sessions</span>
              <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full border border-primary" />Planned blocks</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto pb-2">
              <div className="min-w-[620px]">
                <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:gap-2">
                  {weekdayLabels.map((label) => <span key={label} className="py-1">{label}</span>)}
                </div>
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                  {monthDays.map((day) => {
                    const key = dateKey(day)
                    const actualColors = totals.actualColors.get(key) ?? []
                    const plannedColors = totals.plannedColors.get(key) ?? []
                    const currentMonth = day.getMonth() === month.getMonth()
                    return <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedKey(key)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={() => handleDrop(day)}
                      className={cn(
                        'min-h-[5.75rem] rounded-lg border p-2 text-left transition-colors hover:bg-accent/50 sm:min-h-24',
                        currentMonth ? 'border-border/70 bg-background/70' : 'border-border/40 bg-muted/20 text-muted-foreground',
                        selectedKey === key && 'border-primary/60 bg-primary/5 ring-1 ring-primary/20',
                        draggingId && 'hover:border-primary/60',
                      )}
                    >
                      <span className="flex items-center justify-between text-xs font-medium"><span>{day.getDate()}</span>{totals.actual.has(key) && <span className="text-[10px] text-muted-foreground">{fmtMinutes(totals.actual.get(key) ?? 0)}</span>}</span>
                      <div className="mt-2 flex min-h-3 flex-wrap items-center gap-1" aria-label="Actual sessions">
                        {actualColors.slice(0, 8).map((color, i) => <i key={`${key}-a-${i}`} className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />)}
                      </div>
                      <div className="mt-1 flex min-h-3 flex-wrap items-center gap-1" aria-label="Planned blocks">
                        {plannedColors.slice(0, 8).map((color, i) => <i key={`${key}-p-${i}`} className="h-2 w-2 rounded-full border" style={{ borderColor: color }} />)}
                      </div>
                    </button>
                  })}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 shadow-soft">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">{selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</CardTitle>
            <CardDescription>{selectedSessions.length} sessions · {selectedBlocks.length} planned · {selectedTasks.length} tasks · {selectedReminders.length} reminders</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <section>
              <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Planned blocks</h3><Button size="sm" onClick={() => openBlockEditor({ mode: 'create', date: selectedDate })}><Plus className="mr-1 h-4 w-4" />Plan block</Button></div>
              {selectedBlocks.length === 0 ? <p className="py-2 text-sm text-muted-foreground">Nothing planned for this day.</p> : <div className="divide-y divide-border/60">
                {selectedBlocks.map((block) => <div key={block.id} draggable onDragStart={() => setDraggingId(block.id)} onDragEnd={() => setDraggingId(null)} className="group flex items-start justify-between gap-2 py-3 first:pt-1">
                  <div className="flex min-w-0 items-start gap-2"><GripVertical className="mt-0.5 h-4 w-4 shrink-0 cursor-grab text-muted-foreground" /><div className="min-w-0"><p className="truncate text-sm font-medium">{block.course?.name ?? 'Course'}</p><p className="text-xs text-muted-foreground">{new Date(block.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}–{new Date(block.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {fmtMinutes(block.plannedMinutes)}</p>{block.note && <MarkdownPreview value={block.note} className="mt-1 text-xs text-muted-foreground" />}</div></div>
                  <div className="flex shrink-0 gap-1"><Button size="sm" variant="ghost" onClick={() => openBlockEditor({ mode: 'edit', date: selectedDate, block })}>Edit</Button><Button size="icon" variant="ghost" aria-label="Delete planned block" className="h-8 w-8 text-destructive" onClick={() => removeBlock.mutate(block.id)}><Trash2 className="h-4 w-4" /></Button></div>
                </div>)}
              </div>}
            </section>
            <section className="border-t border-border/60 pt-4">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Study sessions</h3>{onViewSessions && <Button size="sm" variant="ghost" onClick={onViewSessions}>View in Sessions<ExternalLink className="ml-1 h-3.5 w-3.5" /></Button>}</div>
              {selectedSessions.length === 0 ? <p className="py-1 text-sm text-muted-foreground">No sessions logged on this day.</p> : <div className="space-y-3">
                {selectedSessions.map((session) => <div key={session.id} className="border-l-2 border-primary/50 pl-3">
                  <p className="text-sm font-medium">{session.course.name}</p><p className="text-xs text-muted-foreground">{new Date(session.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}–{new Date(session.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {fmtMinutes(session.durationMinutes)}</p>
                  {session.activity && <p className="mt-1 text-xs text-muted-foreground">{session.activity.name}</p>}
                  {session.note && <MarkdownPreview value={session.note} className="mt-1 text-xs text-muted-foreground" />}
                </div>)}
              </div>}
            </section>
            {selectedTasks.length > 0 && <section className="border-t border-border/60 pt-4"><h3 className="mb-2 text-sm font-semibold">Tasks for this day</h3>{selectedTasks.map((task) => <p key={task.id} className="py-1 text-sm">{task.title}<span className="ml-2 text-xs text-muted-foreground">{task.status}</span></p>)}</section>}
            {selectedReminders.length > 0 && <section className="border-t border-border/60 pt-4"><h3 className="mb-2 text-sm font-semibold">Reminders</h3>{selectedReminders.map((item) => <p key={item.id} className="py-1 text-sm">{item.title}<span className="ml-2 text-xs text-muted-foreground">{new Date(item.nextTriggerAt ?? item.remindAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></p>)}</section>}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <details className="group rounded-xl border border-border/60 bg-card/40 p-4">
          <summary className="cursor-pointer list-none text-sm font-semibold marker:hidden">Tasks <span className="ml-1 font-normal text-muted-foreground">({tasks.length})</span></summary>
          <div className="mt-4 space-y-3">
            <Button size="sm" variant="outline" onClick={() => { setTaskDue(`${selectedKey}T12:00`); setTaskDialogOpen(true) }}><Plus className="mr-1 h-4 w-4" />Add task</Button>
            <div className="divide-y divide-border/50">
              {tasks.length === 0 ? <p className="py-2 text-sm text-muted-foreground">No tasks in this month.</p> : tasks.map((task) => <div key={task.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0"><p className={cn('truncate text-sm font-medium', task.status === 'done' && 'text-muted-foreground line-through')}>{task.title}</p><p className="text-xs text-muted-foreground">{task.dueAt ? new Date(task.dueAt).toLocaleString() : 'No due date'} · {task.priority} priority</p></div>
                <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => startTaskFocus(task)}>Focus</Button><Button size="sm" variant="ghost" onClick={() => { const title = window.prompt('Edit task title', task.title)?.trim(); if (title && title !== task.title) editTask.mutate({ id: task.id, payload: { title } }) }}>Rename</Button><Button size="sm" variant="ghost" onClick={() => editTask.mutate({ id: task.id, payload: { status: task.status === 'done' ? 'todo' : 'done' } })}>{task.status === 'done' ? 'Reopen' : 'Complete'}</Button><Button size="icon" variant="ghost" aria-label="Delete task" className="h-8 w-8 text-destructive" onClick={() => removeTask.mutate(task.id)}><Trash2 className="h-4 w-4" /></Button></div>
              </div>)}
            </div>
          </div>
        </details>

        <details className="group rounded-xl border border-border/60 bg-card/40 p-4">
          <summary className="cursor-pointer list-none text-sm font-semibold">Reminders <span className="ml-1 font-normal text-muted-foreground">({reminders.length})</span></summary>
          <div className="mt-4 divide-y divide-border/50">
            {reminders.length === 0 ? <p className="py-2 text-sm text-muted-foreground">No reminders yet.</p> : reminders.slice().sort((a, b) => new Date(a.nextTriggerAt ?? a.remindAt).getTime() - new Date(b.nextTriggerAt ?? b.remindAt).getTime()).map((reminder) => <div key={reminder.id} className="py-2"><p className="text-sm font-medium">{reminder.title}</p><p className="text-xs text-muted-foreground">{new Date(reminder.nextTriggerAt ?? reminder.remindAt).toLocaleString()} · {reminder.repeatRule}</p></div>)}
          </div>
        </details>
      </section>

      <details className="rounded-xl border border-border/60 bg-card/40 p-4">
        <summary className="cursor-pointer list-none text-sm font-semibold">Schedule template <span className="ml-1 font-normal text-muted-foreground">({templatesQuery.data?.length ?? 0})</span></summary>
        <div className="mt-4 space-y-3">
          <Button size="sm" variant="outline" onClick={() => setTemplateDialogOpen(true)}><Plus className="mr-1 h-4 w-4" />Add template</Button>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {(templatesQuery.data ?? []).map((template) => <div key={template.id} className="text-sm"><span className="font-medium">{template.title}</span><span className="ml-2 text-xs text-muted-foreground">{weekdayLabels[Math.max(0, template.dayOfWeek - 1)]}, {template.startTime}–{template.endTime}{template.rotationIntervalDays ? ` · every ${template.rotationIntervalDays} days` : ''}</span></div>)}
          </div>
        </div>
      </details>

      <BlockEditorDialog
        key={`${editor?.mode ?? 'closed'}-${editor?.block?.id ?? editor?.date.getTime() ?? ''}-${defaultCourseId}`}
        editor={editor}
        courses={courses}
        activities={activities}
        pending={saveBlock.isPending}
        onClose={() => setEditor(null)}
        onSubmit={handleBlockSubmit}
        initial={formInitial}
      />

      <Dialog open={taskDialogOpen} onOpenChange={setTaskDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add task</DialogTitle><DialogDescription>Create a task and optionally associate it with a course and due date.</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (!taskTitle.trim()) return; addTask.mutate({ title: taskTitle.trim(), kind: 'task', status: 'todo', priority: taskPriority, courseId: taskCourseId || null, dueAt: taskDue ? new Date(taskDue).toISOString() : undefined }) }}>
            <Input autoFocus value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="Task title" aria-label="Task title" />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">Due date<Input type="datetime-local" value={taskDue} onChange={(event) => setTaskDue(event.target.value)} /></label>
              <label className="space-y-1 text-sm">Course<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={taskCourseId} onChange={(event) => setTaskCourseId(event.target.value)}><option value="">No course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}</select></label>
            </div>
            <label className="block space-y-1 text-sm">Priority<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={taskPriority} onChange={(event) => setTaskPriority(event.target.value as 'low' | 'medium' | 'high')}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setTaskDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={!taskTitle.trim() || addTask.isPending}>Create task</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={templateDialogOpen} onOpenChange={setTemplateDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Schedule template</DialogTitle><DialogDescription>Set a recurring weekly block for your routine.</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (!templateTitle.trim()) return; addTemplate.mutate({ title: templateTitle.trim(), dayOfWeek: templateDay, startTime: templateStart, endTime: templateEnd, rotationIntervalDays: templateRotation ? Math.max(1, Number(templateRotation)) : undefined }) }}>
            <Input autoFocus value={templateTitle} onChange={(event) => setTemplateTitle(event.target.value)} placeholder="Template title" aria-label="Template title" />
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-sm">Day<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={templateDay} onChange={(event) => setTemplateDay(Number(event.target.value))}>{weekdayLabels.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}</select></label>
              <label className="space-y-1 text-sm">Start<Input type="time" value={templateStart} onChange={(event) => setTemplateStart(event.target.value)} /></label>
              <label className="space-y-1 text-sm">End<Input type="time" value={templateEnd} onChange={(event) => setTemplateEnd(event.target.value)} /></label>
            </div>
            <label className="block space-y-1 text-sm">Rotate every N days (optional)<Input type="number" min={1} value={templateRotation} onChange={(event) => setTemplateRotation(event.target.value)} /></label>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setTemplateDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={!templateTitle.trim() || addTemplate.isPending}>Save template</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function BlockEditorDialog({
  editor,
  courses,
  activities,
  pending,
  onClose,
  onSubmit,
  initial,
}: {
  editor: BlockEditorState | null
  courses: Awaited<ReturnType<typeof getCourses>>
  activities: Awaited<ReturnType<typeof getActivities>>
  pending: boolean
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  initial: BlockForm | null
}) {
  const [selectedCourse, setSelectedCourse] = useState(initial?.courseId ?? '')
  return <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{editor?.mode === 'edit' ? 'Edit planned block' : 'Plan a study block'}</DialogTitle><DialogDescription>Planned blocks are separate from completed study sessions.</DialogDescription></DialogHeader>
      {initial && <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm">Date<Input name="date" type="date" defaultValue={initial.date} required /></label>
          <label className="space-y-1 text-sm">Start<Input name="start" type="time" defaultValue={initial.start} required /></label>
          <label className="space-y-1 text-sm">End<Input name="end" type="time" defaultValue={initial.end} required /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">Course<select name="courseId" defaultValue={selectedCourse} required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" onChange={(event) => { setSelectedCourse(event.target.value); const activity = event.currentTarget.form?.elements.namedItem('activityId') as HTMLSelectElement | null; if (activity) activity.value = '' }}>{courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}</select></label>
          <label className="space-y-1 text-sm">Activity<select name="activityId" defaultValue={initial.activityId} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">No activity</option>{activities.filter((activity) => activity.courseId === selectedCourse).map((activity) => <option key={activity.id} value={activity.id}>{activity.name}</option>)}</select></label>
        </div>
        <label className="block space-y-1 text-sm">Note<textarea name="note" defaultValue={initial.note} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" /></label>
        <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={pending || courses.length === 0}>{editor?.mode === 'edit' ? 'Save changes' : 'Create planned block'}</Button></DialogFooter>
      </form>}
    </DialogContent>
  </Dialog>
}
