
const TYPE_COLORS = {
  single:       { bg: "#0d1f35", border: "#1e6fb0", text: "#60b3f0" },
  multi:        { bg: "#1a0d35", border: "#6b1eb0", text: "#b060f0" },
  weight:       { bg: "#1f1a00", border: "#b07a00", text: "#f0c030" },
  geo:          { bg: "#001f1a", border: "#007a6b", text: "#30f0d0" },
  "round-trip": { bg: "#1f0d0d", border: "#b04040", text: "#f07070" },
};

const FALLBACK = { bg: "#1a1a1a", border: "#444", text: "#aaa" };

const TypeBadge = ({ type }) => {
  const c = TYPE_COLORS[type] ?? FALLBACK;
  return (
    <span
      className="type-badge"
      style={{ background: c.bg, borderColor: c.border, color: c.text }}
    >
      {type}
    </span>
  );
};

export default TypeBadge;
