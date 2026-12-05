import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  Clock3,
  Gauge,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { getMe } from '@/api/me'
import { getAuthSession, logout, type AuthSession } from '@/api/auth'
import { ApiError } from '@/api/client'
import { AuthScreen } from '@/features/auth/auth-screen'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AchievementsPage } from '@/features/achievements/achievements-page'
import { CalendarPage } from '@/features/calendar/calendar-page'
import { CoursesPage } from '@/features/courses/courses-page'
import { DashboardPage } from '@/features/dashboard/dashboard-page'
import { CelebrationOverlay } from '@/features/celebration/CelebrationOverlay'
import { GradesPage } from '@/features/grades/grades-page'
import { InsightsPage } from '@/features/insights/insights-page'
import { SessionsPage } from '@/features/sessions/sessions-page'
import { SettingsPage } from '@/features/settings/settings-page'
import { TimerPage } from '@/features/timer/timer-page'
import { TIMER_FULLSCREEN_BODY_CLASS, TIMER_FULLSCREEN_CHANGE_EVENT } from '@/hooks/use-fullscreen'
import { useSessionSync } from '@/hooks/use-session-sync'
import { useUiPersonalization } from '@/hooks/use-ui-personalization'
import { useTheme } from '@/hooks/use-theme'
import { normalizeTheme } from '@/theme/applyTheme'
import { cn } from '@/lib/utils'

const bgText: Record<string, string> = {
  Dashboard: '\u0422\u0430\u0431\u043b\u043e', Timer: '\u0422\u0430\u0439\u043c\u0435\u0440',
  Sessions: '\u0421\u0435\u0441\u0438\u0438', Courses: '\u041a\u0443\u0440\u0441\u043e\u0432\u0435',
  Grades: '\u041e\u0446\u0435\u043d\u043a\u0438', Calendar: '\u041a\u0430\u043b\u0435\u043d\u0434\u0430\u0440',
  Insights: '\u0410\u043d\u0430\u043b\u0438\u0437\u0438', Achievements: '\u041f\u043e\u0441\u0442\u0438\u0436\u0435\u043d\u0438\u044f',
  Settings: '\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438', 'Sign out': '\u0418\u0437\u0445\u043e\u0434',
  'Start Timer': '\u0421\u0442\u0430\u0440\u0442\u0438\u0440\u0430\u0439 \u0442\u0430\u0439\u043c\u0435\u0440\u0430',
  'Start timer': '\u0421\u0442\u0430\u0440\u0442\u0438\u0440\u0430\u0439 \u0442\u0430\u0439\u043c\u0435\u0440\u0430',
  'Log session': '\u0417\u0430\u043f\u0438\u0448\u0438 \u0441\u0435\u0441\u0438\u044f',
  'Navigate pages': '\u041d\u0430\u0432\u0438\u0433\u0430\u0446\u0438\u044f \u043c\u0435\u0436\u0434\u0443 \u0441\u0442\u0440\u0430\u043d\u0438\u0446\u0438\u0442\u0435',
  'Show this guide': '\u041f\u043e\u043a\u0430\u0436\u0438 \u0442\u043e\u0432\u0430 \u0440\u044a\u043a\u043e\u0432\u043e\u0434\u0441\u0442\u0432\u043e',
  'Keyboard Shortcuts': '\u041a\u043b\u0430\u0432\u0438\u0448\u043d\u0438 \u043a\u043e\u043c\u0431\u0438\u043d\u0430\u0446\u0438\u0438',
  'Use shortcuts to move faster across the app.': '\u0418\u0437\u043f\u043e\u043b\u0437\u0432\u0430\u0439\u0442\u0435 \u043a\u043e\u043c\u0431\u0438\u043d\u0430\u0446\u0438\u0438\u0442\u0435, \u0437\u0430 \u0434\u0430 \u0441\u0435 \u043f\u0440\u0438\u0434\u0432\u0438\u0436\u0432\u0430\u0442\u0435 \u043f\u043e-\u0431\u044a\u0440\u0437\u043e.',
  English: '\u0410\u043d\u0433\u043b\u0438\u0439\u0441\u043a\u0438', Bulgarian: '\u0411\u044a\u043b\u0433\u0430\u0440\u0441\u043a\u0438',
  Close: '\u0417\u0430\u0442\u0432\u043e\u0440\u0438', Retry: '\u041e\u043f\u0438\u0442\u0430\u0439 \u043e\u0442\u043d\u043e\u0432\u043e',
  Course: '\u041a\u0443\u0440\u0441', Activity: '\u0414\u0435\u0439\u043d\u043e\u0441\u0442', Start: '\u041d\u0430\u0447\u0430\u043b\u043e', End: '\u041a\u0440\u0430\u0439',
  Subject: '\u041f\u0440\u0435\u0434\u043c\u0435\u0442', Grade: '\u041e\u0446\u0435\u043d\u043a\u0430', Average: '\u0421\u0440\u0435\u0434\u0435\u043d \u0443\u0441\u043f\u0435\u0445',
  Category: '\u041a\u0430\u0442\u0435\u0433\u043e\u0440\u0438\u044f', Scale: '\u0421\u043a\u0430\u043b\u0430', Weight: '\u0422\u0435\u0436\u0435\u0441\u0442',
  Date: '\u0414\u0430\u0442\u0430', Notes: '\u0411\u0435\u043b\u0435\u0436\u043a\u0438', Actions: '\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u044f',
  Cancel: '\u041e\u0442\u043a\u0430\u0437', Save: '\u0417\u0430\u043f\u0430\u0437\u0438', Delete: '\u0418\u0437\u0442\u0440\u0438\u0439', Edit: '\u0420\u0435\u0434\u0430\u043a\u0442\u0438\u0440\u0430\u0439',
  Add: '\u0414\u043e\u0431\u0430\u0432\u0438', Create: '\u0421\u044a\u0437\u0434\u0430\u0439', Import: '\u0418\u043c\u043f\u043e\u0440\u0442\u0438\u0440\u0430\u0439', Export: '\u0415\u043a\u0441\u043f\u043e\u0440\u0442\u0438\u0440\u0430\u0439',
  Search: '\u0422\u044a\u0440\u0441\u0438', Filter: '\u0424\u0438\u043b\u0442\u044a\u0440', Loading: '\u0417\u0430\u0440\u0435\u0436\u0434\u0430\u043d\u0435', Error: '\u0413\u0440\u0435\u0448\u043a\u0430', Success: '\u0423\u0441\u043f\u0435\u0445',
  Today: '\u0414\u043d\u0435\u0441', Week: '\u0421\u0435\u0434\u043c\u0438\u0446\u0430', Month: '\u041c\u0435\u0441\u0435\u0446', Year: '\u0413\u043e\u0434\u0438\u043d\u0430',
  Focus: '\u0424\u043e\u043a\u0443\u0441', Session: '\u0421\u0435\u0441\u0438\u044f',
  'Study Heatmap': '\u0422\u043e\u043f\u043b\u0438\u043d\u043d\u0430 \u043a\u0430\u0440\u0442\u0430 \u043d\u0430 \u0443\u0447\u0435\u043d\u0435\u0442\u043e',
  'Study overview': '\u041f\u0440\u0435\u0433\u043b\u0435\u0434 \u043d\u0430 \u0443\u0447\u0435\u043d\u0435\u0442\u043e',
  'No study data yet.': '\u0412\u0441\u0435 \u043e\u0449\u0435 \u043d\u044f\u043c\u0430 \u0434\u0430\u043d\u043d\u0438 \u0437\u0430 \u0443\u0447\u0435\u043d\u0435.',
  'All courses': '\u0412\u0441\u0438\u0447\u043a\u0438 \u043a\u0443\u0440\u0441\u043e\u0432\u0435',
  'Focus timer': '\u0422\u0430\u0439\u043c\u0435\u0440 \u0437\u0430 \u0444\u043e\u043a\u0443\u0441',
  'Did you finish the task?': '\u041f\u0440\u0438\u043a\u043b\u044e\u0447\u0438\u0445\u0442\u0435 \u043b\u0438 \u0437\u0430\u0434\u0430\u0447\u0430\u0442\u0430?',
  'No activity': '\u041d\u044f\u043c\u0430 \u0434\u0435\u0439\u043d\u043e\u0441\u0442', 'Working on': '\u0420\u0430\u0431\u043e\u0442\u0438\u0442\u0435 \u043f\u043e',
  'What did you work on? Supports Markdown.': '\u041f\u043e \u043a\u0430\u043a\u0432\u043e \u0440\u0430\u0431\u043e\u0442\u0438\u0445\u0442\u0435? \u041f\u043e\u0434\u0434\u044a\u0440\u0436\u0430 Markdown.',
  'Manual session': '\u0420\u044a\u0447\u043d\u0430 \u0441\u0435\u0441\u0438\u044f',
  'Track open-ended study time and save when you finish.': '\u0421\u043b\u0435\u0434\u0435\u0442\u0435 \u0432\u0440\u0435\u043c\u0435\u0442\u043e \u0437\u0430 \u0443\u0447\u0435\u043d\u0435 \u0438 \u0437\u0430\u043f\u0430\u0437\u0435\u0442\u0435 \u0441\u0435\u0441\u0438\u044f\u0442\u0430, \u043a\u043e\u0433\u0430\u0442\u043e \u043f\u0440\u0438\u043a\u043b\u044e\u0447\u0438\u0442\u0435.',
  'Why this recommendation?': '\u0417\u0430\u0449\u043e \u0442\u0430\u0437\u0438 \u043f\u0440\u0435\u043f\u043e\u0440\u044a\u043a\u0430?', Explanation: '\u041e\u0431\u044f\u0441\u043d\u0435\u043d\u0438\u0435',
  'Study sessions': '\u0423\u0447\u0435\u0431\u043d\u0438 \u0441\u0435\u0441\u0438\u0438', 'Planned blocks': '\u041f\u043b\u0430\u043d\u0438\u0440\u0430\u043d\u0438 \u0431\u043b\u043e\u043a\u043e\u0432\u0435',
  'Plan block': '\u041f\u043b\u0430\u043d\u0438\u0440\u0430\u0439 \u0431\u043b\u043e\u043a', 'Nothing planned for this day.': '\u041d\u044f\u043c\u0430 \u043f\u043b\u0430\u043d\u043e\u0432\u0435 \u0437\u0430 \u0442\u043e\u0437\u0438 \u0434\u0435\u043d.',
  'No sessions logged on this day.': '\u041d\u044f\u043c\u0430 \u0437\u0430\u043f\u0438\u0441\u0430\u043d\u0438 \u0441\u0435\u0441\u0438\u0438 \u0437\u0430 \u0442\u043e\u0437\u0438 \u0434\u0435\u043d.',
  'Tasks for this day': '\u0417\u0430\u0434\u0430\u0447\u0438 \u0437\u0430 \u0442\u043e\u0437\u0438 \u0434\u0435\u043d', Reminders: '\u041d\u0430\u043f\u043e\u043c\u043d\u044f\u043d\u0438\u044f',
  Tasks: '\u0417\u0430\u0434\u0430\u0447\u0438', 'Add task': '\u0414\u043e\u0431\u0430\u0432\u0438 \u0437\u0430\u0434\u0430\u0447\u0430',
  'No tasks in this month.': '\u041d\u044f\u043c\u0430 \u0437\u0430\u0434\u0430\u0447\u0438 \u0437\u0430 \u0442\u043e\u0437\u0438 \u043c\u0435\u0441\u0435\u0446.',
  'Schedule template': '\u0428\u0430\u0431\u043b\u043e\u043d \u0437\u0430 \u0433\u0440\u0430\u0444\u0438\u043a', 'Add template': '\u0414\u043e\u0431\u0430\u0432\u0438 \u0448\u0430\u0431\u043b\u043e\u043d',
  'Due date': '\u041a\u0440\u0430\u0435\u043d \u0441\u0440\u043e\u043a', Priority: '\u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442',
  'Create task': '\u0421\u044a\u0437\u0434\u0430\u0439 \u0437\u0430\u0434\u0430\u0447\u0430', 'Save template': '\u0417\u0430\u043f\u0430\u0437\u0438 \u0448\u0430\u0431\u043b\u043e\u043d\u0430',
  'Term Gradebook': '\u0414\u043d\u0435\u0432\u043d\u0438\u043a \u0437\u0430 \u0441\u0440\u043e\u043a\u0430', 'Overall average': '\u041e\u0431\u0449 \u0441\u0440\u0435\u0434\u0435\u043d \u0443\u0441\u043f\u0435\u0445',
  'Previous term': '\u041f\u0440\u0435\u0434\u0438\u0448\u0435\u043d \u0441\u0440\u043e\u043a', 'No comparison available': '\u041d\u044f\u043c\u0430 \u043d\u0430\u043b\u0438\u0447\u043d\u043e \u0441\u0440\u0430\u0432\u043d\u0435\u043d\u0438\u0435',
  'Best courses': '\u041d\u0430\u0439-\u0434\u043e\u0431\u0440\u0438 \u043a\u0443\u0440\u0441\u043e\u0432\u0435', 'Worst courses': '\u041d\u0430\u0439-\u0441\u043b\u0430\u0431\u0438 \u043a\u0443\u0440\u0441\u043e\u0432\u0435',
  'Selected course': '\u0418\u0437\u0431\u0440\u0430\u043d \u043a\u0443\u0440\u0441', 'Select course': '\u0418\u0437\u0431\u0435\u0440\u0438 \u043a\u0443\u0440\u0441',
  'Course average': '\u0421\u0440\u0435\u0434\u043d\u0430 \u043e\u0446\u0435\u043d\u043a\u0430 \u0437\u0430 \u043a\u0443\u0440\u0441\u0430', 'Recent trend': '\u041f\u043e\u0441\u043b\u0435\u0434\u043d\u0430 \u0442\u0435\u043d\u0434\u0435\u043d\u0446\u0438\u044f',
  'No course selected': '\u041d\u044f\u043c\u0430 \u0438\u0437\u0431\u0440\u0430\u043d \u043a\u0443\u0440\u0441', 'Needs Attention': '\u0418\u0437\u0438\u0441\u043a\u0432\u0430 \u0432\u043d\u0438\u043c\u0430\u043d\u0438\u0435',
  'Add Term': '\u0414\u043e\u0431\u0430\u0432\u0438 \u0441\u0440\u043e\u043a', 'School year': '\u0423\u0447\u0435\u0431\u043d\u0430 \u0433\u043e\u0434\u0438\u043d\u0430',
  'Add Grade': '\u0414\u043e\u0431\u0430\u0432\u0438 \u043e\u0446\u0435\u043d\u043a\u0430', 'Import grades': '\u0418\u043c\u043f\u043e\u0440\u0442\u0438\u0440\u0430\u0439 \u043e\u0446\u0435\u043d\u043a\u0438',
  'Paste text': '\u041f\u043e\u0441\u0442\u0430\u0432\u0438 \u0442\u0435\u043a\u0441\u0442', Preview: '\u041f\u0440\u0435\u0433\u043b\u0435\u0434', Status: '\u0421\u044a\u0441\u0442\u043e\u044f\u043d\u0438\u0435',
  'Download PDF': '\u0418\u0437\u0442\u0435\u0433\u043b\u0438 PDF', 'Study report': '\u041e\u0442\u0447\u0435\u0442 \u0437\u0430 \u0443\u0447\u0435\u043d\u0435\u0442\u043e',
  'Current average:': '\u0422\u0435\u043a\u0443\u0449 \u0441\u0440\u0435\u0434\u0435\u043d \u0443\u0441\u043f\u0435\u0445:', 'Resulting average:': '\u041d\u043e\u0432 \u0441\u0440\u0435\u0434\u0435\u043d \u0443\u0441\u043f\u0435\u0445:',

  // Remaining interface labels translated without changing component behavior.
  Name: '\u0418\u043c\u0435', Email: '\u0418\u043c\u0435\u0439\u043b', Password: '\u041f\u0430\u0440\u043e\u043b\u0430',
  'Welcome back': '\u0414\u043e\u0431\u0440\u0435 \u0434\u043e\u0448\u043b\u0438', 'Create your account': '\u0421\u044a\u0437\u0434\u0430\u0439\u0442\u0435 \u0430\u043a\u0430\u0443\u043d\u0442',
  'Please wait…': '\u041c\u043e\u043b\u044f, \u0438\u0437\u0447\u0430\u043a\u0430\u0439\u0442\u0435\u2026', 'Sign in': '\u0412\u0445\u043e\u0434', 'Create account': '\u0421\u044a\u0437\u0434\u0430\u0439 \u0430\u043a\u0430\u0443\u043d\u0442',
  'Log Past Session': '\u0414\u043e\u0431\u0430\u0432\u0438 \u043c\u0438\u043d\u0430\u043b\u0430 \u0441\u0435\u0441\u0438\u044f', 'Break minutes': '\u041c\u0438\u043d\u0443\u0442\u0438 \u043f\u043e\u0447\u0438\u0432\u043a\u0430',
  'No sessions logged yet': '\u0412\u0441\u0435 \u043e\u0449\u0435 \u043d\u044f\u043c\u0430 \u0437\u0430\u043f\u0438\u0441\u0430\u043d\u0438 \u0441\u0435\u0441\u0438\u0438', 'Log Distraction': '\u0417\u0430\u043f\u0438\u0448\u0438 \u043e\u0442\u0432\u043b\u0438\u0447\u0430\u043d\u0435',
  'Minutes lost': '\u0418\u0437\u0433\u0443\u0431\u0435\u043d\u0438 \u043c\u0438\u043d\u0443\u0442\u0438', 'Recent distractions': '\u0421\u043a\u043e\u0440\u043e\u0448\u043d\u0438 \u043e\u0442\u0432\u043b\u0438\u0447\u0430\u043d\u0438\u044f',
  'No distractions logged yet for this session.': '\u041d\u044f\u043c\u0430 \u0437\u0430\u043f\u0438\u0441\u0430\u043d\u0438 \u043e\u0442\u0432\u043b\u0438\u0447\u0430\u043d\u0438\u044f \u0437\u0430 \u0442\u0430\u0437\u0438 \u0441\u0435\u0441\u0438\u044f.',
  'Track date, time window, duration, and context for each study block.': '\u0421\u043b\u0435\u0434\u0438 \u0434\u0430\u0442\u0430\u0442\u0430, \u0432\u0440\u0435\u043c\u0435\u0432\u0438\u044f \u0438\u043d\u0442\u0435\u0440\u0432\u0430\u043b, \u043f\u0440\u043e\u0434\u044a\u043b\u0436\u0438\u0442\u0435\u043b\u043d\u043e\u0441\u0442\u0442\u0430 \u0438 \u043a\u043e\u043d\u0442\u0435\u043a\u0441\u0442\u0430 \u043d\u0430 \u0432\u0441\u0435\u043a\u0438 \u0443\u0447\u0435\u0431\u0435\u043d \u0431\u043b\u043e\u043a.',
  'Focus sounds': '\u0417\u0432\u0443\u0446\u0438 \u0437\u0430 \u0444\u043e\u043a\u0443\u0441', Volume: '\u0417\u0432\u0443\u043a', Playing: '\u0412\u044a\u0437\u043f\u0440\u043e\u0438\u0437\u0432\u0435\u0436\u0434\u0430\u043d\u0435', Paused: '\u041f\u0430\u0443\u0437\u0430',
  'White noise': '\u0411\u044f\u043b \u0448\u0443\u043c', Rain: '\u0414\u044a\u0436\u0434', 'Cafe ambience': '\u0410\u0442\u043c\u043e\u0441\u0444\u0435\u0440\u0430 \u043d\u0430 \u043a\u0430\u0444\u0435', 'Brown noise': '\u041a\u0430\u0444\u044f\u0432 \u0448\u0443\u043c',
  'Plan study blocks and review your sessions by day.': '\u041f\u043b\u0430\u043d\u0438\u0440\u0430\u0439 \u0443\u0447\u0435\u0431\u043d\u0438 \u0431\u043b\u043e\u043a\u043e\u0432\u0435 \u0438 \u043f\u0440\u0435\u0433\u043b\u0435\u0436\u0434\u0430\u0439 \u0441\u0435\u0441\u0438\u0438\u0442\u0435 \u043f\u043e \u0434\u0435\u043d.',
  'Previous month': '\u041f\u0440\u0435\u0434\u0438\u0448\u0435\u043d \u043c\u0435\u0441\u0435\u0446', 'Next month': '\u0421\u043b\u0435\u0434\u0432\u0430\u0449 \u043c\u0435\u0441\u0435\u0446',
  'Actual sessions': '\u0418\u0437\u043c\u0438\u043d\u0430\u043b\u0438 \u0441\u0435\u0441\u0438\u0438', 'View in Sessions': '\u0412\u0438\u0436 \u0432 \u0441\u0435\u0441\u0438\u0438',
  'No reminders yet.': '\u0412\u0441\u0435 \u043e\u0449\u0435 \u043d\u044f\u043c\u0430 \u043d\u0430\u043f\u043e\u043c\u043d\u044f\u043d\u0438\u044f.', 'Rename': '\u041f\u0440\u0435\u0438\u043c\u0435\u043d\u0443\u0432\u0430\u0439', Complete: '\u0417\u0430\u0432\u044a\u0440\u0448\u0438', Reopen: '\u041e\u0442\u0432\u043e\u0440\u0438 \u043e\u0442\u043d\u043e\u0432\u043e',
  'Task title': '\u0417\u0430\u0433\u043b\u0430\u0432\u0438\u0435 \u043d\u0430 \u0437\u0430\u0434\u0430\u0447\u0430\u0442\u0430', 'No due date': '\u041d\u044f\u043c\u0430 \u043a\u0440\u0430\u0435\u043d \u0441\u0440\u043e\u043a',
  'Set a recurring weekly block for your routine.': '\u0417\u0430\u0434\u0430\u0439 \u043f\u043e\u0432\u0442\u0430\u0440\u044f\u0449 \u0441\u0435 \u0435\u0436\u0435\u0441\u0435\u0434\u043c\u0438\u0447\u0435\u043d \u0431\u043b\u043e\u043a \u0437\u0430 \u0442\u0432\u043e\u044f\u0442\u0430 \u0440\u0443\u0442\u0438\u043d\u0430.',
  'Planned blocks are separate from completed study sessions.': '\u041f\u043b\u0430\u043d\u0438\u0440\u0430\u043d\u0438\u0442\u0435 \u0431\u043b\u043e\u043a\u043e\u0432\u0435 \u0441\u0430 \u043e\u0442\u0434\u0435\u043b\u043d\u0438 \u043e\u0442 \u0437\u0430\u0432\u044a\u0440\u0448\u0435\u043d\u0438\u0442\u0435 \u0443\u0447\u0435\u0431\u043d\u0438 \u0441\u0435\u0441\u0438\u0438.',
  'Loading sessions...': '\u0417\u0430\u0440\u0435\u0436\u0434\u0430\u043d\u0435 \u043d\u0430 \u0441\u0435\u0441\u0438\u0438\u2026', 'Loading courses...': '\u0417\u0430\u0440\u0435\u0436\u0434\u0430\u043d\u0435 \u043d\u0430 \u043a\u0443\u0440\u0441\u043e\u0432\u0435\u2026',
  'No course': '\u041d\u044f\u043c\u0430 \u043a\u0443\u0440\u0441', 'No category': '\u041d\u044f\u043c\u0430 \u043a\u0430\u0442\u0435\u0433\u043e\u0440\u0438\u044f',
  'Select category': '\u0418\u0437\u0431\u0435\u0440\u0438 \u043a\u0430\u0442\u0435\u0433\u043e\u0440\u0438\u044f', 'Select target subject...': '\u0418\u0437\u0431\u0435\u0440\u0438 \u0446\u0435\u043b\u0435\u0432\u0438 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u2026',
  'All subjects': '\u0412\u0441\u0438\u0447\u043a\u0438 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0438', 'Needs attention': '\u0418\u0437\u0438\u0441\u043a\u0432\u0430 \u0432\u043d\u0438\u043c\u0430\u043d\u0438\u0435', 'Has term grade': '\u0418\u043c\u0430 \u0441\u0440\u043e\u0447\u043d\u0430 \u043e\u0446\u0435\u043d\u043a\u0430',
  'Sort: Attention': '\u0421\u043e\u0440\u0442\u0438\u0440\u0430\u0439: \u0432\u043d\u0438\u043c\u0430\u043d\u0438\u0435', 'Sort: Name': '\u0421\u043e\u0440\u0442\u0438\u0440\u0430\u0439: \u0438\u043c\u0435', 'Sort: Average': '\u0421\u043e\u0440\u0442\u0438\u0440\u0430\u0439: \u0441\u0440\u0435\u0434\u0435\u043d \u0443\u0441\u043f\u0435\u0445', 'Sort: Last grade': '\u0421\u043e\u0440\u0442\u0438\u0440\u0430\u0439: \u043f\u043e\u0441\u043b\u0435\u0434\u043d\u0430 \u043e\u0446\u0435\u043d\u043a\u0430',
  'Delete course grades?': '\u0418\u0437\u0442\u0440\u0438\u0439 \u043e\u0446\u0435\u043d\u043a\u0438\u0442\u0435 \u0437\u0430 \u0442\u043e\u0437\u0438 \u043a\u0443\u0440\u0441?', 'Edit grade': '\u0420\u0435\u0434\u0430\u043a\u0442\u0438\u0440\u0430\u0439 \u043e\u0446\u0435\u043d\u043a\u0430', 'Term grade': '\u0421\u0440\u043e\u0447\u043d\u0430 \u043e\u0446\u0435\u043d\u043a\u0430',
  'Add grade': '\u0414\u043e\u0431\u0430\u0432\u0438 \u043e\u0446\u0435\u043d\u043a\u0430', 'Current grades': '\u0422\u0435\u043a\u0443\u0449\u0438 \u043e\u0446\u0435\u043d\u043a\u0438', 'What-if Grade Calculator': '\u041a\u0430\u043b\u043a\u0443\u043b\u0430\u0442\u043e\u0440 \u201e\u0410\u043a\u043e \u2026\u201c',
  'No grades recorded for this course yet.': '\u0412\u0441\u0435 \u043e\u0449\u0435 \u043d\u044f\u043c\u0430 \u0432\u044a\u0432\u0435\u0434\u0435\u043d\u0438 \u043e\u0446\u0435\u043d\u043a\u0438 \u0437\u0430 \u0442\u043e\u0437\u0438 \u043a\u0443\u0440\u0441.',

  'Today Minutes': '\u041c\u0438\u043d\u0443\u0442\u0438 \u0434\u043d\u0435\u0441', 'Target:': '\u0426\u0435\u043b:','of daily target': '\u043e\u0442 \u0434\u043d\u0435\u0432\u043d\u0430\u0442\u0430 \u0446\u0435\u043b',
  'Week Minutes': '\u041c\u0438\u043d\u0443\u0442\u0438 \u0437\u0430 \u0441\u0435\u0434\u043c\u0438\u0446\u0430\u0442\u0430', 'Monday to today': '\u041e\u0442 \u043f\u043e\u043d\u0435\u0434\u0435\u043b\u043d\u0438\u043a \u0434\u043e \u0434\u043d\u0435\u0441',
  'Month Minutes': '\u041c\u0438\u043d\u0443\u0442\u0438 \u0437\u0430 \u043c\u0435\u0441\u0435\u0446\u0430', 'Current month total': '\u041e\u0431\u0449\u043e \u0437\u0430 \u0442\u0435\u043a\u0443\u0449\u0438\u044f \u043c\u0435\u0441\u0435\u0446',
  Productivity: '\u041f\u0440\u043e\u0434\u0443\u043a\u0442\u0438\u0432\u043d\u043e\u0441\u0442', Weekly: '\u0421\u0435\u0434\u043c\u0438\u0447\u043d\u043e', 'avg:': '\u0441\u0440\u0435\u0434\u043d\u043e:',
  'Productivity score updates from your sessions.': '\u041e\u0446\u0435\u043d\u043a\u0430\u0442\u0430 \u0437\u0430 \u043f\u0440\u043e\u0434\u0443\u043a\u0442\u0438\u0432\u043d\u043e\u0441\u0442 \u0441\u0435 \u0430\u043a\u0442\u0443\u0430\u043b\u0438\u0437\u0438\u0440\u0430 \u0441\u043f\u043e\u0440\u0435\u0434 \u0442\u0432\u043e\u0438\u0442\u0435 \u0441\u0435\u0441\u0438\u0438.',
  'Tomorrow Prediction': '\u041f\u0440\u043e\u0433\u043d\u043e\u0437\u0430 \u0437\u0430 \u0443\u0442\u0440\u0435', 'Study probability:': '\u0412\u0435\u0440\u043e\u044f\u0442\u043d\u043e\u0441\u0442 \u0437\u0430 \u0443\u0447\u0435\u043d\u0435:',
  Confidence: '\u0423\u0432\u0435\u0440\u0435\u043d\u043e\u0441\u0442', 'Prediction adapts as your study pattern evolves.': '\u041f\u0440\u043e\u0433\u043d\u043e\u0437\u0430\u0442\u0430 \u0441\u0435 \u0430\u0434\u0430\u043f\u0442\u0438\u0440\u0430 \u0441 \u0440\u0430\u0437\u0432\u0438\u0442\u0438\u0435\u0442\u043e \u043d\u0430 \u0442\u0432\u043e\u044f\u0442\u0430 \u043c\u0430\u043d\u0435\u0440\u0430 \u043d\u0430 \u0443\u0447\u0435\u043d\u0435.',
  Medals: '\u041c\u0435\u0434\u0430\u043b\u0438', 'Daily performance awards': '\u0414\u043d\u0435\u0432\u043d\u0438 \u043d\u0430\u0433\u0440\u0430\u0434\u0438 \u0437\u0430 \u043f\u043e\u0441\u0442\u0438\u0436\u0435\u043d\u0438\u044f',
}

const originalText = new WeakMap<Node, string>()
const originalAttributes = new WeakMap<Element, Map<string, string>>()

function translateBuiltInText(root: HTMLElement, language: 'en' | 'bg') {
  const dictionary = language === 'bg'
    ? bgText
    : Object.fromEntries(Object.entries(bgText).map(([english, bulgarian]) => [bulgarian, english]))
  const translate = (value: string) => {
    const trimmed = value.trim()
    if (dictionary[trimmed]) return value.replace(trimmed, dictionary[trimmed])
    return value.replace(/\p{L}+/gu, (word) => dictionary[word] ?? word)
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let node: Node | null
  while ((node = walker.nextNode())) {
    if (!originalText.has(node)) originalText.set(node, node.textContent ?? '')
    const source = originalText.get(node) ?? ''
    const translated = language === 'bg' ? translate(source) : source
    if (node.textContent !== translated) node.textContent = translated
  }
  for (const element of root.querySelectorAll<HTMLElement>('*')) {
    let originals = originalAttributes.get(element)
    if (!originals) {
      originals = new Map<string, string>()
      originalAttributes.set(element, originals)
    }
    for (const attribute of ['placeholder', 'aria-label', 'title']) {
      const value = element.getAttribute(attribute)
      if (value && !originals.has(attribute)) originals.set(attribute, value)
      const source = originals.get(attribute)
      if (source) {
        const translated = language === 'bg' ? translate(source) : source
        if (value !== translated) element.setAttribute(attribute, translated)
      }
    }
  }
}

const navigation = [
  { name: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { name: 'Timer', label: 'Timer', icon: Clock3 },
  { name: 'Sessions', label: 'Sessions', icon: Gauge },
  { name: 'Courses', label: 'Courses', icon: BookOpen },
  { name: 'Grades', label: 'Grades', icon: GraduationCap },
  { name: 'Calendar', label: 'Calendar', icon: CalendarDays },
  { name: 'Insights', label: 'Insights', icon: BarChart3 },
  { name: 'Achievements', label: 'Achievements', icon: Award },
  { name: 'Settings', label: 'Settings', icon: Settings },
] as const

type NavName = (typeof navigation)[number]['name']
type EvidenceDeepLinkTarget = {
  nav: NavName
  anchorId: string
}

const navLabels: Record<NavName, string> = Object.fromEntries(navigation.map((item) => [item.name, item.label])) as Record<
  NavName,
  string
>
const deepLinkAnchorNavMap: Partial<Record<string, NavName>> = {
  'dashboard-study-heatmap': 'Dashboard',
  'insights-study-trends': 'Insights',
  'insights-weekday-analysis': 'Insights',
  'insights-recommendations': 'Insights',
  'insights-at-risk': 'Insights',
}

function WorkspaceApp({ authSession, onLogout }: { authSession: AuthSession; onLogout: () => void }) {
  const [activeNav, setActiveNav] = useState<NavName>('Dashboard')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [createSessionSignal, setCreateSessionSignal] = useState(0)
  const [startTimerSignal, setStartTimerSignal] = useState(0)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [timerFullscreenActive, setTimerFullscreenActive] = useState(false)
  const [pendingEvidenceTarget, setPendingEvidenceTarget] = useState<EvidenceDeepLinkTarget | null>(null)
  const [language, setLanguage] = useState<'en' | 'bg'>(() => localStorage.getItem('swot-language') === 'bg' ? 'bg' : 'en')
  useSessionSync()
  const { setTheme } = useTheme()
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: ({ signal }) => getMe(signal),
  })
  useUiPersonalization(meQuery.data?.uiPreferences)

  useEffect(() => {
    localStorage.setItem('swot-language', language)
    document.documentElement.lang = language
    const root = document.querySelector<HTMLElement>('.app-surface')
    if (!root) return
    const update = () => translateBuiltInText(root, language)
    update()
    const observer = new MutationObserver(update)
    observer.observe(root, { subtree: true, childList: true, characterData: true })
    return () => observer.disconnect()
  }, [language])

  useEffect(() => {
    const serverTheme = meQuery.data?.uiPreferences?.themePreset
    if (serverTheme) setTheme(normalizeTheme(serverTheme))
  }, [meQuery.data?.uiPreferences?.themePreset, setTheme])

  useEffect(() => {
    const syncTimerFullscreenState = () => {
      setTimerFullscreenActive(
        document.body.classList.contains(TIMER_FULLSCREEN_BODY_CLASS) || Boolean(document.fullscreenElement),
      )
    }

    syncTimerFullscreenState()
    window.addEventListener(TIMER_FULLSCREEN_CHANGE_EVENT, syncTimerFullscreenState as EventListener)
    document.addEventListener('fullscreenchange', syncTimerFullscreenState)

    return () => {
      window.removeEventListener(TIMER_FULLSCREEN_CHANGE_EVENT, syncTimerFullscreenState as EventListener)
      document.removeEventListener('fullscreenchange', syncTimerFullscreenState)
    }
  }, [])

  useEffect(() => {
    if (!mobileSidebarOpen) return
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileSidebarOpen(false)
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [mobileSidebarOpen])

  useEffect(() => {
    const syncFromHash = () => {
      const anchorId = window.location.hash.replace(/^#/, '')
      if (!anchorId) return
      const nav = deepLinkAnchorNavMap[anchorId]
      if (!nav) return
      setActiveNav(nav)
      setPendingEvidenceTarget({ nav, anchorId })
    }

    syncFromHash()
    window.addEventListener('hashchange', syncFromHash)
    return () => window.removeEventListener('hashchange', syncFromHash)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const isTypingTarget =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable

      if (isTypingTarget && !event.metaKey && !event.ctrlKey && !event.altKey) return

      if ((event.metaKey || event.ctrlKey) && event.key === '/') {
        event.preventDefault()
        setShortcutsOpen(true)
        return
      }

      if (event.key === '?') {
        event.preventDefault()
        setShortcutsOpen(true)
        return
      }

      if (event.shiftKey && event.key.toLowerCase() === 't') {
        event.preventDefault()
        setActiveNav('Timer')
        setStartTimerSignal((current) => current + 1)
        return
      }

      if (event.shiftKey && event.key.toLowerCase() === 'l') {
        event.preventDefault()
        setActiveNav('Sessions')
        setCreateSessionSignal((current) => current + 1)
        return
      }

      if (event.altKey) {
        const pageByIndex: Record<string, NavName> = {
          '1': 'Dashboard',
          '2': 'Timer',
          '3': 'Sessions',
          '4': 'Courses',
          '5': 'Grades',
          '6': 'Calendar',
          '7': 'Insights',
          '8': 'Achievements',
          '9': 'Settings',
        }
        const targetPage = pageByIndex[event.key]
        if (targetPage) {
          event.preventDefault()
          setActiveNav(targetPage)
          setPendingEvidenceTarget(null)
          setMobileSidebarOpen(false)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const renderActivePage = () => {
    if (activeNav === 'Settings') return (
      <SettingsPage />
    )
    if (activeNav === 'Sessions') return <SessionsPage openCreateSignal={createSessionSignal} />
    if (activeNav === 'Timer') return <TimerPage startFocusSignal={startTimerSignal} />
    if (activeNav === 'Courses') return <CoursesPage />
    if (activeNav === 'Grades') return <GradesPage />
    if (activeNav === 'Calendar') return <CalendarPage
      onViewSessions={() => {
        setActiveNav('Sessions')
        window.history.pushState({}, '', '/sessions')
      }}
      onStartFocusTask={() => {
        setActiveNav('Timer')
        setStartTimerSignal((current) => current + 1)
        window.history.pushState({}, '', '/timer')
      }}
    />
    if (activeNav === 'Achievements') return <AchievementsPage />
    if (activeNav === 'Insights') {
      return (
        <InsightsPage
          pendingAnchorId={pendingEvidenceTarget?.nav === 'Insights' ? pendingEvidenceTarget.anchorId : null}
          onPendingAnchorHandled={() =>
            setPendingEvidenceTarget((current) => (current?.nav === 'Insights' ? null : current))
          }
        />
      )
    }
    return (
      <DashboardPage
        onDeepLink={(target) => {
          window.history.replaceState({}, '', `#${target.anchorId}`)
          setActiveNav(target.nav)
          setPendingEvidenceTarget(target)
          setMobileSidebarOpen(false)
        }}
        pendingAnchorId={pendingEvidenceTarget?.nav === 'Dashboard' ? pendingEvidenceTarget.anchorId : null}
        onPendingAnchorHandled={() =>
          setPendingEvidenceTarget((current) => (current?.nav === 'Dashboard' ? null : current))
        }
      />
    )
  }

  return (
    <div className="app-surface min-h-screen bg-background font-sans text-foreground">
      <CelebrationOverlay />
      {!timerFullscreenActive && mobileSidebarOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Close sidebar"
        />
      ) : null}

      <div className="flex min-h-screen">
        <motion.aside
          layout
          className={cn(
            'fixed inset-y-0 left-0 z-40 flex h-screen flex-col border-r border-border/70 bg-card/90 p-4 backdrop-blur-sm transition-all duration-200 md:sticky md:top-0 md:translate-x-0',
            timerFullscreenActive && 'hidden',
            sidebarCollapsed ? 'md:w-20' : 'md:w-64',
            mobileSidebarOpen ? 'translate-x-0 w-64' : '-translate-x-full w-64',
          )}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="flex h-14 shrink-0 items-center justify-between gap-2 px-1">
            <p className={cn('text-lg font-bold tracking-[0.18em]', sidebarCollapsed && 'md:text-xs')}>SWOT</p>
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={() => setMobileSidebarOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <nav className="mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto">
            {navigation.map((item) => (
              <motion.div key={item.name} whileHover={{ x: 2 }} whileTap={{ scale: 0.99 }}>
                <Button
                  variant={activeNav === item.name ? 'secondary' : 'ghost'}
                  className={cn(
                    'h-10 w-full justify-start gap-3 rounded-lg px-3',
                    sidebarCollapsed && 'md:justify-center md:px-0',
                    activeNav === item.name && 'border border-border/50',
                  )}
                  onClick={() => {
                    setActiveNav(item.name)
                    setPendingEvidenceTarget(null)
                    setMobileSidebarOpen(false)
                  }}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className={cn(sidebarCollapsed && 'md:hidden')}>{language === 'bg' ? bgText[item.label] : item.label}</span>
                </Button>
              </motion.div>
            ))}
          </nav>

          <div className="mt-auto shrink-0 space-y-2 border-t border-border/70 pt-3" title={authSession.user.email}>
            <p className={cn('truncate text-xs text-muted-foreground', sidebarCollapsed && 'md:hidden')}>
              {authSession.user.email}
            </p>
            <Button
              variant="outline"
              size={sidebarCollapsed ? 'icon' : 'sm'}
              className={cn('w-full', sidebarCollapsed && 'md:w-9')}
              onClick={onLogout}
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
              <span className={cn(sidebarCollapsed && 'md:hidden')}>{language === 'bg' ? bgText['Sign out'] : 'Sign out'}</span>
            </Button>
            <Button
              variant="ghost"
              size={sidebarCollapsed ? 'icon' : 'sm'}
              className={cn('w-full', sidebarCollapsed && 'md:w-9')}
              onClick={() => setLanguage((current) => current === 'en' ? 'bg' : 'en')}
              aria-label={language === 'en' ? 'Switch language to Bulgarian' : 'Switch language to English'}
              title={language === 'en' ? 'Switch language to Bulgarian' : 'Switch language to English'}
            >
              <span aria-hidden="true">{language === 'en' ? 'BG' : 'EN'}</span>
              <span className={cn(sidebarCollapsed && 'md:hidden')}>{language === 'en' ? 'Bulgarian' : 'English'}</span>
            </Button>
          </div>
        </motion.aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header
            className={cn(
              'sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border/70 bg-background/80 px-4 backdrop-blur-sm md:px-8',
              timerFullscreenActive && 'hidden',
            )}
          >
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" className="md:hidden" onClick={() => setMobileSidebarOpen(true)}>
                <Menu className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="hidden md:inline-flex"
                onClick={() => setSidebarCollapsed((current) => !current)}
              >
                {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              </Button>
              <p className="text-sm font-medium text-muted-foreground">{language === 'bg' ? bgText[navLabels[activeNav]] : navLabels[activeNav]}</p>
            </div>

            <div className="flex items-center gap-2 md:gap-3">
              <ThemeSwitcher />
              <Button
                onClick={() => {
                  setActiveNav('Timer')
                  setStartTimerSignal((current) => current + 1)
                }}
              >
                {language === 'bg' ? bgText['Start Timer'] : 'Start Timer'}
              </Button>
              <Button variant="outline" size="icon" onClick={() => setShortcutsOpen(true)} aria-label="Show keyboard shortcuts">
                ?
              </Button>
            </div>
          </header>

          <main className={cn('space-y-7 p-4 md:p-8', timerFullscreenActive && 'space-y-0 p-0')}>
            <AnimatePresence mode="wait">
              <motion.div
                key={activeNav}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                {renderActivePage()}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Keyboard Shortcuts</DialogTitle>
            <DialogDescription>Use shortcuts to move faster across the app.</DialogDescription>
          </DialogHeader>
          <div className="mt-3 space-y-2 rounded-lg border border-border/70 bg-background/70 p-3 text-sm">
            <p className="flex items-center justify-between"><span>Start timer</span> <kbd className="rounded border px-1.5 py-0.5 text-xs">Shift + T</kbd></p>
            <p className="flex items-center justify-between"><span>Log session</span> <kbd className="rounded border px-1.5 py-0.5 text-xs">Shift + L</kbd></p>
            <p className="flex items-center justify-between"><span>Navigate pages</span> <kbd className="rounded border px-1.5 py-0.5 text-xs">Alt + 1..0</kbd></p>
            <p className="flex items-center justify-between"><span>Show this guide</span> <kbd className="rounded border px-1.5 py-0.5 text-xs">?</kbd></p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function App() {
  const queryClient = useQueryClient()
  const sessionQuery = useQuery({
    queryKey: ['auth-session'],
    queryFn: ({ signal }) => getAuthSession(signal),
    retry: false,
    staleTime: 60_000,
  })
  const logoutMutation = useMutation({
    mutationFn: logout,
    onSuccess: async () => {
      await queryClient.clear()
      queryClient.setQueryData(['auth-session'], null)
    },
  })

  if (sessionQuery.isPending) {
    return <main className="app-surface grid min-h-screen place-items-center bg-background text-foreground"><div className="text-sm text-muted-foreground">Restoring your session…</div></main>
  }

  if (sessionQuery.isError && !(sessionQuery.error instanceof ApiError && sessionQuery.error.status === 401)) {
    return <main className="app-surface grid min-h-screen place-items-center bg-background px-4 text-foreground"><div className="max-w-sm text-center"><p role="alert" className="text-sm text-destructive">Could not restore your session. Check your connection and try again.</p><Button className="mt-4" onClick={() => void sessionQuery.refetch()}>Retry</Button></div></main>
  }

  if (!sessionQuery.data) {
    return <AuthScreen onAuthenticated={(session) => queryClient.setQueryData(['auth-session'], session)} />
  }

  return <><WorkspaceApp authSession={sessionQuery.data} onLogout={() => logoutMutation.mutate()} />{logoutMutation.isError ? <div role="alert" className="fixed bottom-4 right-4 z-50 rounded-lg border bg-card p-3 text-sm text-destructive">Could not sign out. Please try again.</div> : null}</>
}

export default App
