// מייבא את content/ מכספת Obsidian של הקורס. הסקריפט עצמו משותף לכל הקורסים ונמצא בבסיס
// (quartz-hebrew, scripts/import-notes.mjs, וההסבר המלא בראשו); מה שמיוחד לקורס כתוב
// ב-import.config.mjs.
//
//   node scripts/import-notes.mjs [תיקיית הכספת]
//
// כמו build.sh: עם THEME_DIR=../quartz-hebrew משתמשים בעותק המקומי של הבסיס כמו שהוא,
// ובלעדיו הבסיס נמשך ל-.theme/ בענף או בתג שב-theme-version.txt.

import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const course = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const git = (...args) => spawnSync("git", args, { stdio: "inherit" }).status === 0

function fetchTheme() {
  const theme = join(course, ".theme")
  const repo = process.env.THEME_REPO || "https://github.com/mta-notes/quartz-hebrew.git"
  const version = join(course, "theme-version.txt")
  const ref = (existsSync(version) && readFileSync(version, "utf8").trim()) || "main"
  if (!existsSync(join(theme, ".git"))) {
    if (!git("clone", "--quiet", "--depth", "1", "--branch", ref, repo, theme)) process.exit(1)
  } else if (!(git("-C", theme, "fetch", "--quiet", "--depth", "1", "origin", ref) && git("-C", theme, "reset", "--quiet", "--hard", "FETCH_HEAD"))) {
    console.warn("לא הצלחתי לעדכן את הבסיס, ממשיך עם העותק שב-.theme/.")
  }
  return theme
}

const theme = process.env.THEME_DIR ? resolve(process.env.THEME_DIR) : fetchTheme()
const importer = join(theme, "scripts/import-notes.mjs")
if (!existsSync(importer)) {
  console.error(`אין ${importer}: הבסיס ב-${theme} ישן מדי.`)
  process.exit(1)
}
const run = spawnSync(process.execPath, [importer, course, ...process.argv.slice(2)], { stdio: "inherit" })
process.exit(run.status ?? 1)
