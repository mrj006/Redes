
const TYPE_COLORS = {
  single:       { bg: "#2a4a6a", border: "#2a4a6a", text: "#ffffff" },
  multi:        { bg: "#4a2a6a", border: "#4a2a6a", text: "#ffffff" },
  weight:       { bg: "#6a5a1a", border: "#6a5a1a", text: "#ffffff" },
  geo:          { bg: "#1a5a4a", border: "#1a5a4a", text: "#ffffff" },
  "round-trip": { bg: "#6a2a2a", border: "#6a2a2a", text: "#ffffff" },
};

const FALLBACK = { bg: "#2a2a2a", text: "#aaa" };

const TypeBadge = ({ type }) => {
  const c = TYPE_COLORS[type] ?? FALLBACK;
  return (
    <span
      className="type-badge"
      style={{ background: c.bg, color: c.text, border: "none" }}
    >
      {type}
    </span>
  );
};

export default TypeBadge;
