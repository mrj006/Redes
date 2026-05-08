import { useState, useEffect, useCallback } from "react";
import api from "../api/client";
import Modal from "../components/Modal";
import { Field, Input, Btn } from "../components/FormFields";
import Icon from "../components/Icon";

const EMPTY_FORM = { cidr: "", country: "", lat: "", lon: "" };

const IPToCountryPanel = ({ notify }) => {
  const [entries, setEntries]     = useState([]);
  const [loading, setLoading]     = useState(true);
  const [showForm, setShowForm]   = useState(false);
  const [editEntry, setEditEntry] = useState(null); // entrada que se edita (o null si es nueva)
  const [form, setForm]           = useState(EMPTY_FORM);
  const [saving, setSaving]       = useState(false);
  const [search, setSearch]       = useState("");

  const [lookupIp, setLookupIp]         = useState("");
  const [lookupResult, setLookupResult] = useState(null);

  // Widget cambio de país por CIDR
  const [qcCidr,    setQcCidr]    = useState("");
  const [qcCountry, setQcCountry] = useState("");
  const [qcLat,     setQcLat]     = useState("");
  const [qcLon,     setQcLon]     = useState("");
  const [qcSaving,  setQcSaving]  = useState(false);
  const [qcErrors,  setQcErrors]  = useState({});

  const CIDR_SUGGESTIONS = ["172.18.0.0/16", "10.244.0.0/16"];

  const validateQc = () => {
    const errs = {};
    if (!qcCidr.trim()) {
      errs.cidr = "Requerido";
    } else if (!/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(qcCidr.trim())) {
      errs.cidr = "Formato inválido (ej: 172.18.0.0/16)";
    }
    if (!qcCountry.trim()) {
      errs.country = "Requerido";
    } else if (!/^[A-Z]{2}$/.test(qcCountry.trim().toUpperCase())) {
      errs.country = "Debe ser exactamente 2 letras (ej: CR)";
    }
    const lat = parseFloat(qcLat);
    if (qcLat === "" || isNaN(lat)) {
      errs.lat = "Requerido";
    } else if (lat < -90 || lat > 90) {
      errs.lat = "Entre -90 y 90";
    }
    const lon = parseFloat(qcLon);
    if (qcLon === "" || isNaN(lon)) {
      errs.lon = "Requerido";
    } else if (lon < -180 || lon > 180) {
      errs.lon = "Entre -180 y 180";
    }
    return errs;
  };

  const handleQuickChange = async () => {
    const errs = validateQc();
    setQcErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setQcSaving(true);
    try {
      const encoded = qcCidr.trim().replace(/\//g, "~");
      await api.put(`/api/ip_to_country/${encoded}`, {
        country: qcCountry.trim().toUpperCase(),
        lat:     parseFloat(qcLat),
        lon:     parseFloat(qcLon),
      });
      notify(`CIDR '${qcCidr}' → ${qcCountry.toUpperCase()} aplicado`);
      setQcErrors({});
      load();
    } catch {
      notify("Error cambiando país del CIDR", "error");
    } finally {
      setQcSaving(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/ip_to_country");
      setEntries(res.entries ?? []);
    } catch {
      notify("Error cargando IP-to-Country", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditEntry(null);
    setShowForm(true);
  };

  const openEdit = (entry) => {
    setForm({ cidr: entry.cidr, country: entry.country, lat: entry.lat, lon: entry.lon });
    setEditEntry(entry);
    setShowForm(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const body = {
        cidr:    form.cidr,
        country: form.country.toUpperCase(),
        lat:     parseFloat(form.lat) || 0,
        lon:     parseFloat(form.lon) || 0,
      };

      if (editEntry) {
        const encoded = editEntry.cidr.replace(/\//g, "~");
        await api.put(`/api/ip_to_country/${encoded}`, body);
        notify(`Entrada '${editEntry.cidr}' actualizada`);
      } else {
        await api.post("/api/ip_to_country", body);
        notify(`Entrada '${form.cidr}' creada`);
      }

      setShowForm(false);
      load();
    } catch {
      notify("Error guardando entrada", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cidr) => {
    if (!confirm(`¿Eliminar '${cidr}'?`)) return;
    try {
      const encoded = cidr.replace(/\//g, "~");
      await api.del(`/api/ip_to_country/${encoded}`);
      notify(`'${cidr}' eliminado`);
      load();
    } catch {
      notify("Error eliminando", "error");
    }
  };

  const handleLookup = async () => {
    if (!lookupIp.trim()) return;
    try {
      const res = await api.get(`/api/ip_to_country/lookup?ip=${encodeURIComponent(lookupIp.trim())}`);
      setLookupResult(res);
    } catch {
      notify("Error en lookup", "error");
    }
  };

  const filtered = entries.filter(
    (e) =>
      e.cidr?.toLowerCase().includes(search.toLowerCase()) ||
      e.country?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      {showForm && (
        <Modal
          title={editEntry ? `Editar: ${editEntry.cidr}` : "Nueva Entrada IP-to-Country"}
          onClose={() => setShowForm(false)}
        >
          <Field label="CIDR" hint="ej: 192.168.1.0/24">
            <Input
              value={form.cidr}
              disabled={!!editEntry}
              placeholder="192.168.1.0/24"
              onChange={(e) => setForm((p) => ({ ...p, cidr: e.target.value }))}
            />
          </Field>

          <Field label="País (ISO 3166-1)">
            <Input
              value={form.country}
              placeholder="CR"
              maxLength={2}
              onChange={(e) => setForm((p) => ({ ...p, country: e.target.value.toUpperCase() }))}
            />
          </Field>

          <div className="form-grid-2">
            <Field label="Latitud">
              <Input
                type="number"
                value={form.lat}
                placeholder="9.9281"
                onChange={(e) => setForm((p) => ({ ...p, lat: e.target.value }))}
              />
            </Field>
            <Field label="Longitud">
              <Input
                type="number"
                value={form.lon}
                placeholder="-84.0907"
                onChange={(e) => setForm((p) => ({ ...p, lon: e.target.value }))}
              />
            </Field>
          </div>

          <div className="form-footer">
            <Btn variant="ghost" onClick={() => setShowForm(false)}>Cancelar</Btn>
            <Btn variant="success" onClick={handleSave} disabled={saving}>
              {saving ? "Guardando…" : <><Icon name="check" size={14} /> Guardar</>}
            </Btn>
          </div>
        </Modal>
      )}

      <div className="lookup-box">
        <p className="lookup-box-label">Lookup rápido IP → País</p>
        <div className="lookup-box-row">
          <Input
            value={lookupIp}
            onChange={(e) => setLookupIp(e.target.value)}
            placeholder="8.8.8.8"
            style={{ maxWidth: 200 }}
            onKeyDown={(e) => e.key === "Enter" && handleLookup()}
          />
          <Btn variant="primary" onClick={handleLookup}>Buscar</Btn>
          {lookupResult && (
            <span className={`lookup-result ${lookupResult.country ? "found" : "missing"}`}>
              → {lookupResult.country || "(sin registro)"}
            </span>
          )}
        </div>
      </div>

      <div className="lookup-box" style={{ marginTop: 12 }}>
        <p className="lookup-box-label">Cambiar país de un CIDR</p>

        <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 8 }}>
          <div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <Input
                value={qcCidr}
                onChange={(e) => { setQcCidr(e.target.value); setQcErrors((p) => ({ ...p, cidr: null })); }}
                placeholder="172.18.0.0/16"
                style={{ maxWidth: 180, borderColor: qcErrors.cidr ? "#e55" : undefined }}
              />
              <div style={{ display: "flex", gap: 4 }}>
                {CIDR_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => { setQcCidr(s); setQcErrors((p) => ({ ...p, cidr: null })); }}
                    style={{ fontSize: 11, padding: "2px 6px", cursor: "pointer", borderRadius: 4,
                      background: qcCidr === s ? "#3b82f6" : "#2a2a2a", color: qcCidr === s ? "#fff" : "#aaa",
                      border: "1px solid #444" }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            {qcErrors.cidr && <p className="field-hint" style={{ color: "#e55", marginTop: 2 }}>{qcErrors.cidr}</p>}
          </div>

          <span style={{ color: "#888", fontSize: 18, lineHeight: "34px" }}>→</span>

          <div>
            <Input
              value={qcCountry}
              onChange={(e) => { setQcCountry(e.target.value.toUpperCase()); setQcErrors((p) => ({ ...p, country: null })); }}
              placeholder="CR"
              maxLength={2}
              style={{ maxWidth: 60, borderColor: qcErrors.country ? "#e55" : undefined }}
            />
            {qcErrors.country && <p className="field-hint" style={{ color: "#e55", marginTop: 2 }}>{qcErrors.country}</p>}
          </div>

          <div>
            <Input
              type="number"
              value={qcLat}
              onChange={(e) => { setQcLat(e.target.value); setQcErrors((p) => ({ ...p, lat: null })); }}
              placeholder="Lat (ej: 9.93)"
              style={{ maxWidth: 140, borderColor: qcErrors.lat ? "#e55" : undefined }}
            />
            {qcErrors.lat && <p className="field-hint" style={{ color: "#e55", marginTop: 2 }}>{qcErrors.lat}</p>}
          </div>

          <div>
            <Input
              type="number"
              value={qcLon}
              onChange={(e) => { setQcLon(e.target.value); setQcErrors((p) => ({ ...p, lon: null })); }}
              placeholder="Lon (ej: -84.08)"
              style={{ maxWidth: 140, borderColor: qcErrors.lon ? "#e55" : undefined }}
            />
            {qcErrors.lon && <p className="field-hint" style={{ color: "#e55", marginTop: 2 }}>{qcErrors.lon}</p>}
          </div>

          <Btn variant="primary" onClick={handleQuickChange} disabled={qcSaving}>
            {qcSaving ? "Aplicando…" : "Aplicar"}
          </Btn>
        </div>
      </div>

      <div className="toolbar">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar CIDR o país…"
          style={{ maxWidth: 280 }}
        />
        <div className="toolbar-right">
          <Btn variant="ghost" onClick={load}>
            <Icon name="refresh" size={14} />
          </Btn>
          <Btn variant="primary" onClick={openCreate}>
            <Icon name="plus" size={14} /> Nueva Entrada
          </Btn>
        </div>
      </div>

      {loading ? (
        <div className="state-empty">Cargando…</div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {["CIDR", "País", "Lat", "Lon", ""].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 40, textAlign: "center", color: "#444", fontFamily: "monospace", fontSize: 13 }}>
                    Sin entradas
                  </td>
                </tr>
              ) : (
                filtered.map((e) => (
                  <tr key={e.cidr}>
                    <td className="td-cidr">{e.cidr}</td>
                    <td>
                      <span className="country-badge">{e.country}</span>
                    </td>
                    <td className="td-mono">{e.lat?.toFixed(4)}</td>
                    <td className="td-mono">{e.lon?.toFixed(4)}</td>
                    <td>
                      <div className="td-actions">
                        <Btn variant="ghost" small onClick={() => openEdit(e)}>
                          <Icon name="edit" size={12} />
                        </Btn>
                        <Btn variant="danger" small onClick={() => handleDelete(e.cidr)}>
                          <Icon name="trash" size={12} />
                        </Btn>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default IPToCountryPanel;