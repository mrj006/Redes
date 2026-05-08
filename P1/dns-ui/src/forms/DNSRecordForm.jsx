import { useState } from "react";
import { Field, Input, Select, Btn } from "../components/FormFields";
import Icon from "../components/Icon";

const RECORD_TYPES     = ["single", "multi", "weight", "geo", "round-trip"];
const HC_TYPES         = ["http", "tcp"];

const DEFAULT_HC = {
  type:           "http",
  timeout_ms:     5000,
  retries:        3,
  interval_s:     30,
  path:           "/health",
  expected_codes: [200],
};

function buildEmptyData(type) {
  if (type === "single")      return { ip: "" };
  if (type === "multi")       return { ips: [""] };
  if (type === "round-trip")  return { ips: [""] };
  if (type === "weight")      return { weighted_ips: [{ ip: "", weight: 50 }] };
  if (type === "geo")         return { geo_ips: [{ country: "CR", ips: [""] }] };
  return {};
}

//  lista de IPs (multi / round-trip) 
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

//  IPs con peso (weight) 
const WeightEditor = ({ items, onChange }) => (
  <div>
    <div className="weight-header">
      <span>IP</span><span>Peso</span><span />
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
          type="number" value={item.weight} min={1} max={100}
          onChange={(e) => {
      {/* Separador visual */}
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

// IPs por país (geo)
const GeoEditor = ({ items, onChange }) => (
  <div>
    {items.map((item, i) => (
      <div key={i} className="sub-editor-block">
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <Input
            value={item.country} placeholder="CR" style={{ maxWidth: 80 }}
            onChange={(e) => {
              const next = [...items];
              next[i] = { ...next[i], country: e.target.value.toUpperCase() };
              onChange(next);
            }}
          />
          <span className="country-hint">código ISO 3166-1</span>
          <Btn variant="danger" small style={{ marginLeft: "auto" }}
            onClick={() => onChange(items.filter((_, j) => j !== i))}>
            <Icon name="x" size={12} />
          </Btn>
        </div>
        {item.ips.map((ip, j) => (
          <div key={j} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
            <Input
              value={ip} placeholder="10.0.0.1"
              onChange={(e) => {
                const next = [...items];
                next[i] = { ...next[i], ips: next[i].ips.map((v, k) => k === j ? e.target.value : v) };
                onChange(next);
              }}
            />
            <Btn variant="danger" small onClick={() => {
              const next = [...items];
              next[i] = { ...next[i], ips: next[i].ips.filter((_, k) => k !== j) };
              onChange(next);
            }}>
              <Icon name="x" size={12} />
            </Btn>
          </div>
        ))}
        <Btn variant="ghost" small onClick={() => {
          const next = [...items];
          next[i] = { ...next[i], ips: [...next[i].ips, ""] };
          onChange(next);
        }}>
          <Icon name="plus" size={12} /> IP
        </Btn>
      </div>
    ))}
    <Btn variant="ghost" small onClick={() => onChange([...items, { country: "", ips: [""] }])}>
      <Icon name="plus" size={12} /> Agregar País
    </Btn>
  </div>
);

// Health Check 
const HealthCheckEditor = ({ hc, onChange }) => {
  const set = (key, val) => onChange({ ...hc, [key]: val });

  // Convierte el string "200,204" en array [200, 204] para el API
  const codesStr = (hc.expected_codes ?? []).join(", ");
  const handleCodes = (raw) => {
    const codes = raw
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n));
    set("expected_codes", codes);
  };

  return (
    <div className="hc-editor">
      {/* Tipo de health check */}
      <Field label="Tipo de Health Check">
        <Select value={hc.type} onChange={(e) => {
          // Al cambiar a TCP limpiamos los campos que no aplican
          const next = { ...hc, type: e.target.value };
          if (e.target.value === "tcp") {
            next.path           = null;
            next.expected_codes = null;
          } else {
            next.path           = hc.path ?? "/health";
            next.expected_codes = hc.expected_codes ?? [200];
          }
          onChange(next);
        }}>
          {HC_TYPES.map((t) => <option key={t} value={t}>{t.toUpperCase()}</option>)}
        </Select>
      </Field>

      <div className="form-grid-2">
        <Field
          label="Timeout (ms)"
          hint={hc.timeout_ms < 5000 ? "El timeout mínimo es 5000 ms (5 seg)" : "El timeout mínimo es 5000 ms (5 seg)"}
        >
          <Input
            type="number"
            value={hc.timeout_ms}
            min={5000}
            max={30000}
            style={hc.timeout_ms < 5000 ? { borderColor: "#e55", outline: "1px solid #e55" } : undefined}
            onChange={(e) => set("timeout_ms", Number(e.target.value))}
            onBlur={(e) => {
              const val = Number(e.target.value);
              if (val < 5000) set("timeout_ms", 5000);
            }}
          />
        </Field>
        <Field label="Reintentos">
          <Input
            type="number" value={hc.retries} min={1} max={5}
            onChange={(e) => set("retries", Number(e.target.value))}
          />
        </Field>
      </div>

      <Field label="Intervalo entre checks (seg)" hint="Mínimo 15, máximo 300">
        <Input
          type="number" value={hc.interval_s} min={15} max={300}
          onChange={(e) => set("interval_s", Number(e.target.value))}
        />
      </Field>

      {/* Campos exclusivos de HTTP */}
      {hc.type === "http" && (
        <>
          <Field label="Path HTTP" hint="Ruta que el Health Checker va a consultar">
            <Input
              value={hc.path ?? ""}
              placeholder="/health"
              onChange={(e) => set("path", e.target.value)}
            />
          </Field>
          <Field label="Códigos HTTP esperados" hint="Separados por coma — ej: 200, 204">
            <Input
              value={codesStr}
              placeholder="200, 204"
              onChange={(e) => handleCodes(e.target.value)}
            />
          </Field>
        </>
      )}
    </div>
  );
};

// Formulario principal 
const DNSRecordForm = ({ initial, onSave, onCancel, saving }) => {
  const isEdit = !!initial;

  const [domain, setDomain] = useState(initial?.domain ?? "");
  const [type, setType]     = useState(initial?.type ?? "single");
  const [data, setData]     = useState(() => {
    if (!initial) return buildEmptyData("single");
    const { type: _t, domain: _d, health_check: _hc, ...rest } = initial;
    return rest;
  });
  const [hc, setHc] = useState(initial?.health_check ?? { ...DEFAULT_HC });

  // Al cambiar el tipo se resetean los campos de IPs pero se mantiene el health check
  const handleTypeChange = (newType) => {
    setType(newType);
    setData(buildEmptyData(newType));
  };

  const handleSave = () => {
    if (hc.timeout_ms < 5000) {
      setHc((prev) => ({ ...prev, timeout_ms: 5000 }));
      return;
    }
    onSave({ domain, type, ...data, health_check: hc });
  };

  return (
    <div>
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
          {RECORD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
      </Field>

      {type === "single" && (
        <Field label="Dirección IP">
          <Input
            value={data.ip ?? ""} placeholder="10.0.0.1"
            onChange={(e) => setData({ ip: e.target.value })}
          />
        </Field>
      )}

      {(type === "multi" || type === "round-trip") && (
        <Field label="IPs"
          hint={type === "round-trip" ? "Se usará la de menor latencia" : "Se rotan en ciclo (round-robin)"}>
          <IPListEditor ips={data.ips ?? [""]} onChange={(ips) => setData({ ips })} />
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

      <div className="hc-section-title">
        <span>Health Check</span>
        <div className="hc-section-line" />
      </div>

      <HealthCheckEditor hc={hc} onChange={setHc} />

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