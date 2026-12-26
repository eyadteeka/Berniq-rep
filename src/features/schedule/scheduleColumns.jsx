import { ArabicText } from "../../components/ui/Bidi";
import { ARABIC_PDF_FIXTURES, SCHEDULE_SHIFT_TIMES } from "./scheduleFixtures";

export { ARABIC_PDF_FIXTURES, SCHEDULE_EXCEL_HEADERS, SCHEDULE_SHIFT_TIMES } from "./scheduleFixtures";

/** أعمدة جدول الدوام — الأوقات تحمل «ص/م» فتُعرض RTL؛ عرضها LTR يخلط ترتيبها */
export const SCHEDULE_COLUMNS = [
  { id: "weekday", header: ARABIC_PDF_FIXTURES.weekday },
  { id: "date", header: ARABIC_PDF_FIXTURES.date, kind: "raw", cellBidi: "ltr" },
  {
    id: "morning",
    header: (
      <>
        {ARABIC_PDF_FIXTURES.morningPeriod}
        <br />
        <ArabicText className="b-table__time">{SCHEDULE_SHIFT_TIMES.morning}</ArabicText>
      </>
    ),
    strong: true,
  },
  {
    id: "evening",
    header: (
      <>
        {ARABIC_PDF_FIXTURES.eveningPeriod}
        <br />
        <ArabicText className="b-table__time">{SCHEDULE_SHIFT_TIMES.evening}</ArabicText>
      </>
    ),
    strong: true,
  },
  { id: "off", header: ARABIC_PDF_FIXTURES.off },
];
