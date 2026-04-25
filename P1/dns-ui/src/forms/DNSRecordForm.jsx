import { useState } from "react";
import { Field, Input, Select, Btn } from "../components/FormFields";
import Icon from "../components/Icon";

const RECORD_TYPES = ["single", "multi", "weight", "geo", "round-trip"];

// Retorna el estado inicial de los campos según el tipo seleccionado.
function buildEmptyData(type) {
  if (type === "single")      return { ip: "" };
  if (type === "multi")       return { ips: [""] };
  if (type === "round-trip")  return { ips: [""] };
  if (type === "weight")      return { weighted_ips: [{ ip: "", weight: 50 }] };
  if (type === "geo")         return { geo_ips: [{ country: "", ips: [""] }] };
  return {};
}

// ── Sub-editor: lista de IPs (para multi y round-trip) ───────────────────────
const IPListEditor = ({ ips, onChange }) => (
  <div>
    {ips.map((ip, i) => (
      <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <Input
          value={ip}
          placeholder="10.0.0.1"
          onChange={(e) => {
            const next = [...ips];
            next[i] = e.target.value;
            onChange(next);
          }}
        />
        <Btn variant="danger" small onClick={() => onChange(ips.filter((_, j) => j !== i))}>
          <Icon name="x" size={12} />
        </Btn>
      </div>
    ))}
    <Btn variant="ghost" small onClick={() => onChange([...ips, ""])}>
      <Icon name="plus" size={12} /> Agregar IP
    </Btn>
  </div>
);

// ── Sub-editor: IPs con peso (para weight) ────────────────────────────────────
const WeightEditor = ({ items, onChange }) => (
  <div>
    <div className="weight-header">
      <span>IP</span>
      <span>Peso</span>
      <span />
    </div>
    {items.map((item, i) => (
      <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 80px 32px", gap: 8, marginBottom: 8 }}>
        <Input
          value={item.ip}
          placeholder="10.0.0.1"
          onChange={(e) => {
            const next = [...items];
            next[i] = { ...next[i], ip: e.target.value };
            onChange(next);
          }}
        />
        <Input
          type="number"
          value={item.weight}
          min={1}
          max={100}
          onChange={(e) => {
            const next = [...items];
            next[i] = { ...next[i], weight: Number(e.target.value) };
            onChange(next);
          }}
        />
        <Btn variant="danger" small onClick={() => onChange(items.filter((_, j) => j !== i))}>
          <Icon name="x" size={12} />
        </Btn>
      </div>
    ))}
    <Btn variant="ghost" small onClick={() => onChange([...items, { ip: "", weight: 50 }])}>
      <Icon name="plus" size={12} /> Agregar IP
    </Btn>
  </div>
);

// ── Sub-editor: IPs por país (para geo) ───────────────────────────────────────
const GeoEditor = ({ items, onChange }) => (
  <div>
    {items.map((item, i) => (
      <div key={i} className="sub-editor-block">
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <Input
            value={item.country}
            placeholder="CR"
            style={{ maxWidth: 80 }}
            onChange={(e) => {
              const next = [...items];
              next[i] = { ...next[i], country: e.target.value.toUpperCase() };
              onChange(next);
            }}
          />
          <span className="country-hint">código ISO 3166-1</span>
          <Btn
            variant="danger"
            small
            style={{ marginLeft: "auto" }}
            onClick={() => onChange(items.filter((_, j) => j !== i))}
          >
            <Icon name="x" size={12} />
          </Btn>
        </div>

        {item.ips.map((ip, j) => (
          <div key={j} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
            <Input
              value={ip}
              placeholder="10.0.0.1"
              onChange={(e) => {
                const next = [...items];
                next[i] = {
                  ...next[i],
                  ips: next[i].ips.map((v, k) => (k === j ? e.target.value : v)),
                };
                onChange(next);
              }}
            />
            <Btn
              variant="danger"
              small
              onClick={() => {
                const next = [...items];
                next[i] = { ...next[i], ips: next[i].ips.filter((_, k) => k !== j) };
                onChange(next);
              }}
            >
              <Icon name="x" size={12} />
            </Btn>
          </div>
        ))}

        <Btn
          variant="ghost"
          small
          onClick={() => {
            const next = [...items];
            next[i] = { ...next[i], ips: [...next[i].ips, ""] };
            onChange(next);
          }}
        >
          <Icon name="plus" size={12} /> IP
        </Btn>
      </div>
    ))}
    <Btn variant="ghost" small onClick={() => onChange([...items, { country: "", ips: [""] }])}>
      <Icon name="plus" size={12} /> Agregar País
    </Btn>
  </div>
);

// ── Formulario principal ──────────────────────────────────────────────────────
// Props:
//   initial  — objeto con los datos actuales (solo en modo edición)
//   onSave   — callback con el payload listo para enviar al API
//   onCancel — callback para cerrar el formulario sin guardar
//   saving   — boolean para deshabilitar el botón mientras se guarda
const DNSRecordForm = ({ initial, onSave, onCancel, saving }) => {
  const isEdit = !!initial;

  const [domain, setDomain] = useState(initial?.domain ?? "");
  const [type, setType]     = useState(initial?.type ?? "single");
  const [data, setData]     = useState(() => {
    if (!initial) return buildEmptyData("single");
    // Separamos domain y type — el resto son los campos del registro
    const { type: _t, domain: _d, ...rest } = initial;
    return rest;
  });

  const handleTypeChange = (newType) => {
    setType(newType);
    setData(buildEmptyData(newType));
  };

  const handleSave = () => onSave({ domain, type, ...data });

  return (
    <div>
      {/* El dominio solo se edita al crear. En edición ya viene fijo del parámetro de ruta. */}
      {!isEdit && (
        <Field label="Dominio" hint="ej: mi-servicio.local">
          <Input
            value={domain}
            placeholder="mi-servicio.local"
            onChange={(e) => setDomain(e.target.value)}
          />
        </Field>
      )}

      <Field label="Tipo de Registro">
        <Select value={type} onChange={(e) => handleTypeChange(e.target.value)}>
          {RECORD_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </Select>
      </Field>

      {type === "single" && (
        <Field label="Dirección IP">
          <Input
            value={data.ip ?? ""}
            placeholder="10.0.0.1"
            onChange={(e) => setData({ ip: e.target.value })}
          />
        </Field>
      )}

      {(type === "multi" || type === "round-trip") && (
        <Field
          label="IPs"
          hint={type === "round-trip" ? "Se usará la de menor latencia" : "Se rotan en ciclo (round-robin)"}
        >
          <IPListEditor
            ips={data.ips ?? [""]}
            onChange={(ips) => setData({ ips })}
          />
        </Field>
      )}

      {type === "weight" && (
        <Field label="IPs con Peso" hint="Mayor peso = más tráfico (1–100)">
          <WeightEditor
            items={data.weighted_ips ?? []}
            onChange={(weighted_ips) => setData({ weighted_ips })}
          />
        </Field>
      )}

      {type === "geo" && (
        <Field label="IPs por País">
          <GeoEditor
            items={data.geo_ips ?? []}
            onChange={(geo_ips) => setData({ geo_ips })}
          />
        </Field>
      )}

      <div className="form-footer">
        <Btn variant="ghost" onClick={onCancel}>Cancelar</Btn>
        <Btn variant="success" onClick={handleSave} disabled={saving}>
          {saving ? "Guardando…" : <><Icon name="check" size={14} /> Guardar</>}
        </Btn>
      </div>
    </div>
  );
};

export default DNSRecordForm;
