import { useEffect, useState } from "react";
import AppNav from "./components/layout/AppNav";
import HomePage from "./features/HomePage";
import { useBranch } from "./data/branches";
import ClosePage from "./features/close/ClosePage";
import SchedulePage from "./features/schedule/SchedulePage";
import WeeklyPage from "./features/weekly/WeeklyPage";
import AnnualPage from "./features/annual/AnnualPage";
import BackupCard from "./features/backup/BackupCard";
import { StoreScope } from "./lib/storage";
import { vendorsReady } from "./lib/vendors";
import "./App.css";

const VIEWS = {
  close: ClosePage,
  schedule: SchedulePage,
  weekly: WeeklyPage,
  annual: AnnualPage,
};

// «المبيعات اليومية» دُمجت في «إقفال الشهر»، فتبقى روابطها المحفوظة تعمل.
const MOVED = { sales: "close" };

const viewFromHash = () => {
  const hash = window.location.hash.slice(1);
  const id = MOVED[hash] ?? hash;
  return Object.hasOwn(VIEWS, id) ? id : "home";
};

const navigate = (id) => {
  window.location.hash = id;
};

export default function App() {
  const [requested, setView] = useState(viewFromHash);
  const branches = useBranch();
  // لا تُفتح أداة قبل معرفة المكتب، حتى لا تُحفظ بياناته عند الآخر.
  const branch = branches.ready ? branches.branch : null;
  const view = branch ? requested : "home";
  // صفحات كل مكتب التي فُتحت تبقى مركّبة (مخفية) حتى لا تضيع الملفات عند التنقّل أو تبديل المكتب.
  const [opened, setOpened] = useState([]);
  const scope = branch && branches.scopeOf(branch.id);
  const current = `${branch?.id}/${scope}${view}`;
  if (view !== "home" && !opened.some((p) => p.key === current)) {
    setOpened([...opened, { key: current, id: view, scope }]);
  }
  // استرجاع نسخة احتياطية يعيد بناء صفحات مكتبها لتقرأ البيانات الجديدة.
  const [restores, setRestores] = useState({});
  const [offline, setOffline] = useState(false);

  // العنوان هو مصدر الصفحة الحالية، فيعمل زر الرجوع وتحديث الصفحة.
  useEffect(() => {
    const onHash = () => {
      setView(viewFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // المكتبات تُحمّل عبر <script> — نتحقّق مرة بعد الإقلاع.
  useEffect(() => {
    const id = setTimeout(() => setOffline(!vendorsReady()), 1200);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className="b-app">
      <AppNav view={view} branch={branch} onNavigate={navigate} offline={offline} />

      <div className="b-body">
        {view === "home" && (
          <main className="b-main">
            <HomePage branches={branches} onOpen={navigate} />
          </main>
        )}
        {opened.map(({ key, id, scope: pageScope }) => {
          const Page = VIEWS[id];
          return (
            <main className="b-main" key={`${key}-${restores[pageScope] ?? 0}`} hidden={key !== current}>
              <StoreScope value={pageScope}>
                <Page />
              </StoreScope>
            </main>
          );
        })}

        {view !== "home" && (
          <StoreScope value={scope}>
            <BackupCard
              key={branch.id}
              branch={branch}
              onRestored={() => setRestores((all) => ({ ...all, [scope]: (all[scope] ?? 0) + 1 }))}
            />
          </StoreScope>
        )}

        <footer className="b-foot no-print">
          كل المعالجة تتم داخل المتصفح — لا يُرفع أي ملف إلى أي خادم.
        </footer>
      </div>
    </div>
  );
}
