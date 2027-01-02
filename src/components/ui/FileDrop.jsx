import { useId, useState } from "react";
import { IconUpload, IconFile, IconTrash } from "./Icons";
import "./FileDrop.css";

/** السحب والإفلات يتجاوز خاصية accept في المتصفح، فنطبّقها هنا أيضًا. */
function matchesAccept(file, accept) {
  return accept.split(",").some((rule) => {
    const want = rule.trim().toLowerCase();
    if (want.startsWith(".")) return file.name.toLowerCase().endsWith(want);
    return file.type === want || (want === "application/pdf" && /\.pdf$/i.test(file.name));
  });
}

export default function FileDrop({
  label,
  accept = "application/pdf",
  multiple = false,
  files = [],
  onChange,
  renderMeta,
  disabled,
}) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState([]);

  const emit = (list) => {
    const all = [...list];
    const next = all.filter((f) => matchesAccept(f, accept));
    setRejected(all.filter((f) => !next.includes(f)).map((f) => f.name));
    if (!next.length) return;
    if (!multiple) {
      onChange(next.slice(0, 1));
      return;
    }
    // الاختيار الثاني يضيف إلى الأول: ملفات الموظفين تصل عادة على دفعات.
    const id = (f) => `${f.name}|${f.size}|${f.lastModified}`;
    const have = new Set(files.map(id));
    onChange([...files, ...next.filter((f) => !have.has(id(f)))]);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    emit(e.dataTransfer.files);
  };

  const removeAt = (index) => {
    const next = files.filter((_, i) => i !== index);
    onChange(next);
  };

  return (
    <div className="b-drop">
      <label
        htmlFor={inputId}
        className={`b-drop__zone ${dragging ? "is-dragging" : ""} ${disabled ? "is-disabled" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <IconUpload size={24} />
        <span className="b-drop__text">
          <span className="b-drop__label">{label}</span>
          <span className="b-drop__cta">{multiple ? "اسحب الملفات هنا أو اضغط للاختيار" : "اسحب الملف هنا أو اضغط للاختيار"}</span>
        </span>
        <input
          id={inputId}
          className="visually-hidden"
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={(e) => {
            emit(e.target.files);
            // تفريغ القيمة يسمح باختيار الملف نفسه مرة أخرى بعد حذفه.
            e.target.value = "";
          }}
        />
      </label>

      {rejected.length > 0 && (
        <p className="b-drop__rejected" role="alert">
          نوع الملف غير مناسب هنا: {rejected.join("، ")}
        </p>
      )}

      {files.length > 0 && (
        <ul className="b-drop__list">
          {files.map((entry, i) => {
            const file = entry.file ?? entry;
            return (
              <li className="b-drop__item" key={`${file.name}-${i}`}>
                <IconFile size={18} />
                <span className="b-drop__name" title={file.name}>{file.name}</span>
                {renderMeta && <span className="b-drop__meta">{renderMeta(entry, i)}</span>}
                <button
                  type="button"
                  className="b-iconBtn b-drop__remove"
                  disabled={disabled}
                  onClick={() => removeAt(i)}
                  aria-label={`إزالة ${file.name}`}
                >
                  <IconTrash size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
