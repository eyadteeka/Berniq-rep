import logo from "../../assets/sheet-logo.png";
import Feathers from "../ui/Feathers";
import { IconHome, IconOffline, IconSwap } from "../ui/Icons";
import { TOOLS } from "../../data/tools";
import "./AppNav.css";

/** التنقّل: عمود يمين الشاشة على الحاسوب، وشريط أسفلها على الهاتف. */
export default function AppNav({ view, branch, onNavigate, offline }) {
  const current = (id) => (view === id ? "page" : undefined);

  return (
    <header className="b-nav no-print">
      <div className="b-nav__head">
        <button className="b-nav__brand" onClick={() => onNavigate("home")} aria-label="الصفحة الرئيسية">
          <img src={logo} alt="برنيق للطيران" width="584" height="311" draggable="false" />
        </button>

        {branch && (
          <button className="b-nav__office" onClick={() => onNavigate("home")} title="تبديل المكتب">
            <span className="b-nav__officeLabel">المكتب الحالي</span>
            <strong>{branch.name}</strong>
            <IconSwap size={18} />
          </button>
        )}
        {offline && (
          <span className="b-nav__offline" title="بعض المكتبات لم تُحمّل — التصدير قد لا يعمل">
            <IconOffline size={16} />
            <span>غير متصل</span>
          </span>
        )}
      </div>

      <nav className="b-nav__list" aria-label="أدوات التقارير">
        <button className="b-nav__home" onClick={() => onNavigate("home")} aria-current={current("home")}>
          <IconHome />
          <span>الرئيسية</span>
        </button>
        {TOOLS.map(({ id, name, short, icon: Icon }) => (
          <button
            key={id}
            className="b-nav__tool"
            onClick={() => onNavigate(id)}
            disabled={!branch}
            title={branch ? undefined : "اختر المكتب أولًا"}
            aria-current={current(id)}
          >
            <Icon />
            <span className="is-full">{name}</span>
            <span className="is-short">{short}</span>
          </button>
        ))}
      </nav>

      <Feathers className="b-nav__feathers" />
    </header>
  );
}
