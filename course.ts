// הגדרות הקורס: הקובץ היחיד שחובה לערוך בקורס חדש. כל השאר (עיצוב, רכיבים,
// פריסה) מגיע מריפו הבסיס, mta-notes/quartz-hebrew, שנמשך ל-.theme/ בכל בנייה.

import { createSite } from "./theme/site"

const repository = "mta-notes/statistics"

const site = await createSite({
  name: "סטטיסטיקה מכוונת למידה",
  repository,
  baseUrl: "mta-notes.github.io/statistics",
  // גרף עמודות, על ורוד.
  icon: "chart-column",
  color: "#be185d",

  hero: {
    eyebrow: "תמלול ההרצאות, סמסטר ב' 2026",
    title: "סטטיסטיקה,",
    titleAccent: "מכוונת למידה.",
    lead: "מחזרה על הסתברות, דרך שרשראות מרקוב וסטטיסטיקה תיאורית, ועד בדיקת השערות, מבחני טי ומבחנים א־פרמטריים. כל ההרצאות, עם כל הדוגמאות והפתרונות.",
    primary: { text: "להתחיל לקרוא" },
    secondary: { text: "הקוד ב-GitHub", href: `https://github.com/${repository}`, icon: "github" },
  },
})

export default site.config
export const layout = site.layout
