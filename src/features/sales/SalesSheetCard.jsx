import { useRef } from "react";
import { Card, CardHead } from "../../components/ui/Card";
import { FieldRow } from "../../components/ui/Field";
import OfficialSheet from "../../components/ui/OfficialSheet";
import { useSheetInfo } from "../shared/useSheetInfo";
import SheetInfoFields from "../shared/SheetInfoFields";
import SheetDownloads from "../shared/SheetDownloads";
import SalesCharts from "./SalesCharts";
import { SALES_COLUMNS, exportSalesExcel, salesSheet } from "./salesSheet";
import "./sales.css";

/** ورقة المبيعات الرسمية مع بياناتها وأزرار تنزيلها. */
export default function SalesSheetCard({ report, agents, step }) {
  const info = useSheetInfo();
  const sheetRef = useRef(null);
  const chartsRef = useRef(null);
  const sheet = salesSheet(report, agents);

  return (
    <Card>
      <CardHead
        step={step}
        title="تقرير المبيعات للتسليم"
        hint="هذا هو التقرير كما سيُسلَّم: صفحة الجدول، ثم صفحة الرسم البياني."
      />
      <div className="b-sales__info">
        <FieldRow>
          <SheetInfoFields info={info} />
        </FieldRow>
      </div>
      <OfficialSheet
        ref={sheetRef}
        title={sheet.title}
        office={info.officeName}
        supervisor={info.supervisor.trim()}
        columns={SALES_COLUMNS}
        rows={sheet.rows}
        footer={sheet.footer}
      />
      <div className="b-sales__charts">
        <SalesCharts
          ref={chartsRef}
          sheet={sheet}
          totals={report.totals}
          office={info.officeName}
          supervisor={info.supervisor.trim()}
        />
      </div>
      <SheetDownloads
        sheetRef={[sheetRef, chartsRef]}
        filename={sheet.filename}
        info={info}
        toExcel={() =>
          exportSalesExcel({
            report,
            agents,
            sheet,
            office: info.officeName,
            supervisor: info.supervisor.trim(),
          })
        }
      />
    </Card>
  );
}
