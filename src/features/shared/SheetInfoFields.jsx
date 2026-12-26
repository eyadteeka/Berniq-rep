import { Field, Select, TextInput } from "../../components/ui/Field";

/** حقول المكتب والمشرف — توضع داخل FieldRow. */
export default function SheetInfoFields({ info }) {
  return (
    <>
      <Field label="المكتب">
        {(id) => (
          <Select
            id={id}
            value={info.office}
            onChange={(e) => info.update({ office: e.target.value })}
            options={info.options}
          />
        )}
      </Field>
      {info.office === "custom" && (
        <Field label="اسم المكتب">
          {(id) => (
            <TextInput
              id={id}
              value={info.customOffice}
              onChange={(e) => info.update({ customOffice: e.target.value })}
              placeholder="كما يظهر في رأس الورقة"
            />
          )}
        </Field>
      )}
      <Field label="اسم المشرف">
        {(id) => (
          <TextInput
            id={id}
            value={info.supervisor}
            onChange={(e) => info.update({ supervisor: e.target.value })}
            placeholder="يظهر أسفل الورقة ويُحفظ للمرة القادمة"
          />
        )}
      </Field>
    </>
  );
}
