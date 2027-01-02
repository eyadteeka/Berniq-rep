import "./PageHeader.css";

export default function PageHeader({ title, description }) {
  return (
    <div className="b-pageHead">
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}
