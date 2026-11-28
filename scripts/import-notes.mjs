// מייבא את תמלולי ההרצאות מהכספת של Obsidian לתיקייה content/ של האתר.
//
//   node scripts/import-notes.mjs [תיקיית הכספת]
//
// ברירת המחדל לכספת היא NOTES_DIR, ואם הוא לא מוגדר, המיקום ב-OneDrive.
// הסקריפט מוחק ובונה מחדש את התיקיות של ההרצאות ואת content/images, ולא נוגע
// ב-content/index.md. מריצים אותו שוב אחרי כל שינוי בסיכומים.
//
// מה הוא עושה לכל הרצאה:
//   - מדלג על מה שלפני הפרק הראשון: עמוד השער, תוכן העניינים, הקרדיט ואינדקס השאלות;
//   - מפצל לעמוד לכל כותרת # (פרק). הכותרת הופכת ל-title, ושם ההרצאה ל-group;
//   - מחליף כל "#### דוגמה N" בעוגן בלתי נראה (id="ex-N"), ורושם את הדוגמאות
//     ב-exercises בראש העמוד. הרכיב Exercises של הבסיס מציג אותן בעמודה הצדדית;
//   - מתקן קישורים פנימיים ([[#כותרת]], [[#דוגמה 3]]) כך שיצביעו לעמוד הנכון;
//   - מעתיק את התמונות שהעמודים מציגים ל-content/images.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const vault = resolve(
  process.argv[2] ??
    process.env.NOTES_DIR ??
    join(
      process.env.HOME,
      "Library/CloudStorage/OneDrive-Personal/Computer Science/ת ארכיון קורסים/סטטיסטיקה מכוונת למידה/Learning Oriented Statistics BOOK",
    ),
)
const lecturesDir = join(vault, "א תמלול הרצאות")
const content = join(here, "content")

// ההרצאות שבאתר, לפי הסדר. file: תחילת שם הקובץ בכספת. pages: כתובת לכל פרק (#), לפי הסדר.
const LECTURES = [
  { file: "1 - ", dir: "01-probability-review", title: "חזרה על הסתברות",
    pages: ["01-probability-basics", "02-discrete-random-variables", "03-continuous-random-variables"] },
  { file: "2 - ", dir: "02-normal-distribution", title: "התפלגות נורמלית ומשפט הגבול המרכזי",
    pages: ["01-normal-distribution", "02-central-limit-theorem"] },
  { file: "3 - ", dir: "03-stochastic-processes", title: "מבוא לתהליכים סטוכסטיים",
    pages: ["01-stochastic-processes", "02-markov-chains", "03-classifying-states"] },
  { file: "4 - ", dir: "04-hidden-markov-models", title: "שרשראות מרקוב נסתרות",
    pages: ["01-hidden-markov-models", "02-algorithms"] },
  { file: "5 - ", dir: "05-descriptive-statistics", title: "סטטיסטיקה תיאורית",
    pages: ["01-introduction", "02-fine-print", "03-variable-types", "04-distribution-shapes"] },
  { file: "6 ", dir: "06-hypothesis-testing", title: "מושגים בסיסיים בבדיקת השערות",
    pages: ["01-statistical-inference", "02-hypothesis-testing"] },
  { file: "7 - ", dir: "07-testing-the-mean", title: "בדיקת השערות על התוחלת",
    pages: ["01-where-we-are", "02-known-variance", "03-confidence-intervals"] },
  { file: "8 - ", dir: "08-t-tests", title: "מבחני טי",
    // "# 0 תזכורת" נכנס לתחילת הפרק הראשון.
    pages: ["01-one-sample", "02-comparing-means", "03-confidence-interval-for-difference"] },
  { file: "9 - ", dir: "09-nonparametric-tests", title: "מבחנים א־פרמטריים",
    pages: ["01-parametric-to-nonparametric", "02-wilcoxon", "03-sign-test", "04-mann-whitney"] },
  { file: "10 - ", dir: "10-chi-square", title: "מבחן אי־תלות וטיב התאמה",
    pages: ["01-goodness-of-fit", "02-independence"] },
  // כל פרק כאן משלים הרצאה אחרת (7 עד 10) עם אותן דוגמאות, בקוד.
  { file: "11 - ", dir: "11-python", title: "פייתון",
    pages: ["01-normal-distribution", "02-t-tests", "03-nonparametric-tests", "04-chi-square"] },
  { file: "12 ", dir: "12-exam-review", title: "חזרה לקראת המבחן",
    pages: ["01-exam-review"] },
]

// כותרות זמניות שלא צריכות להגיע לאתר.
const PLACEHOLDER_HEADINGS = new Set(["חסר כותרת"])

const files = readdirSync(lecturesDir).filter((name) => name.endsWith(".md"))
const problems = []
const images = new Set()

// ---------------------------------------------------------------- קריאה ופיצול

const lectures = LECTURES.map((lecture) => {
  const name = files.find((f) => f.startsWith(lecture.file) || f.startsWith(lecture.file.replace(" - ", " – ")))
  if (!name) throw new Error(`לא נמצא קובץ להרצאה ${lecture.file}`)
  const text = readFileSync(join(lecturesDir, name), "utf8").replace(/\r\n/g, "\n")
  return { ...lecture, source: name, chapters: splitChapters(text, name) }
})

function splitChapters(text, name) {
  const lines = text.split("\n")
  const chapters = []
  let fence = null
  let current = null
  for (const line of lines) {
    const marker = line.match(/^\s*(`{3,}|~{3,})/)
    if (marker) {
      if (!fence) fence = marker[1]
      else if (line.trim().startsWith(fence)) fence = null
    }
    const heading = !fence && line.match(/^# (\d+)\.?\s+(.+?)\s*$/)
    if (heading) {
      current = { number: heading[1], title: heading[2], lines: [] }
      chapters.push(current)
    } else if (current) {
      current.lines.push(line)
    }
  }
  if (chapters.length === 0) problems.push(`${name}: לא נמצאו פרקים`)
  return chapters
}

for (const lecture of lectures) {
  // פרק 0 (תזכורת) מצטרף לפרק שאחריו, ככותרת ##.
  const zero = lecture.chapters.findIndex((c) => c.number === "0")
  if (zero !== -1 && lecture.chapters[zero + 1]) {
    const [intro] = lecture.chapters.splice(zero, 1)
    lecture.chapters[zero].lines.unshift(`## ${intro.title}`, ...intro.lines)
  }
  if (lecture.chapters.length !== lecture.pages.length) {
    throw new Error(
      `${lecture.source}: ${lecture.chapters.length} פרקים, אבל ${lecture.pages.length} כתובות ב-LECTURES. עדכנו את הרשימה.`,
    )
  }
  lecture.chapters.forEach((chapter, i) => {
    chapter.slug = `${lecture.dir}/${lecture.pages[i]}`
  })
}

// ---------------------------------------------------------------- עוגנים: כותרות ודוגמאות

// Obsidian משמיט מקישור לכותרת סימנים כמו ":" ו-"?", אז משווים בלעדיהם.
const normal = (s) => s.replace(/[:?!,"'׳״]/g, "").replace(/\s+/g, " ").trim()

for (const lecture of lectures) {
  lecture.headings = new Map() // טקסט כותרת → slug של העמוד
  lecture.examples = new Map() // "3" → { slug, id } של ההופעה הראשונה
  for (const chapter of lecture.chapters) {
    for (const text of [`${chapter.number} ${chapter.title}`, `${chapter.number}. ${chapter.title}`]) {
      lecture.headings.set(normal(text), { slug: chapter.slug, chapter: true })
    }
    chapter.exercises = []
    const counts = new Map()
    let fence = null
    chapter.lines = chapter.lines.map((line) => {
      const marker = line.match(/^\s*(`{3,}|~{3,})/)
      if (marker) {
        if (!fence) fence = marker[1]
        else if (line.trim().startsWith(fence)) fence = null
      }
      if (fence) return line
      const h = line.match(/^(#{2,6})\s+(.+?)\s*$/)
      if (!h) return line
      const ex = h[2].match(/^דוגמה\s+(\d+)\s*(.*)$/)
      if (h[1] === "####" && ex) {
        const n = ex[1]
        const note = ex[2].replace(/^\((.*)\)$/, "$1").trim()
        const continued = /^המשך/.test(note)
        const seen = counts.get(n) ?? 0
        counts.set(n, seen + 1)
        const id = seen === 0 ? `ex-${n}` : `ex-${n}-${seen + 1}`
        chapter.exercises.push({ n, id, ...(note ? { note } : {}), ...(continued ? { continued: true } : {}) })
        if (!lecture.examples.has(n)) lecture.examples.set(n, { slug: chapter.slug, id })
        return `<span class="hd-exercise-anchor" id="${id}"></span>`
      }
      if (PLACEHOLDER_HEADINGS.has(h[2].replace(/^[\d.a-z]+\s+/, ""))) return ""
      lecture.headings.set(normal(h[2]), { slug: chapter.slug, text: h[2] })
      return line
    })
  }
}

// ---------------------------------------------------------------- כתיבת העמודים

for (const lecture of lectures) rmSync(join(content, lecture.dir), { recursive: true, force: true })
rmSync(join(content, "images"), { recursive: true, force: true })

const yamlString = (s) => JSON.stringify(s)

for (const lecture of lectures) {
  mkdirSync(join(content, lecture.dir), { recursive: true })
  for (const chapter of lecture.chapters) {
    let body = chapter.lines.join("\n")
    body = compactHtml(body)
    body = obsidianOnly(body)
    body = fixLinks(body, lecture, chapter)
    body = collectImages(body)
    body = body.replace(/\n{3,}/g, "\n\n").trim()

    const front = [
      "---",
      `title: ${yamlString(chapter.title)}`,
      `group: ${yamlString(lecture.title)}`,
      `lecture: ${lectures.indexOf(lecture) + 1}`,
    ]
    if (chapter.exercises.length) {
      front.push("exercises:")
      for (const ex of chapter.exercises) {
        front.push(`  - n: ${yamlString(ex.n)}`, `    id: ${ex.id}`)
        if (ex.note) front.push(`    note: ${yamlString(ex.note)}`)
        if (ex.continued) front.push(`    continued: true`)
      }
    }
    front.push("---", "")
    writeFileSync(join(content, `${chapter.slug}.md`), front.join("\n") + "\n" + body + "\n")
  }
}

// בלוק HTML (כמו הטבלאות שב-<div class="stats-table-container">) נגמר ב-Markdown
// בשורה הריקה הראשונה, ושורות מוזחות אחריה הופכות לבלוק קוד. אז מוחקים מתוכו
// שורות ריקות והערות HTML, ומבטלים את ההזחה.
function compactHtml(body) {
  return body.replace(/^<div class="[^"]*">\n[\s\S]*?\n<\/div>$/gm, (block) =>
    block
      .replace(/<!--[\s\S]*?-->/g, "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n"),
  )
}

// דברים ש-Obsidian סולח עליהם והאתר לא:
//   - רווח קשיח (nbsp) אחרי סוג תיבת ההבלטה, "> [!משפט] ": Quartz לא מזהה את התיבה;
//   - הסביבה multline של MathJax, שאין ב-KaTeX: gather* הכי קרובה אליה.
function obsidianOnly(body) {
  return body
    .replace(/^((?:>\s*)+\[![^\]]+\][+-]?)[ \t\u00a0]+$/gm, "$1")
    .replace(/^((?:>\s*)+\[![^\]]+\][+-]?)\u00a0+/gm, "$1 ")
    .replace(/\\(begin|end)\{multline\*?\}/g, "\\$1{gather*}")
}

// [[#כותרת|טקסט]] ו-[[#דוגמה 3|טקסט]] מצביעים לקובץ ההרצאה כולו, ו-[[8 - מבחני טי#דוגמה 2]]
// לקובץ של הרצאה אחרת. אחרי הפיצול, כל קישור מקבל את הכתובת של העמוד שבו הכותרת נמצאת.
function fixLinks(body, current, chapter) {
  return body.replace(/(!?)\[\[([^\]|#]*)(#[^\]|]+)?(\|[^\]]*)?\]\]/g, (all, embed, target, anchor, alias = "") => {
    if (embed) return all
    let lecture = current
    if (target.trim()) {
      lecture = lectures.find((l) => l.source.replace(/\.md$/, "") === target.trim())
      if (!lecture) {
        problems.push(`${chapter.slug}: קישור לקובץ שלא באתר, ${all}`)
        return alias ? alias.slice(1) : target
      }
      // קישור להרצאה כולה: לעמוד הראשון שלה.
      if (!anchor) return `[[${lecture.chapters[0].slug}${alias || `|${lecture.title}`}]]`
    }
    const text = anchor.slice(1)
    const ex = text.match(/^דוגמה\s+(\d+)/)
    if (ex) {
      const found = lecture.examples.get(ex[1])
      if (!found) {
        problems.push(`${chapter.slug}: אין דוגמה ${ex[1]} ב-${lecture.source}, ${all}`)
        return alias ? alias.slice(1) : text
      }
      const page = found.slug === chapter.slug ? "" : found.slug
      return `[[${page}#${found.id}${alias || `|${text}`}]]`
    }
    const found = lecture.headings.get(normal(text))
    if (!found) {
      // קישור שבור גם ב-Obsidian: נשאר רק הטקסט.
      problems.push(`${chapter.slug}: לא נמצאה הכותרת, ${all}`)
      return alias ? alias.slice(1) : text
    }
    // קישור לפרק עצמו (כותרת #) הוא קישור לעמוד.
    if (found.chapter) return `[[${found.slug}${alias || `|${text}`}]]`
    const page = found.slug === chapter.slug ? "" : found.slug
    return `[[${page}#${found.text}${alias || `|${text}`}]]`
  })
}

function collectImages(body) {
  return body.replace(/!\[\[([^\]|#]+)(\|[^\]]*)?\]\]/g, (all, file) => {
    const name = file.trim().split("/").pop()
    if (existsSync(join(vault, "img", name))) images.add(name)
    else problems.push(`תמונה חסרה: ${name}`)
    return all
  })
}

mkdirSync(join(content, "images"), { recursive: true })
for (const name of images) copyFileSync(join(vault, "img", name), join(content, "images", name))

// ההגדרות של Callout Studio (צבעים, אייקונים), שהתוסף שלו ל-Quartz קורא בבנייה.
const studio = join(vault, "callout-studio-quartz.md")
if (existsSync(studio)) copyFileSync(studio, join(content, "callout-studio-quartz.md"))
else problems.push("לא נמצא callout-studio-quartz.md בכספת: תיבות ההבלטה יוצגו כטקסט")

const pages = lectures.reduce((sum, l) => sum + l.chapters.length, 0)
const exercises = lectures.reduce((sum, l) => sum + l.chapters.reduce((s, c) => s + c.exercises.length, 0), 0)
console.log(`יובאו ${lectures.length} הרצאות: ${pages} עמודים, ${exercises} דוגמאות, ${images.size} תמונות.`)
if (problems.length) {
  console.log(`\n${problems.length} דברים לבדוק:`)
  for (const p of problems) console.log(`  - ${p}`)
}
