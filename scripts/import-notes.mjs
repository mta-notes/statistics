// מייבא את תמלולי ההרצאות מהכספת של Obsidian לתיקייה content/ של האתר.
//
//   node scripts/import-notes.mjs [תיקיית הכספת]
//
// ברירת המחדל לכספת היא NOTES_DIR, ואם הוא לא מוגדר, המיקום ב-OneDrive.
// הסקריפט מוחק ובונה מחדש את כל התיקיות שב-content/ (העמודים ו-images), ולא נוגע
// ב-content/index.md. לכן את content/ לא עורכים ביד: עורכים בכספת ומייבאים מחדש.
//
// מה בכספת: כל הרצאה היא נושא, תיקייה "א - שם ההרצאה" (האות היא מקום ההרצאה בקורס,
// א = 1), וכל פרק בהרצאה הוא חלק, קובץ "GG - שם הפרק.md" בתיקייה של ההרצאה. G הוא
// המספר של החלק בכל הקורס: הוא ממשיך מהחלק האחרון של ההרצאה הקודמת ולא מתחיל מחדש בכל
// הרצאה, כי האתר מסדר את העמודים לפי שם העמוד ללא התיקייה. כל חלק נפתח במאפיינים
//
//   ---
//   publish: true
//   url: central-limit-theorem/05-the-theorem
//   ---
//   # חלק 5: משפט הגבול המרכזי
//
// וחלק עם publish: true הופך לעמוד בכתובת url: שם ההרצאה באנגלית (בלי מספר), ואחריו המספר
// של החלק בכל הקורס ושם העמוד. הסקריפט בודק שהמספר הזה הוא המספר של החלק, ושסדר הכתובות הוא
// הסדר בקורס, ומזהיר כשהמספר שהאתר יציג לעמוד לא יוצא המספר של החלק (כשחלק שלפניו עוד לא
// פורסם). את שאר התיקיות והקבצים בכספת (שיעורי בית, דף נוסחאות וכו') הוא לא קורא.
//
// מה הוא עושה לכל חלק שמתפרסם:
//   - כותרת החלק ("# חלק G: שם") הופכת ל-title, ושם ההרצאה (בלי האות) ל-group;
//   - נותן לכל "#### דוגמה N" את ה-id הקבוע ex-N (ex-N-2 להופעה השנייה), ורושם את הדוגמאות
//     ב-exercises בראש העמוד. הרכיב Exercises של הבסיס מציג אותן בעמודה הצדדית;
//   - מתקן את הקישורים ([[#כותרת]], [[#דוגמה 3]], [[ז - שם ההרצאה/17 - שם החלק#כותרת]]) כך
//     שיצביעו לעמוד הנכון. קישור לחלק שעוד לא באתר נשאר טקסט, ויהפוך לקישור כשהחלק יתפרסם;
//   - מעתיק את התמונות שהעמודים מציגים (מ-img/ בכספת) ל-content/images, ואת ההגדרות של
//     Callout Studio.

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
const content = join(here, "content")

const problems = [] // מונעים פרסום: הסקריפט יוצא עם קוד 1
const warnings = [] // רק לידיעה
const pending = new Set() // חלקים שיש אליהם קישורים, אבל הם עוד לא באתר
const images = new Set()

// כותרות זמניות שלא צריכות להגיע לאתר.
const PLACEHOLDER_HEADINGS = new Set(["חסר כותרת"])

// ---------------------------------------------------------------- הקורס בכספת

const isFence = (line) => line.match(/^((?:>\s?)*)\s*(`{3,}|~{3,})/)
const URL_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*\/[a-z0-9]+(-[a-z0-9]+)*$/
// ההרצאות בכספת הן תיקיות "א - שם", "ב - שם" וכן הלאה: האות היא מקום ההרצאה בקורס (א = 1).
const LETTERS = "אבגדהוזחטיכלמנסעפצקרשת"

if (!existsSync(vault)) {
  console.error(`אין כספת ב-${vault}. הגדירו NOTES_DIR או העבירו את התיקייה כארגומנט.`)
  process.exit(1)
}

// כל ההרצאות וכל החלקים שבכספת, לפי הסדר בקורס, גם אלה שלא מתפרסמים: קישור לחלק שלא
// מתפרסם צריך לדעת שהחלק קיים.
const book = readdirSync(vault, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name.match(/^([א-ת]) - (.+)$/))
  .filter(Boolean)
  .map((m) => ({ folder: m[0], letter: m[1], n: LETTERS.indexOf(m[1]) + 1, title: m[2].trim() }))
  .sort((a, b) => a.n - b.n)
  .map((topic) => ({
    ...topic,
    chapters: readdirSync(join(vault, topic.folder))
      .map((name) => name.match(/^(\d+) - (.+)\.md$/))
      .filter(Boolean)
      .sort((a, b) => Number(a[1]) - Number(b[1]))
      .map((m) => readPart(topic, m)),
  }))

for (const [i, topic] of book.entries()) {
  if (topic.n < 1) problems.push(`${topic.folder}: האות ${topic.letter} לא ברשימת האותיות של ההרצאות`)
  if (i && book[i - 1].n === topic.n) problems.push(`שתי הרצאות עם האות ${topic.letter}: ${book[i - 1].folder} ו-${topic.folder}`)
}

function readPart(topic, m) {
  const file = m[0]
  const where = `${topic.folder}/${file}`
  let lines = readFileSync(join(vault, topic.folder, file), "utf8").replace(/\r\n/g, "\n").split("\n")

  // המאפיינים: "key: value" בכל שורה, בין שתי שורות "---".
  const props = {}
  if (lines[0].trim() === "---") {
    const end = lines.findIndex((line, i) => i > 0 && line.trim() === "---")
    if (end === -1) {
      problems.push(`${where}: בלוק המאפיינים (---) לא נסגר`)
    } else {
      for (const line of lines.slice(1, end)) {
        const p = line.match(/^([\w-]+):\s*(.*?)\s*$/)
        if (p) props[p[1]] = p[2].replace(/^(["'])(.*)\1$/, "$2")
      }
      lines = lines.slice(end + 1)
    }
  }
  if (props.publish !== undefined && props.publish !== "true" && props.publish !== "false") {
    problems.push(`${where}: publish צריך להיות true או false, ולא "${props.publish}"`)
  }
  const publish = props.publish === "true"
  if (publish && !URL_PATTERN.test(props.url ?? "")) {
    problems.push(`${where}: publish: true, אבל url ${props.url ? `"${props.url}" לא תקין` : "חסר"} (צריך <הרצאה>/<עמוד>, באנגלית ובאותיות קטנות)`)
  }

  const first = lines.findIndex((line) => line.trim() !== "")
  const heading = lines[first]?.match(/^# חלק (\d+):\s*(.+?)\s*$/)
  let title = m[2]
  if (heading) {
    title = heading[2]
    lines = lines.slice(first + 1)
    if (Number(heading[1]) !== Number(m[1])) problems.push(`${where}: הכותרת היא "חלק ${heading[1]}", והקובץ ממוספר ${Number(m[1])}`)
  } else {
    problems.push(`${where}: השורה הראשונה אחרי המאפיינים היא לא "# חלק ${Number(m[1])}: ..."`)
  }
  return {
    part: Number(m[1]),
    file: file.replace(/\.md$/, ""),
    heading: heading?.[0].slice(2),
    title,
    description: props.description,
    published: publish && URL_PATTERN.test(props.url ?? ""),
    slug: props.url,
    lines,
  }
}

// מה שמתפרסם: החלקים עם publish: true, בהרצאות שיש בהן לפחות חלק אחד כזה. אלה אותם
// אובייקטים כמו ב-book, כך ש-fixLinks יכול להשוות ביניהם.
const topics = book
  .map((topic) => ({ ...topic, chapters: topic.chapters.filter((chapter) => chapter.published) }))
  .filter((topic) => topic.chapters.length)

// בלי חלקים לפרסום לא נוגעים ב-content/: כספת לא נכונה או ריקה לא אמורה לרוקן את האתר.
if (topics.length === 0) {
  console.error(`לא נמצא אף חלק עם publish: true ב-${vault}. הכספת לא נקראה כמו שצריך? content/ לא שונה.`)
  console.error(`(הצורה: תיקיות "א - שם ההרצאה", ובהן קבצים "01 - שם החלק.md" עם publish: true במאפיינים.)`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}

// האתר מסדר את העמודים לפי שם העמוד, החלק שאחרי ה-/ ב-url (כמו localeCompare עם numeric,
// ב-theme/components/chapters.ts), וממספר אותם 01, 02, 03... לפי הסדר.
{
  const pages = topics.flatMap((topic) => topic.chapters)
  const name = (slug) => slug.split("/").pop()
  const order = (a, b) => name(a).localeCompare(name(b), "en", { numeric: true, sensitivity: "base" })
  for (const page of pages) {
    if (!name(page.slug).startsWith(`${String(page.part).padStart(2, "0")}-`)) {
      problems.push(`חלק ${page.part} (${page.slug}): שם העמוד ב-url צריך להתחיל במספר החלק, ${String(page.part).padStart(2, "0")}-`)
    }
  }
  for (let i = 1; i < pages.length; i++) {
    const [before, after] = [pages[i - 1], pages[i]]
    if (order(before.slug, after.slug) === 0) problems.push(`שני חלקים עם אותו url, ${after.slug}: חלק ${before.part} וחלק ${after.part}`)
    else if (order(before.slug, after.slug) > 0) {
      problems.push(`האתר יציג את חלק ${after.part} (${after.slug}) לפני חלק ${before.part} (${before.slug}): המספר ב-url צריך לבוא אחרי זה של החלק שלפניו`)
    }
  }
  pages.forEach((page, i) => {
    if (i + 1 !== page.part) warnings.push(`חלק ${page.part} (${page.slug}) יוצג באתר כעמוד ${String(i + 1).padStart(2, "0")}, כי לא כל החלקים שלפניו פורסמו`)
  })
}

// ---------------------------------------------------------------- עוגנים: כותרות ודוגמאות

// Obsidian משמיט מקישור לכותרת סימנים כמו ":" ו-"?", אז משווים בלעדיהם.
const normal = (s) => s.replace(/[:?!,"'׳״]/g, "").replace(/\s+/g, " ").trim()

for (const topic of topics) {
  for (const chapter of topic.chapters) {
    chapter.headings = new Map() // טקסט כותרת → הכותרת כמו שהיא
    chapter.examples = new Map() // "3" → id של ההופעה הראשונה בחלק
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
        if (!chapter.examples.has(n)) chapter.examples.set(n, id)
        // הכותרת נשארת בטקסט, עם id קבוע שהכפתור בעמודה הצדדית והקישורים מצביעים אליו.
        return `<h4 class="hd-exercise" id="${id}">${h[2].replace(/\s+/g, " ")}</h4>`
      }
      if (PLACEHOLDER_HEADINGS.has(h[2].replace(/^[\d.a-z]+\s+/, ""))) return ""
      chapter.headings.set(normal(h[2]), h[2])
      return line
    })
  }
}

// ---------------------------------------------------------------- כתיבת העמודים

// כל תיקייה ב-content/ נוצרת כאן (עמודים ו-images), כך שחלק שהפסיק להתפרסם נמחק מהאתר.
for (const entry of readdirSync(content, { withFileTypes: true })) {
  if (entry.isDirectory()) rmSync(join(content, entry.name), { recursive: true, force: true })
}

const yamlString = (s) => JSON.stringify(s)

for (const topic of topics) {
  for (const chapter of topic.chapters) {
    mkdirSync(dirname(join(content, `${chapter.slug}.md`)), { recursive: true })
    let body = chapter.lines.join("\n")
    body = compactHtml(body)
    body = obsidianOnly(body)
    body = outsideCode(body, (text) => fixLinks(text, topic, chapter))
    body = collectImages(body)
    body = body.replace(/\n{3,}/g, "\n\n").trim()

    const front = ["---", `title: ${yamlString(chapter.title)}`, `group: ${yamlString(topic.title)}`, `topic: ${topic.n}`]
    if (chapter.description) front.push(`description: ${yamlString(chapter.description)}`)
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
    .replace(/^((?:>\s*)+\[![^\]]+\][+-]?)[ \t ]+$/gm, "$1")
    .replace(/^((?:>\s*)+\[![^\]]+\][+-]?) +/gm, "$1 ")
    .replace(/\\(begin|end)\{multline\*?\}/g, "\\$1{gather*}")
}

// מפעיל fn רק על הטקסט שמחוץ לבלוקי קוד ולקוד בתוך שורה, כדי ש-[[...]] בקוד (למשל
// מטריצה ב-numpy) יישאר כמו שהוא.
function outsideCode(body, fn) {
  const out = []
  let fence = null
  for (const line of body.split("\n")) {
    const marker = isFence(line)
    if (marker) {
      if (!fence) fence = marker[2]
      else if (line.replace(/^(?:>\s?)*\s*/, "").startsWith(fence)) fence = null
      out.push(line)
      continue
    }
    if (fence) out.push(line)
    else out.push(line.split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part : fn(part))).join(""))
  }
  return out.join("\n")
}

// [[#כותרת|טקסט]] ו-[[#דוגמה 3|טקסט]] מצביעים לחלק עצמו, ו-[[ז - שם ההרצאה/17 - שם החלק#דוגמה 2]]
// לחלק אחר. כל קישור מקבל את הכתובת של העמוד באתר, ואת הכותרת כמו שהיא כתובה בו.
function fixLinks(text, topic, chapter) {
  return text.replace(/(!?)\[\[([^\]|#]*)(#[^\]|]+)?((?:\\?\|)[^\]]*)?\]\]/g, (all, embed, target, anchor, alias) => {
    if (embed) return all
    // בתוך טבלה כותבים [[...\|...]]: ה-\ נשאר צמוד לטקסט שלפני ה-|.
    const bar = alias?.startsWith("\\|") ? "\\|" : "|"
    const shown = alias ? alias.slice(bar.length) : undefined
    target = target.trim().replace(/\\$/, "")
    anchor = anchor?.slice(1).replace(/\\$/, "").trim()

    let page = chapter
    if (target) {
      const [folder, file] = target.includes("/") ? target.split("/") : [topic.folder, target]
      page = book.find((t) => t.folder === folder.trim())?.chapters.find((c) => c.file === file.trim())
      if (!page) {
        problems.push(`${chapter.slug}: קישור לחלק שלא קיים בכספת, ${all}`)
        return shown ?? anchor ?? file
      }
      if (!page.published) {
        pending.add(`${folder.trim()}/${page.file}`)
        return shown ?? anchor ?? file
      }
    }
    if (!anchor || (page.heading && normal(anchor) === normal(page.heading))) {
      if (page === chapter && !target) problems.push(`${chapter.slug}: קישור ריק, ${all}`)
      return `[[${page.slug}${bar}${shown ?? page.title}]]`
    }
    const where = page === chapter ? "" : page.slug
    const ex = anchor.match(/^דוגמה\s+(\d+)/)
    if (ex) {
      const id = page.examples.get(ex[1])
      if (!id) {
        problems.push(`${chapter.slug}: אין דוגמה ${ex[1]} ב-${page.slug}, ${all}`)
        return shown ?? anchor
      }
      return `[[${where}#${id}${bar}${shown ?? anchor}]]`
    }
    const heading = page.headings.get(normal(anchor))
    if (!heading) {
      // קישור שבור גם ב-Obsidian: נשאר רק הטקסט.
      problems.push(`${chapter.slug}: לא נמצאה הכותרת, ${all}`)
      return shown ?? anchor
    }
    return `[[${where}#${heading}${bar}${shown ?? anchor}]]`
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

const pages = topics.reduce((sum, t) => sum + t.chapters.length, 0)
const exercises = topics.reduce((sum, t) => sum + t.chapters.reduce((s, c) => s + c.exercises.length, 0), 0)
console.log(`יובאו ${topics.length} הרצאות: ${pages} עמודים, ${exercises} דוגמאות, ${images.size} תמונות.`)
if (pending.size) {
  console.log(`\nקישורים לחלקים שעוד לא באתר נשארו טקסט (יהפכו לקישורים כשהחלקים יתפרסמו):`)
  for (const name of [...pending].sort((a, b) => a.localeCompare(b, "he", { numeric: true }))) console.log(`  - ${name}`)
}
if (warnings.length) {
  console.log(`\nלידיעה:`)
  for (const w of warnings) console.log(`  - ${w}`)
}
if (problems.length) {
  console.log(`\n${problems.length} דברים לבדוק:`)
  for (const p of problems) console.log(`  - ${p}`)
  process.exitCode = 1
}
