import { IconNext } from "./Icons";
import "./ToolRow.css";

/** سطر أداة في الشاشة الرئيسية. */
export default function ToolRow({ tool, onOpen }) {
  const { id, icon: Icon, name, tagline, input } = tool;
  return (
    <button className="b-tool" onClick={() => onOpen(id)}>
      <Icon size={24} />
      <span className="b-tool__text">
        <strong>{name}</strong>
        <span>{tagline}</span>
      </span>
      <span className="b-tool__input">{input}</span>
      <IconNext size={20} />
    </button>
  );
}
