// Componentes primitivos de formulario compartidos entre todos los paneles.
export const Field = ({ label, children, hint }) => (
  <div className="field">
    <label className="field-label">{label}</label>
    {children}
    {hint && <p className="field-hint">{hint}</p>}
  </div>
);

export const Input = ({ style, ...props }) => (
  <input className="input" style={style} {...props} />
);

export const Select = ({ children, style, ...props }) => (
  <select className="input" style={{ cursor: "pointer", ...style }} {...props}>
    {children}
  </select>
);

export const Btn = ({ children, onClick, variant = "primary", disabled, small, style }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`btn btn-${variant}${small ? " small" : ""}`}
    style={style}
  >
    {children}
  </button>
);
