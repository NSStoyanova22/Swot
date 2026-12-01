import type { ShkoloPdfPageItem } from '../../shkolo-pdf.js'

const subjects = [
  { name: 'Гражданско образование', grades: [] },
  { name: 'Български език и литература', grades: [5, 6, 6, 5, 5] },
  { name: 'Немски език', grades: [6, 6], t1Final: 5 },
  { name: 'Математика', grades: [6, 6, 6] },
  { name: 'Гражданско образование', grades: [6, 4], t2Current: [6, 5] },
  { name: 'Физическо възпитание и спорт', grades: [5, 6, 6], t2Final: 5 },
  { name: 'Чужд език по професията (ОбПП)', grades: [6] },
  {
    name: 'Алгоритми и структури от данни - практика на професията (ИУЧ - СПП)',
    lineBreakAfter: 'Алгоритми и структури от данни -',
    grades: [6, 6, 6],
    yearFinal: 6,
  },
  {
    name: 'Алгоритми и структури от данни - теория на професията (ИУЧ - СПП)',
    lineBreakAfter: 'Алгоритми и структури от данни -',
    grades: [6, 6, 5],
  },
  {
    name: 'Интернет програмиране - практика на професията (ИУЧ - СПП)',
    lineBreakAfter: 'Интернет програмиране - практика',
    grades: [4, 4, 5, 6],
  },
  {
    name: 'Интернет програмиране - теория на професията (ИУЧ - СПП)',
    lineBreakAfter: 'Интернет програмиране - теория на',
    grades: [6, 4, 4, 4],
  },
  { name: 'Софтуерно инженерство - практика на професията (ИУЧ - СПП)', grades: [5, 6, 6] },
  { name: 'Софтуерно инженерство - теория на професията (ИУЧ - СПП)', grades: [5, 4, 5] },
  { name: 'Функционално програмиране - практика на професията (ИУЧ - СПП)', grades: [4] },
  { name: 'Функционално програмиране - теория на професията (ИУЧ - СПП)', grades: [4] },
  { name: 'Производствена практика (ИУЧ - СПП)', grades: [] },
  {
    name: 'Алгоритми и структури от данни - теория на професията (ИУЧ - РПП)',
    lineBreakAfter: 'Алгоритми и структури от данни -',
    grades: [6, 6],
  },
  { name: 'Математика (ИУЧ - РП/УП-А)', grades: [6, 6] },
  { name: 'Български език и литература (ФУЧ - ДП/ДрУП)', grades: [] },
  { name: 'Математика (ФУЧ - ДП/ДрУП)', grades: [] },
  { name: 'Спортни дейности (волейбол)', grades: [] },
  { name: 'Безопасност на движението', grades: [] },
  { name: 'Час на класа', grades: [] },
] as const

function addItem(items: ShkoloPdfPageItem[], page: number, str: string, x: number, y: number) {
  items.push({ page, str, x, y, width: Math.max(5, str.length * 4), height: 10 })
}

function addHeader(items: ShkoloPdfPageItem[], page: number, topY: number) {
  addItem(items, page, '№', 47.2, topY - 17.2)
  addItem(items, page, 'Предмет', 165.3, topY - 17.2)
  addItem(items, page, 'Първи', 344.9, topY)
  addItem(items, page, 'срок', 383.7, topY)
  addItem(items, page, 'Втори', 453.4, topY)
  addItem(items, page, 'срок', 489.7, topY)
  addItem(items, page, 'Годишна', 537.7, topY + 12)
  addItem(items, page, 'Текущи', 330.4, topY - 34.5)
  addItem(items, page, 'Срочна', 390.6, topY - 34.5)
  addItem(items, page, 'Текущи', 437.6, topY - 34.5)
  addItem(items, page, 'Срочна', 487, topY - 34.5)
}

export function makeShkoloTwoPageLayoutFixture() {
  const pageItemsByPage: Record<number, ShkoloPdfPageItem[]> = { 1: [], 2: [] }
  addHeader(pageItemsByPage[1]!, 1, 751.9)
  addHeader(pageItemsByPage[2]!, 2, 791.7)

  subjects.forEach((subject, index) => {
    const sourceRowNumber = index + 1
    const page = sourceRowNumber <= 17 ? 1 : 2
    const pageIndex = page === 1 ? index : index - 17
    const rowY = page === 1 ? 687.4 - pageIndex * 34 : 727.2 - pageIndex * 34
    const items = pageItemsByPage[page]!
    addItem(items, page, String(sourceRowNumber), 49.2, rowY)
    addItem(items, page, '\uE04C', 72.2, rowY)

    const breakAt = 'lineBreakAfter' in subject ? subject.lineBreakAfter : undefined
    const splitAt = breakAt ? subject.name.indexOf(breakAt) + breakAt.length : -1
    const firstLine = splitAt > 0 ? subject.name.slice(0, splitAt) : subject.name
    const secondLine = splitAt > 0 ? subject.name.slice(splitAt).trim() : ''
    addItem(items, page, firstLine, 87.3, rowY)
    if (secondLine) addItem(items, page, secondLine, 72.2, rowY - 17.2)

    subject.grades.forEach((grade, gradeIndex) => addItem(
      items,
      page,
      String(grade),
      324.9 + (gradeIndex % 3) * 18.7,
      rowY - 1.5 - Math.floor(gradeIndex / 3) * 18.7,
    ))
    if ('t1Final' in subject && subject.t1Final != null) addItem(items, page, String(subject.t1Final), 400, rowY - 1.5)
    if ('t2Current' in subject) subject.t2Current.forEach((grade, gradeIndex) => addItem(items, page, String(grade), 440 + gradeIndex * 18.7, rowY - 1.5))
    if ('t2Final' in subject && subject.t2Final != null) addItem(items, page, String(subject.t2Final), 495, rowY - 1.5)
    if ('yearFinal' in subject && subject.yearFinal != null) addItem(items, page, String(subject.yearFinal), 545, rowY - 1.5)
  })

  // This summary row is deliberately grade-shaped but must not be imported.
  addItem(pageItemsByPage[1]!, 1, 'Средноаритметично', 110.6, 53.7)
  addItem(pageItemsByPage[1]!, 1, '5.36', 338.2, 53.7)
  addItem(pageItemsByPage[1]!, 1, '27/11/2026, 10:51', 24, 819.4)
  addItem(pageItemsByPage[1]!, 1, '1/2', 560.8, 16.9)
  addItem(pageItemsByPage[2]!, 2, '27/11/2026, 10:51', 24, 819.4)
  addItem(pageItemsByPage[2]!, 2, '2/2', 560.8, 16.9)

  return {
    pageItemsByPage,
    pages: [
      { page: 1, text: 'Учебна година 2026/2027\nСредноаритметично 5.36\n1/2' },
      { page: 2, text: '2/2' },
    ],
  }
}
