import { useState } from "react";
import { Card, CardHead, CardActions } from "../../components/ui/Card";
import { Field, FieldRow } from "../../components/ui/Field";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import { IconPlus, IconTrash, IconCheck } from "../../components/ui/Icons";
import "./OfficeManager.css";

const clean = (name) => name.trim().replace(/\s+/g, " ");

export default function OfficeManager({ offices, onAdd, onUpdate, onRemove }) {
  const [newName, setNewName] = useState("");
  const [addError, setAddError] = useState("");
  // المكتب الجاري تعديله: { id, name, error }
  const [edit, setEdit] = useState(null);

  const problem = (name, id) => {
    if (!name) return "أدخل اسم المكتب";
    if (offices.some((o) => o.id !== id && clean(o.name) === name)) return "هذا المكتب مسجل بالفعل";
    return "";
  };

  const handleAdd = () => {
    const name = clean(newName);
    const error = problem(name);
    setAddError(error);
    if (error) return;
    onAdd(name);
    setNewName("");
  };

  const handleUpdate = () => {
    const name = clean(edit.name);
    const error = problem(name, edit.id);
    if (error) {
      setEdit({ ...edit, error });
      return;
    }
    onUpdate(edit.id, name);
    setEdit(null);
  };

  return (
    <Card>
      <CardHead
        title="إدارة المكاتب"
        hint="هذه هي قائمة «المكتب» في الجداول والتقارير: أضف مكتبًا أو عدّل اسمه أو احذفه."
      />

      <div className="b-off__section">
        <h3 className="b-off__title">إضافة مكتب جديد</h3>
        <FieldRow>
          <Field label="اسم المكتب">
            {(id) => (
              <input
                id={id}
                type="text"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setAddError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAdd();
                }}
                placeholder="مثال: مكتب مبيعات / مكتب المطار / ..."
                className="b-input"
              />
            )}
          </Field>
        </FieldRow>

        <CardActions>
          <Button icon={IconPlus} onClick={handleAdd}>
            إضافة مكتب
          </Button>
        </CardActions>

        {addError && <Alert tone="error" title="خطأ">{addError}</Alert>}
      </div>

      {offices.length > 0 && (
        <div className="b-off__section">
          <h3 className="b-off__title">المكاتب المسجلة ({offices.length})</h3>
          <div className="b-off__list">
            {offices.map((office) => (
              <div key={office.id} className="b-off__item">
                {edit?.id === office.id ? (
                  <div className="b-off__edit">
                    <input
                      type="text"
                      aria-label={`تعديل اسم ${office.name}`}
                      value={edit.name}
                      onChange={(e) => setEdit({ ...edit, name: e.target.value, error: "" })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleUpdate();
                        if (e.key === "Escape") setEdit(null);
                      }}
                      className="b-off__input"
                      autoFocus
                    />
                    <Button
                      size="sm"
                      icon={IconCheck}
                      onClick={handleUpdate}
                    >
                      حفظ
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEdit(null)}
                    >
                      إلغاء
                    </Button>
                    {edit.error && (
                      <p className="b-off__error" role="alert">
                        {edit.error}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="b-off__display">
                    <span className="b-off__name">{office.name}</span>
                    <div className="b-off__actions">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEdit({ id: office.id, name: office.name, error: "" })}
                      >
                        تعديل
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={IconTrash}
                        onClick={() => onRemove(office)}
                      >
                        حذف
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
