import { useEffect, useState } from "react";
import TopRail from "./components/layout/TopRail";
import HomePage from "./features/HomePage";
import ClosePage from "./features/close/ClosePage";
import SchedulePage from "./features/schedule/SchedulePage";
import WeeklyPage from "./features/weekly/WeeklyPage";
import AnnualPage from "./features/annual/AnnualPage";
import BackupCard from "./features/backup/BackupCard";
import { vendorsReady } from "./lib/vendors";
import "./App.css";

const VIEWS = {
  home: HomePage,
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
  const [view, setView] = useState(viewFromHash);
  // الصفحات التي فُتحت تبقى مركّبة (مخفية) حتى لا تضيع الملفات عند التنقّل.
  const [opened, setOpened] = useState(() => new Set([viewFromHash()]));
  // استرجاع نسخة احتياطية يعيد بناء الصفحات لتقرأ البيانات الجديدة.
  const [restores, setRestores] = useState(0);
  const [offline, setOffline] = useState(false);

  // العنوان هو مصدر الصفحة الحالية، فيعمل زر الرجوع وتحديث الصفحة.
  useEffect(() => {
    const onHash = () => {
      const next = viewFromHash();
      setView(next);
      setOpened((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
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
      <TopRail view={view} onNavigate={navigate} offline={offline} />

      {Object.entries(VIEWS).map(
        ([id, Page]) =>
          opened.has(id) && (
            <main className="b-main" key={`${id}-${restores}`} hidden={id !== view}>
              <Page onOpen={navigate} />
            </main>
          ),
      )}

      {view !== "home" && <BackupCard onRestored={() => setRestores((n) => n + 1)} />}

      <footer className="b-foot no-print">
        كل المعالجة تتم داخل المتصفح — لا يُرفع أي ملف إلى أي خادم.
      </footer>
    </div>
  );
}
