import test from 'node:test'
import assert from 'node:assert/strict'

import { parseGradeSheetLine, parseGradeSheetText } from '../features/grades/parse-grade-sheet.ts'
import { matchExtractedCoursesToUserCourses } from '../features/grades/course-matching.ts'
import {
  computeElapsedMs,
  computeRemainingMs,
  computeRemainingSeconds,
  createElapsedTimerSnapshot,
  isTimerComplete,
  pauseTimer,
  startTimer,
} from '../lib/elapsed-timer.ts'

test('parseGradeSheetLine accepts decimal comma and trims whitespace', () => {
  assert.deepEqual(parseGradeSheetLine('  Математика   5,50  '), {
    courseName: 'Математика',
    gradeValue: 5.5,
  })
})

test('parseGradeSheetLine rejects empty, malformed, and non-numeric lines', () => {
  assert.equal(parseGradeSheetLine(''), null)
  assert.equal(parseGradeSheetLine('Математика'), null)
  assert.equal(parseGradeSheetLine('Математика отлично'), null)
})

test('parseGradeSheetText parses valid rows and skips headers or invalid rows', () => {
  assert.deepEqual(parseGradeSheetText(`Предмет Оценка
Математика 6
БЕЛ 5,25
невалиден
`), [
    { courseName: 'Математика', gradeValue: 6 },
    { courseName: 'БЕЛ', gradeValue: 5.25 },
  ])
})

test('course matching ignores accents and punctuation', () => {
  const [result] = matchExtractedCoursesToUserCourses(
    ['Български език-и литература'],
    [{ id: 'bg', name: 'Български език и литература' }],
  )

  assert.equal(result.matchedCourseId, 'bg')
  assert.equal(result.matchedCourseName, 'Български език и литература')
  assert.ok(result.score >= 0.55)
})

test('course matching leaves unrelated courses unmatched', () => {
  const [result] = matchExtractedCoursesToUserCourses(
    ['Физика'],
    [{ id: 'math', name: 'Математика' }],
    { threshold: 0.8 },
  )

  assert.equal(result.matchedCourseId, null)
  assert.equal(result.matchedCourseName, null)
  assert.ok(result.score < 0.8)
})

test('timer excludes paused time from elapsed duration', () => {
  const initial = createElapsedTimerSnapshot(10_000)
  const started = startTimer(initial, 1_000)
  const paused = pauseTimer(started, 4_000)
  const resumed = startTimer(paused, 7_000)

  assert.equal(computeElapsedMs(paused, 9_000), 3_000)
  assert.equal(resumed.pausedDurationMs, 3_000)
  assert.equal(computeElapsedMs(resumed, 10_000), 6_000)
  assert.equal(computeRemainingMs(resumed, 10_000), 4_000)
})

test('timer reports remaining seconds rounded up and completes at zero', () => {
  const started = startTimer(createElapsedTimerSnapshot(2_500), 1_000)

  assert.equal(computeRemainingSeconds(started, 1_001), 3)
  assert.equal(isTimerComplete(started, 3_499), false)
  assert.equal(isTimerComplete(started, 3_500), true)
})
