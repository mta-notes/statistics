// הגדרות הקורס: הקובץ היחיד שחובה לערוך בקורס חדש. כל השאר (עיצוב, רכיבים,
// פריסה) מגיע מריפו הבסיס, mta-notes/course-kit, שנמשך ל-.theme/ בכל בנייה.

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
    lead: "מחזרה על הסתברות, דרך שרשראות מרקוב וסטטיסטיקה תיאורית, ועד בדיקת השערות, מבחני טי ומבחנים א־פרמטריים. כל ההרצאות, עם כל הדוגמאות והפתרונות.",
  },
})

export default site.config
export const layout = site.layout
