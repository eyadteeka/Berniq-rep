import Button from "../components/ui/Button";
import PassCard from "../components/ui/PassCard";
import { IconCheck } from "../components/ui/Icons";
import { BRANCHES } from "../data/branches";
import { TOOLS } from "../data/tools";
import { useStored } from "../lib/storage";
import { parseNameList } from "./schedule/useScheduleData";
import "./HomePage.css";

/** يُسأل مرة واحدة على كل جهاز فيه بيانات من قبل فصل المكتبين. */
function OldDataQuestion({ onAnswer }) {
  const [employees] = useStored("schedule_employees", parseNameList);
  return (
    <section className="b-oldData" aria-labelledby="old-data-title">
      <h2 id="old-data-title" className="b-oldData__title">البيانات المحفوظة على هذا الجهاز، لأي مكتب هي؟</h2>
      <p>صار لكل مكتب بياناته وحده. ستبقى التقارير والأسماء الحالية كلها عند المكتب الذي تحدده، ويبدأ الآخر فارغًا.</p>
      {employees.length > 0 && <p>أسماء الدوام المحفوظة: {employees.map((e) => e.name).join("، ")}</p>}
      <div className="b-oldData__actions">
        {BRANCHES.map(({ id, name }) => (
          <Button key={id} variant="secondary" onClick={() => onAnswer(id)}>
            {name}
          </Button>
        ))}
      </div>
    </section>
  );
}

export default function HomePage({ branches, onOpen }) {
  const { branch, choose, owner, needsOwner, canChangeOwner, setOwner, ready } = branches;
  const other = BRANCHES.find((b) => b.id !== owner);

  return (
    <>
      <header className="b-homeHead">
        <span className="b-homeHead__eyebrow">مركز مبيعات مصراتة · مطار مصراتة</span>
        <h1 className="b-homeHead__title">في أي مكتب تعمل الآن؟</h1>
      </header>

      <div className="b-split" role="group" aria-label="اختيار المكتب">
        {BRANCHES.map(({ id, name, photo }) => {
          const chosen = branch?.id === id;
          const state = chosen ? "is-chosen" : branch ? "is-faded" : "";
          return (
            <section key={id} className={`b-office b-office--${id} ${state}`}>
              <img className="b-office__photo" src={photo} alt="" />
              <button className="b-office__btn" aria-pressed={chosen} onClick={() => choose(id)}>
                {chosen && <IconCheck size={20} />}
                {name}
              </button>
            </section>
          );
        })}
      </div>

      <p className="b-homeNote" role="status">
        {branch ? (
          <>
            تعمل الآن في <strong>{branch.name}</strong>. تقاريره وأسماء موظفيه محفوظة وحدها.
          </>
        ) : (
          "اختر المكتب لتظهر أدواته. لكل مكتب تقاريره وأسماء موظفيه وحده."
        )}
      </p>

      {needsOwner && <OldDataQuestion onAnswer={setOwner} />}
      {canChangeOwner && (
        <p className="b-homeNote">
          البيانات السابقة عند {BRANCHES.find((b) => b.id === owner).name}.{" "}
          <Button variant="ghost" size="sm" onClick={() => setOwner(other.id)}>
            انقلها إلى {other.name}
          </Button>
        </p>
      )}

      {ready && (
        <div className="b-passes">
          {TOOLS.map((tool) => (
            <PassCard key={tool.id} tool={tool} onOpen={onOpen} />
          ))}
        </div>
      )}
    </>
  );
}
