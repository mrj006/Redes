import { useState, useEffect, useCallback } from "react";

// CONFIG
const API_BASE = import.meta?.env?.VITE_API_URL ?? "";

// API HELPERS
const api = {
  get: (path) => fetch(`${API_BASE}${path}`).then((r) => r.json()),
  post: (path, body) =>
    fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.json()),
  put: (path, body) =>
    fetch(`${API_BASE}${path}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.json()),
  del: (path) => fetch(`${API_BASE}${path}`, { method: "DELETE" }).then((r) => r.json()),
};

// ICONS
const Icon = ({ name, size = 16 }) => {
  const icons = {
    dns: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>
      </svg>
    ),
    globe: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
      </svg>
    ),
    heart: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
      </svg>
    ),
    plus: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
      </svg>
    ),
    trash: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
      </svg>
    ),
    edit: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
      </svg>
    ),
    x: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
      </svg>
    ),
    check: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20 6 9 17 4 12"/>
      </svg>
    ),
    refresh: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
      </svg>
    ),
    server: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/>
      </svg>
    ),
    map: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/>
      </svg>
    ),
    chevronDown: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="6 9 12 15 18 9"/>
      </svg>
    ),
    alert: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <triangle points="10.29 3.86 1.82 18 2 18 22 18 21.73 18 13.71 3.86"/><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
      </svg>
    ),
  };
  return icons[name] ?? null;
};

// TOAST
const Toast = ({ toasts, remove }) => (
  <div style={{ position: "fixed", top: 20, right: 20, zIndex: 9999, display: "flex", flexDirection: "column", gap: 8 }}>
    {toasts.map((t) => (
      <div key={t.id} style={{
        display: "flex", alignItems: "center", gap: 10, padding: "12px 16px",
        background: t.type === "error" ? "#2d1a1a" : "#0f2d1a",
        border: `1px solid ${t.type === "error" ? "#e05555" : "#22c55e"}`,
        borderRadius: 8, color: t.type === "error" ? "#e05555" : "#22c55e",
        fontFamily: "'IBM Plex Mono', monospace", fontSize: 13,
        boxShadow: "0 4px 24px rgba(0,0,0,0.5)", minWidth: 280, maxWidth: 400,
        animation: "slideIn 0.2s ease",
      }}>
        <Icon name={t.type === "error" ? "alert" : "check"} size={14} />
        <span style={{ flex: 1 }}>{t.message}</span>
        <button onClick={() => remove(t.id)} style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", padding: 0 }}>
          <Icon name="x" size={12} />
        </button>
      </div>
    ))}
  </div>
);

function useToast() {
  const [toasts, setToasts] = useState([]);
  const add = useCallback((message, type = "success") => {
    const id = Date.now();
    setToasts((p) => [...p, { id, message, type }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 3500);
  }, []);
  const remove = useCallback((id) => setToasts((p) => p.filter((t) => t.id !== id)), []);
  return { toasts, add, remove };
}

// BADGE
const TYPE_COLORS = {
  single:      { bg: "#0d1f35", border: "#1e6fb0", text: "#60b3f0" },
  multi:       { bg: "#1a0d35", border: "#6b1eb0", text: "#b060f0" },
  weight:      { bg: "#1f1a00", border: "#b07a00", text: "#f0c030" },
  geo:         { bg: "#001f1a", border: "#007a6b", text: "#30f0d0" },
  "round-trip":{ bg: "#1f0d0d", border: "#b04040", text: "#f07070" },
};

const TypeBadge = ({ type }) => {
  const c = TYPE_COLORS[type] ?? { bg: "#1a1a1a", border: "#444", text: "#aaa" };
  return (
    <span style={{
      background: c.bg, border: `1px solid ${c.border}`, color: c.text,
      padding: "2px 8px", borderRadius: 4,
      fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, fontWeight: 600,
      letterSpacing: "0.05em", textTransform: "uppercase",
    }}>
      {type}
    </span>
  );
};

// MODAL
const Modal = ({ title, onClose, children }) => (
  <div style={{
    position: "fixed", inset: 0, zIndex: 1000,
    background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)",
    display: "flex", alignItems: "center", justifyContent: "center", padding: 24,
  }} onClick={(e) => e.target === e.currentTarget && onClose()}>
    <div style={{
      background: "#0e0e10", border: "1px solid #2a2a2e",
      borderRadius: 12, width: "100%", maxWidth: 600,
      maxHeight: "90vh", overflow: "auto",
      boxShadow: "0 24px 80px rgba(0,0,0,0.8)",
      animation: "modalIn 0.2s ease",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 24px", borderBottom: "1px solid #1e1e22" }}>
        <h3 style={{ margin: 0, fontFamily: "'Syne', sans-serif", fontSize: 18, fontWeight: 700, color: "#f0f0f0" }}>{title}</h3>
        <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "#666", padding: 4 }}>
          <Icon name="x" size={18} />
        </button>
      </div>
      <div style={{ padding: 24 }}>{children}</div>
    </div>
  </div>
);

// FORM COMPONENTS
const Field = ({ label, children, hint }) => (
  <div style={{ marginBottom: 16 }}>
    <label style={{ display: "block", fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>{label}</label>
    {children}
    {hint && <p style={{ margin: "4px 0 0", fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: "#555" }}>{hint}</p>}
  </div>
);

const inputStyle = {
  width: "100%", boxSizing: "border-box",
  background: "#16161a", border: "1px solid #2a2a2e", borderRadius: 6,
  color: "#e8e8e8", fontFamily: "'IBM Plex Mono', monospace", fontSize: 13,
  padding: "9px 12px", outline: "none",
  transition: "border-color 0.15s",
};

const Input = (props) => (
  <input {...props} style={{ ...inputStyle, ...props.style }}
    onFocus={(e) => { e.target.style.borderColor = "#4a6fa5"; }}
    onBlur={(e) => { e.target.style.borderColor = "#2a2a2e"; }} />
);

const Select = ({ value, onChange, children, style }) => (
  <select value={value} onChange={onChange} style={{ ...inputStyle, cursor: "pointer", ...style }}
    onFocus={(e) => { e.target.style.borderColor = "#4a6fa5"; }}
    onBlur={(e) => { e.target.style.borderColor = "#2a2a2e"; }}>
    {children}
  </select>
);

const Btn = ({ children, onClick, variant = "primary", disabled, small, style: extraStyle }) => {
  const variants = {
    primary: { background: "#1e3a5f", border: "1px solid #2d5a8e", color: "#90c8ff" },
    danger:  { background: "#3d1515", border: "1px solid #6b2020", color: "#ff7070" },
    ghost:   { background: "transparent", border: "1px solid #2a2a2e", color: "#888" },
    success: { background: "#0f2d1f", border: "1px solid #1e6b4a", color: "#5dde9a" },
  };
  const v = variants[variant];
  return (
    <button onClick={onClick} disabled={disabled} style={{
      ...v, borderRadius: 6, cursor: disabled ? "not-allowed" : "pointer",
      fontFamily: "'IBM Plex Mono', monospace", fontSize: small ? 11 : 13, fontWeight: 600,
      padding: small ? "5px 10px" : "9px 16px",
      opacity: disabled ? 0.5 : 1,
      display: "inline-flex", alignItems: "center", gap: 6,
      transition: "opacity 0.15s, filter 0.15s",
      ...extraStyle,
    }}
    onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.filter = "brightness(1.2)"; }}
    onMouseLeave={(e) => { e.currentTarget.style.filter = "none"; }}>
      {children}
    </button>
  );
};

// DNS RECORD FORM
const RECORD_TYPES = ["single", "multi", "weight", "geo", "round-trip"];

function buildEmptyRecord(type) {
  if (type === "single")      return { ip: "" };
  if (type === "multi")       return { ips: [""] };
  if (type === "round-trip")  return { ips: [""] };
  if (type === "weight")      return { weighted_ips: [{ ip: "", weight: 50 }] };
  if (type === "geo")         return { geo_ips: [{ country: "", ips: [""] }] };
  return {};
}

const DNSRecordForm = ({ initial, onSave, onCancel, saving }) => {
  const isEdit = !!initial;
  const [domain, setDomain] = useState(initial?.domain ?? "");
  const [type, setType] = useState(initial?.type ?? "single");
  const [data, setData] = useState(() => {
    if (!initial) return buildEmptyRecord("single");
    const { type: _t, domain: _d, ...rest } = initial;
    return rest;
  });

  const changeType = (t) => { setType(t); setData(buildEmptyRecord(t)); };

  const handleSave = () => {
    const payload = { domain, type, ...data };
    onSave(payload);
  };

  // IP list editor (for multi / round-trip)
  const IPListEditor = ({ ips, onChange }) => (
    <div>
      {ips.map((ip, i) => (
        <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <Input value={ip} placeholder="10.0.0.1" onChange={(e) => {
            const next = [...ips]; next[i] = e.target.value; onChange(next);
          }} />
          <Btn variant="danger" small onClick={() => onChange(ips.filter((_, j) => j !== i))}><Icon name="x" size={12} /></Btn>
        </div>
      ))}
      <Btn variant="ghost" small onClick={() => onChange([...ips, ""])}><Icon name="plus" size={12} /> Agregar IP</Btn>
    </div>
  );

  // Weighted IP editor
  const WeightEditor = ({ items, onChange }) => (
    <div>
      {items.map((item, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 80px 32px", gap: 8, marginBottom: 8 }}>
          <Input value={item.ip} placeholder="10.0.0.1" onChange={(e) => {
            const next = [...items]; next[i] = { ...next[i], ip: e.target.value }; onChange(next);
          }} />
          <Input type="number" value={item.weight} min={1} max={100} onChange={(e) => {
            const next = [...items]; next[i] = { ...next[i], weight: Number(e.target.value) }; onChange(next);
          }} />
          <Btn variant="danger" small onClick={() => onChange(items.filter((_, j) => j !== i))}><Icon name="x" size={12} /></Btn>
        </div>
      ))}
      <Btn variant="ghost" small onClick={() => onChange([...items, { ip: "", weight: 50 }])}><Icon name="plus" size={12} /> Agregar IP</Btn>
    </div>
  );

  // Geo IP editor
  const GeoEditor = ({ items, onChange }) => (
    <div>
      {items.map((item, i) => (
        <div key={i} style={{ background: "#13131a", border: "1px solid #1e1e26", borderRadius: 8, padding: 12, marginBottom: 10 }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <Input value={item.country} placeholder="CR" style={{ maxWidth: 80 }} onChange={(e) => {
              const next = [...items]; next[i] = { ...next[i], country: e.target.value.toUpperCase() }; onChange(next);
            }} />
            <span style={{ color: "#555", lineHeight: "37px", fontFamily: "monospace", fontSize: 12 }}>código ISO 3166-1</span>
            <Btn variant="danger" small onClick={() => onChange(items.filter((_, j) => j !== i))} style={{ marginLeft: "auto" }}><Icon name="x" size={12} /></Btn>
          </div>
          {item.ips.map((ip, j) => (
            <div key={j} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
              <Input value={ip} placeholder="10.0.0.1" onChange={(e) => {
                const next = [...items]; next[i] = { ...next[i], ips: next[i].ips.map((v, k) => k === j ? e.target.value : v) }; onChange(next);
              }} />
              <Btn variant="danger" small onClick={() => {
                const next = [...items]; next[i] = { ...next[i], ips: next[i].ips.filter((_, k) => k !== j) }; onChange(next);
              }}><Icon name="x" size={12} /></Btn>
            </div>
          ))}
          <Btn variant="ghost" small onClick={() => {
            const next = [...items]; next[i] = { ...next[i], ips: [...next[i].ips, ""] }; onChange(next);
          }}><Icon name="plus" size={12} /> IP</Btn>
        </div>
      ))}
      <Btn variant="ghost" small onClick={() => onChange([...items, { country: "", ips: [""] }])}><Icon name="plus" size={12} /> Agregar País</Btn>
    </div>
  );

  return (
    <div>
      {!isEdit && (
        <Field label="Dominio" hint="ej: mi-servicio.local">
          <Input value={domain} placeholder="mi-servicio.local" onChange={(e) => setDomain(e.target.value)} />
        </Field>
      )}
      <Field label="Tipo de Registro">
        <Select value={type} onChange={(e) => changeType(e.target.value)}>
          {RECORD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
      </Field>

      {type === "single" && (
        <Field label="Dirección IP">
          <Input value={data.ip ?? ""} placeholder="10.0.0.1" onChange={(e) => setData({ ip: e.target.value })} />
        </Field>
      )}
      {(type === "multi" || type === "round-trip") && (
        <Field label="IPs (round-robin)" hint={type === "round-trip" ? "Se usará la de menor latencia" : "Se rotan en ciclo"}>
          <IPListEditor ips={data.ips ?? [""]} onChange={(ips) => setData({ ips })} />
        </Field>
      )}
      {type === "weight" && (
        <Field label="IPs con Peso" hint="IP · Peso (1–100). Mayor peso = más tráfico">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 80px 32px", gap: 8, marginBottom: 4 }}>
            <span style={{ fontFamily: "monospace", fontSize: 11, color: "#555" }}>IP</span>
            <span style={{ fontFamily: "monospace", fontSize: 11, color: "#555" }}>Peso</span>
            <span />
          </div>
          <WeightEditor items={data.weighted_ips ?? []} onChange={(weighted_ips) => setData({ weighted_ips })} />
        </Field>
      )}
      {type === "geo" && (
        <Field label="IPs por País">
          <GeoEditor items={data.geo_ips ?? []} onChange={(geo_ips) => setData({ geo_ips })} />
        </Field>
      )}

      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 24, paddingTop: 16, borderTop: "1px solid #1e1e22" }}>
        <Btn variant="ghost" onClick={onCancel}>Cancelar</Btn>
        <Btn variant="success" onClick={handleSave} disabled={saving}>
          {saving ? "Guardando…" : <><Icon name="check" size={14} /> Guardar</>}
        </Btn>
      </div>
    </div>
  );
};

// DNS RECORDS PANEL 
const DNSRecordsPanel = ({ toast }) => {
  const [records, setRecords] = useState({});
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState(null); // domain string
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/records");
      setRecords(res.records ?? {});
    } catch { toast("Error cargando registros", "error"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (payload) => {
    setSaving(true);
    try {
      const { domain, type, ip, ips, weighted_ips, geo_ips } = payload;
      const body = { domain, type };
      if (type === "single") body.ip = ip;
      if (type === "multi" || type === "round-trip") body.ips = ips.filter(Boolean);
      if (type === "weight") body.weighted_ips = weighted_ips.filter((w) => w.ip);
      if (type === "geo") body.geo_ips = geo_ips.filter((g) => g.country);
      await api.post("/api/records", body);
      toast(`Registro '${domain}' creado`);
      setShowCreate(false);
      load();
    } catch { toast("Error creando registro", "error"); }
    finally { setSaving(false); }
  };

  const handleUpdate = async (payload) => {
    setSaving(true);
    try {
      const { domain, type, ip, ips, weighted_ips, geo_ips } = payload;
      const body = { type };
      if (type === "single") body.ip = ip;
      if (type === "multi" || type === "round-trip") body.ips = ips.filter(Boolean);
      if (type === "weight") body.weighted_ips = weighted_ips.filter((w) => w.ip);
      if (type === "geo") body.geo_ips = geo_ips.filter((g) => g.country);
      await api.put(`/api/records/${encodeURIComponent(domain)}`, body);
      toast(`Registro '${domain}' actualizado`);
      setEditing(null);
      load();
    } catch { toast("Error actualizando registro", "error"); }
    finally { setSaving(false); }
  };

  const handleDelete = async (domain) => {
    if (!confirm(`¿Eliminar '${domain}'?`)) return;
    try {
      await api.del(`/api/records/${encodeURIComponent(domain)}`);
      toast(`'${domain}' eliminado`);
      load();
    } catch { toast("Error eliminando registro", "error"); }
  };

  const filtered = Object.entries(records).filter(([d]) =>
    d.toLowerCase().includes(search.toLowerCase())
  );

  const editRecord = editing ? { domain: editing, ...records[editing] } : null;

  return (
    <div>
      {showCreate && (
        <Modal title="Nuevo Registro DNS" onClose={() => setShowCreate(false)}>
          <DNSRecordForm onSave={handleCreate} onCancel={() => setShowCreate(false)} saving={saving} />
        </Modal>
      )}
      {editing && editRecord && (
        <Modal title={`Editar: ${editing}`} onClose={() => setEditing(null)}>
          <DNSRecordForm initial={editRecord} onSave={handleUpdate} onCancel={() => setEditing(null)} saving={saving} />
        </Modal>
      )}

      <div style={{ display: "flex", gap: 12, marginBottom: 20, alignItems: "center" }}>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar dominio…" style={{ maxWidth: 300 }} />
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <Btn variant="ghost" onClick={load}><Icon name="refresh" size={14} /></Btn>
          <Btn variant="primary" onClick={() => setShowCreate(true)}><Icon name="plus" size={14} /> Nuevo Registro</Btn>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#444", fontFamily: "monospace" }}>Cargando…</div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: 60, color: "#444", fontFamily: "monospace" }}>
          {search ? "Sin resultados" : "No hay registros. Crea el primero →"}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map(([domain, rec]) => (
            <RecordRow key={domain} domain={domain} record={rec}
              onEdit={() => setEditing(domain)} onDelete={() => handleDelete(domain)} />
          ))}
        </div>
      )}
    </div>
  );
};

const RecordRow = ({ domain, record, onEdit, onDelete }) => {
  const [open, setOpen] = useState(false);
  const preview = () => {
    if (record.type === "single") return record.ip;
    if (record.type === "multi" || record.type === "round-trip") return (record.ips ?? []).join(", ");
    if (record.type === "weight") return (record.weighted_ips ?? []).map((w) => `${w.ip}(${w.weight})`).join(", ");
    if (record.type === "geo") return (record.geo_ips ?? []).map((g) => g.country).join(", ");
    return "—";
  };

  return (
    <div style={{ background: "#13131a", border: "1px solid #1e1e26", borderRadius: 8, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", cursor: "pointer" }}
        onClick={() => setOpen((p) => !p)}>
        <Icon name="chevronDown" size={14} style={{ color: "#555", transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
        <TypeBadge type={record.type} />
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 14, color: "#d0d0d0", fontWeight: 600 }}>{domain}</span>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: "#555", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {preview()}
        </span>
        <div style={{ display: "flex", gap: 6 }} onClick={(e) => e.stopPropagation()}>
          <Btn variant="ghost" small onClick={onEdit}><Icon name="edit" size={12} /></Btn>
          <Btn variant="danger" small onClick={onDelete}><Icon name="trash" size={12} /></Btn>
        </div>
      </div>
      {open && (
        <div style={{ borderTop: "1px solid #1e1e26", padding: "12px 16px", background: "#0e0e14" }}>
          <pre style={{ margin: 0, fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: "#7a9ec0", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
            {JSON.stringify(record, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
};

// IP HEALTH PANEL
const IPHealthPanel = ({ toast }) => {
  const [ip, setIp] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const lookup = async () => {
    if (!ip.trim()) return;
    setLoading(true);
    try {
      const res = await api.get(`/api/ip_health?ip=${encodeURIComponent(ip.trim())}`);
      setResult(res);
    } catch { toast("Error consultando IP", "error"); setResult(null); }
    finally { setLoading(false); }
  };

  return (
    <div>
      <p style={{ margin: "0 0 20px", fontFamily: "'IBM Plex Mono', monospace", fontSize: 13, color: "#666" }}>
        Consulta el estado de salud de una IP registrada en el sistema.
      </p>
      <div style={{ display: "flex", gap: 10, marginBottom: 24 }}>
        <Input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="10.0.0.1"
          onKeyDown={(e) => e.key === "Enter" && lookup()} style={{ maxWidth: 240 }} />
        <Btn variant="primary" onClick={lookup} disabled={loading || !ip.trim()}>
          {loading ? "…" : "Consultar"}
        </Btn>
      </div>

      {result && (
        <div style={{ background: "#13131a", border: `1px solid ${result.healthy ? "#1e6b4a" : "#6b2020"}`, borderRadius: 8, padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
            <div style={{
              width: 12, height: 12, borderRadius: "50%",
              background: result.healthy ? "#22c55e" : "#ef4444",
              boxShadow: `0 0 8px ${result.healthy ? "#22c55e" : "#ef4444"}`,
            }} />
            <span style={{ fontFamily: "'Syne', sans-serif", fontSize: 16, fontWeight: 700, color: result.healthy ? "#5dde9a" : "#f07070" }}>
              {result.healthy ? "Healthy" : "Unhealthy"}
            </span>
            <span style={{ fontFamily: "monospace", fontSize: 13, color: "#666", marginLeft: "auto" }}>{ip}</span>
          </div>

          {result.votes && Object.keys(result.votes).length > 0 && (
            <div>
              <p style={{ margin: "0 0 8px", fontFamily: "monospace", fontSize: 11, color: "#555", textTransform: "uppercase", letterSpacing: "0.08em" }}>Votos por Checker</p>
              {Object.entries(result.votes).map(([checker, vote]) => (
                <div key={checker} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid #1a1a22" }}>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: vote ? "#22c55e" : "#ef4444" }} />
                  <span style={{ fontFamily: "monospace", fontSize: 12, color: "#aaa", flex: 1 }}>{checker}</span>
                  {result.latency_ms?.[checker] !== undefined && (
                    <span style={{ fontFamily: "monospace", fontSize: 12, color: "#666" }}>{result.latency_ms[checker]}ms</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {result.last_checked && (
            <p style={{ margin: "12px 0 0", fontFamily: "monospace", fontSize: 11, color: "#444" }}>
              Último check: {new Date(result.last_checked).toLocaleString()}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

// IP TO COUNTRY PANEL
const IPToCountryPanel = ({ toast }) => {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editEntry, setEditEntry] = useState(null);
  const [form, setForm] = useState({ cidr: "", country: "", lat: "", lon: "" });
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [lookupIp, setLookupIp] = useState("");
  const [lookupResult, setLookupResult] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/ip_to_country");
      setEntries(res.entries ?? []);
    } catch { toast("Error cargando IP-to-Country", "error"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setForm({ cidr: "", country: "", lat: "", lon: "" }); setEditEntry(null); setShowCreate(true); };
  const openEdit = (entry) => { setForm({ cidr: entry.cidr, country: entry.country, lat: entry.lat, lon: entry.lon }); setEditEntry(entry); setShowCreate(true); };

  const handleSave = async () => {
    setSaving(true);
    try {
      const body = { cidr: form.cidr, country: form.country.toUpperCase(), lat: parseFloat(form.lat) || 0, lon: parseFloat(form.lon) || 0 };
      if (editEntry) {
        const cidrEncoded = editEntry.cidr.replace(/\//g, "~");
        await api.put(`/api/ip_to_country/${cidrEncoded}`, body);
        toast(`Entrada '${editEntry.cidr}' actualizada`);
      } else {
        await api.post("/api/ip_to_country", body);
        toast(`Entrada '${form.cidr}' creada`);
      }
      setShowCreate(false);
      load();
    } catch { toast("Error guardando entrada", "error"); }
    finally { setSaving(false); }
  };

  const handleDelete = async (cidr) => {
    if (!confirm(`¿Eliminar '${cidr}'?`)) return;
    const encoded = cidr.replace(/\//g, "~");
    try {
      await api.del(`/api/ip_to_country/${encoded}`);
      toast(`'${cidr}' eliminado`);
      load();
    } catch { toast("Error eliminando", "error"); }
  };

  const handleLookup = async () => {
    if (!lookupIp.trim()) return;
    try {
      const res = await api.get(`/api/ip_to_country/lookup?ip=${encodeURIComponent(lookupIp.trim())}`);
      setLookupResult(res);
    } catch { toast("Error en lookup", "error"); }
  };

  const filtered = entries.filter((e) =>
    e.cidr?.toLowerCase().includes(search.toLowerCase()) ||
    e.country?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      {showCreate && (
        <Modal title={editEntry ? `Editar: ${editEntry.cidr}` : "Nueva Entrada IP-to-Country"} onClose={() => setShowCreate(false)}>
          <Field label="CIDR" hint="ej: 192.168.1.0/24">
            <Input value={form.cidr} disabled={!!editEntry} placeholder="192.168.1.0/24" onChange={(e) => setForm((p) => ({ ...p, cidr: e.target.value }))} />
          </Field>
          <Field label="País (ISO 3166-1)">
            <Input value={form.country} placeholder="CR" maxLength={2} onChange={(e) => setForm((p) => ({ ...p, country: e.target.value.toUpperCase() }))} />
          </Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Latitud">
              <Input type="number" value={form.lat} placeholder="9.9281" onChange={(e) => setForm((p) => ({ ...p, lat: e.target.value }))} />
            </Field>
            <Field label="Longitud">
              <Input type="number" value={form.lon} placeholder="-84.0907" onChange={(e) => setForm((p) => ({ ...p, lon: e.target.value }))} />
            </Field>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 24, paddingTop: 16, borderTop: "1px solid #1e1e22" }}>
            <Btn variant="ghost" onClick={() => setShowCreate(false)}>Cancelar</Btn>
            <Btn variant="success" onClick={handleSave} disabled={saving}>
              {saving ? "Guardando…" : <><Icon name="check" size={14} /> Guardar</>}
            </Btn>
          </div>
        </Modal>
      )}

      {/* Lookup rápido */}
      <div style={{ background: "#13131a", border: "1px solid #1e1e26", borderRadius: 8, padding: 16, marginBottom: 20 }}>
        <p style={{ margin: "0 0 10px", fontFamily: "monospace", fontSize: 11, color: "#666", textTransform: "uppercase", letterSpacing: "0.08em" }}>Lookup rápido IP → País</p>
        <div style={{ display: "flex", gap: 10 }}>
          <Input value={lookupIp} onChange={(e) => setLookupIp(e.target.value)} placeholder="8.8.8.8" style={{ maxWidth: 200 }}
            onKeyDown={(e) => e.key === "Enter" && handleLookup()} />
          <Btn variant="primary" onClick={handleLookup}>Buscar</Btn>
          {lookupResult && (
            <span style={{ fontFamily: "monospace", fontSize: 13, color: lookupResult.country ? "#30f0d0" : "#666", lineHeight: "37px" }}>
              → {lookupResult.country || "(sin registro)"}
            </span>
          )}
        </div>
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 16, alignItems: "center" }}>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar CIDR o país…" style={{ maxWidth: 280 }} />
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <Btn variant="ghost" onClick={load}><Icon name="refresh" size={14} /></Btn>
          <Btn variant="primary" onClick={openCreate}><Icon name="plus" size={14} /> Nueva Entrada</Btn>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 40, color: "#444", fontFamily: "monospace" }}>Cargando…</div>
      ) : (
        <div style={{ background: "#13131a", border: "1px solid #1e1e26", borderRadius: 8, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #1e1e26" }}>
                {["CIDR", "País", "Lat", "Lon", ""].map((h) => (
                  <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontFamily: "monospace", fontSize: 11, color: "#555", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 600 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={5} style={{ padding: 40, textAlign: "center", color: "#444", fontFamily: "monospace", fontSize: 13 }}>Sin entradas</td></tr>
              ) : filtered.map((e) => (
                <tr key={e.cidr} style={{ borderBottom: "1px solid #16161e" }}
                  onMouseEnter={(el) => { el.currentTarget.style.background = "#16161e"; }}
                  onMouseLeave={(el) => { el.currentTarget.style.background = "transparent"; }}>
                  <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 13, color: "#90c8ff" }}>{e.cidr}</td>
                  <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 13 }}>
                    <span style={{ background: "#0d1f35", border: "1px solid #1e3a5f", color: "#60b3f0", padding: "2px 8px", borderRadius: 4, fontSize: 12 }}>{e.country}</span>
                  </td>
                  <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 12, color: "#666" }}>{e.lat?.toFixed(4)}</td>
                  <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 12, color: "#666" }}>{e.lon?.toFixed(4)}</td>
                  <td style={{ padding: "10px 14px", display: "flex", gap: 6, justifyContent: "flex-end" }}>
                    <Btn variant="ghost" small onClick={() => openEdit(e)}><Icon name="edit" size={12} /></Btn>
                    <Btn variant="danger" small onClick={() => handleDelete(e.cidr)}><Icon name="trash" size={12} /></Btn>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// APP
const TABS = [
  { id: "records",   label: "Registros DNS",   icon: "dns" },
  { id: "health",    label: "IP Health",        icon: "heart" },
  { id: "geo",       label: "IP → País",        icon: "map" },
];

export default function App() {
  const [tab, setTab] = useState("records");
  const [apiStatus, setApiStatus] = useState("checking");
  const { toasts, add: toast, remove } = useToast();

  useEffect(() => {
    api.get("/health")
      .then((r) => setApiStatus(r.status === "ok" ? "ok" : "error"))
      .catch(() => setApiStatus("error"));
  }, []);

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=IBM+Plex+Mono:wght@400;600&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #080810; color: #d0d0d8; font-family: 'IBM Plex Mono', monospace; }
        ::-webkit-scrollbar { width: 6px; } ::-webkit-scrollbar-track { background: #0e0e14; }
        ::-webkit-scrollbar-thumb { background: #2a2a3a; border-radius: 3px; }
        select option { background: #0e0e14; }
        @keyframes slideIn { from { opacity: 0; transform: translateX(12px); } to { opacity: 1; transform: none; } }
        @keyframes modalIn { from { opacity: 0; transform: scale(0.97) translateY(8px); } to { opacity: 1; transform: none; } }
      `}</style>

      <Toast toasts={toasts} remove={remove} />

      {/* SIDEBAR */}
      <div style={{ display: "flex", minHeight: "100vh" }}>
        <nav style={{
          width: 220, background: "#0b0b14", borderRight: "1px solid #18181f",
          display: "flex", flexDirection: "column", padding: "24px 0", flexShrink: 0, position: "sticky", top: 0, height: "100vh",
        }}>
          {/* Logo */}
          <div style={{ padding: "0 20px 28px", borderBottom: "1px solid #18181f" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
              <div style={{ width: 32, height: 32, background: "linear-gradient(135deg, #1e3a5f, #0d1f35)", border: "1px solid #2d5a8e", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon name="server" size={16} style={{ color: "#60b3f0" }} />
              </div>
              <div>
                <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 15, color: "#f0f0f0", lineHeight: 1 }}>DNS</div>
                <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 600, fontSize: 10, color: "#4a6fa5", letterSpacing: "0.2em", textTransform: "uppercase" }}>Manager</div>
              </div>
            </div>
            <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{
                width: 7, height: 7, borderRadius: "50%",
                background: apiStatus === "ok" ? "#22c55e" : apiStatus === "error" ? "#ef4444" : "#888",
                boxShadow: apiStatus === "ok" ? "0 0 6px #22c55e" : "none",
              }} />
              <span style={{ fontFamily: "monospace", fontSize: 11, color: apiStatus === "ok" ? "#5dde9a" : apiStatus === "error" ? "#f07070" : "#666" }}>
                {apiStatus === "ok" ? "API conectada" : apiStatus === "error" ? "API sin conexión" : "Conectando…"}
              </span>
            </div>
          </div>

          {/* Nav links */}
          <div style={{ flex: 1, padding: "16px 12px", display: "flex", flexDirection: "column", gap: 4 }}>
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} style={{
                display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                background: tab === t.id ? "#16162a" : "transparent",
                border: tab === t.id ? "1px solid #22223a" : "1px solid transparent",
                borderRadius: 8, cursor: "pointer", textAlign: "left",
                color: tab === t.id ? "#90c8ff" : "#555",
                fontFamily: "'IBM Plex Mono', monospace", fontSize: 13, fontWeight: tab === t.id ? 600 : 400,
                transition: "all 0.15s",
              }}
              onMouseEnter={(e) => { if (tab !== t.id) e.currentTarget.style.color = "#aaa"; }}
              onMouseLeave={(e) => { if (tab !== t.id) e.currentTarget.style.color = "#555"; }}>
                <Icon name={t.icon} size={15} />
                {t.label}
              </button>
            ))}
          </div>

          {/* Footer */}
          <div style={{ padding: "16px 20px", borderTop: "1px solid #18181f" }}>
            <p style={{ fontFamily: "monospace", fontSize: 10, color: "#333", lineHeight: 1.6 }}>
              IC7602 · Redes<br />
              <span style={{ color: "#2a2a3a" }}>DNS P1 · 2026-I</span>
            </p>
          </div>
        </nav>

        {/* MAIN CONTENT */}
        <main style={{ flex: 1, padding: 32, overflowY: "auto", minWidth: 0 }}>
          {/* Header */}
          <div style={{ marginBottom: 32 }}>
            <h1 style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 28, color: "#f0f0f0", letterSpacing: "-0.02em", marginBottom: 4 }}>
              {TABS.find((t) => t.id === tab)?.label}
            </h1>
            <div style={{ height: 2, width: 40, background: "linear-gradient(90deg, #2d5a8e, transparent)", borderRadius: 2 }} />
          </div>

          {/* Panels */}
          {tab === "records" && <DNSRecordsPanel toast={toast} />}
          {tab === "health" && <IPHealthPanel toast={toast} />}
          {tab === "geo" && <IPToCountryPanel toast={toast} />}
        </main>
      </div>
    </>
  );
}
