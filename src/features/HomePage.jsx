import PassCard from "../components/ui/PassCard";
import { IconCheck } from "../components/ui/Icons";
import { BRANCHES, useBranch } from "../data/branches";
import { TOOLS } from "../data/tools";
import "./HomePage.css";

export default function HomePage({ onOpen }) {
  const { branch, choose } = useBranch();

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
        {branch && (
          <>
            تعمل الآن في <strong>{branch.name}</strong>.{" "}
          </>
        )}
        التقارير المحفوظة مشتركة بين المكتبين، واسم المكتب على الورقة يُختار من صفحة التقرير.
      </p>

      <div className="b-passes">
        {TOOLS.map((tool) => (
          <PassCard key={tool.id} tool={tool} onOpen={onOpen} />
        ))}
      </div>
    </>
  );
}
