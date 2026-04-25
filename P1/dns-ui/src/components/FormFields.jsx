// Componentes primitivos de formulario compartidos entre todos los paneles.

// ── Field ────────────────────────────────────────────────────────────────────
// Wrapper con label y hint opcional.
// Uso: <Field label="Dominio" hint="ej: mi-servicio.local">
//        <Input ... />
//      </Field>
export const Field = ({ label, children, hint }) => (
  <div className="field">
    <label className="field-label">{label}</label>
    {children}
    {hint && <p className="field-hint">{hint}</p>}
  </div>
);

// ── Input ─────────────────────────────────────────────────────────────────────
// Input de texto estándar. Acepta todas las props nativas de <input>.
export const Input = ({ style, ...props }) => (
  <input className="input" style={style} {...props} />
);

// ── Select ────────────────────────────────────────────────────────────────────
// Select estándar con el mismo estilo que Input.
export const Select = ({ children, style, ...props }) => (
  <select className="input" style={{ cursor: "pointer", ...style }} {...props}>
    {children}
  </select>
);

// ── Btn ───────────────────────────────────────────────────────────────────────
// Botón con variantes: primary | danger | ghost | success.
// Prop `small` reduce el tamaño (padding + font).
// Uso: <Btn variant="danger" onClick={handleDelete}>Eliminar</Btn>
//      <Btn variant="primary" small onClick={fn}><Icon name="plus" size={12} /> Agregar</Btn>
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
