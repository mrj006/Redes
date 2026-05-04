import { useState, useEffect, useCallback } from "react";
import api from "../api/client";
import Modal from "../components/Modal";
import RecordRow from "../components/RecordRow";
import { Btn, Input } from "../components/FormFields";
import Icon from "../components/Icon";
import DNSRecordForm from "../forms/DNSRecordForm";

// Panel principal de gestión de registros DNS.
// Muestra la lista completa con búsqueda, y permite crear, editar y eliminar registros.
const DNSRecordsPanel = ({ notify }) => {
  const [records, setRecords]     = useState({});
  const [loading, setLoading]     = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing]     = useState(null); // dominio que se está editando
  const [saving, setSaving]       = useState(false);
  const [search, setSearch]       = useState("");

  // ── Carga la lista completa desde el API ──────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/records");
      setRecords(res.records ?? {});
    } catch {
      notify("Error cargando registros", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  // ── Crear ─────────────────────────────────────────────────────────────────
  const handleCreate = async (payload) => {
    setSaving(true);
    try {
      const body = buildBody(payload);
      await api.post("/api/records", body);
      notify(`Registro '${payload.domain}' creado`);
      setShowCreate(false);
      load();
    } catch {
      notify("Error creando registro", "error");
    } finally {
      setSaving(false);
    }
  };

  // ── Actualizar ────────────────────────────────────────────────────────────
  const handleUpdate = async (payload) => {
    setSaving(true);
    try {
      const body = buildBody(payload);
      await api.put(`/api/records/${encodeURIComponent(payload.domain)}`, body);
      notify(`Registro '${payload.domain}' actualizado`);
      setEditing(null);
      load();
    } catch {
      notify("Error actualizando registro", "error");
    } finally {
      setSaving(false);
    }
  };

  // ── Eliminar ──────────────────────────────────────────────────────────────
  const handleDelete = async (domain) => {
    if (!confirm(`¿Eliminar '${domain}'?`)) return;
    try {
      await api.del(`/api/records/${encodeURIComponent(domain)}`);
      notify(`'${domain}' eliminado`);
      load();
    } catch {
      notify("Error eliminando registro", "error");
    }
  };

  // ── Filtra por búsqueda ───────────────────────────────────────────────────
  const filtered = Object.entries(records).filter(([domain]) =>
    domain.toLowerCase().includes(search.toLowerCase())
  );

  // El registro que se está editando, con el domain incluido para el formulario
  const editRecord = editing ? { domain: editing, ...records[editing] } : null;

  return (
    <div>
      {showCreate && (
        <Modal title="Nuevo Registro DNS" onClose={() => setShowCreate(false)}>
          <DNSRecordForm
            onSave={handleCreate}
            onCancel={() => setShowCreate(false)}
            saving={saving}
          />
        </Modal>
      )}

      {editing && editRecord && (
        <Modal title={`Editar: ${editing}`} onClose={() => setEditing(null)}>
          <DNSRecordForm
            initial={editRecord}
            onSave={handleUpdate}
            onCancel={() => setEditing(null)}
            saving={saving}
          />
        </Modal>
      )}

      <div className="toolbar">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar dominio…"
          style={{ maxWidth: 300 }}
        />
        <div className="toolbar-right">
          <Btn variant="ghost" onClick={load}>
            <Icon name="refresh" size={14} />
          </Btn>
          <Btn variant="primary" onClick={() => setShowCreate(true)}>
            <Icon name="plus" size={14} /> Nuevo Registro
          </Btn>
        </div>
      </div>

      {loading ? (
        <div className="state-empty">Cargando…</div>
      ) : filtered.length === 0 ? (
        <div className="state-empty">
          {search ? "Sin resultados para esa búsqueda." : "No hay registros. Creá el primero →"}
        </div>
      ) : (
        <div>
          {filtered.map(([domain, record]) => (
            <RecordRow
              key={domain}
              domain={domain}
              record={record}
              onEdit={() => setEditing(domain)}
              onDelete={() => handleDelete(domain)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

// Construye el body del request según el tipo de registro.
// Solo envía los campos relevantes para cada tipo, evitando mandar nulls innecesarios.
function buildBody({ domain, type, ip, ips, weighted_ips, geo_ips }) {
  const body = { domain, type };
  if (type === "single")                          body.ip           = ip;
  if (type === "multi" || type === "round-trip")  body.ips          = (ips ?? []).filter(Boolean);
  if (type === "weight")                          body.weighted_ips = (weighted_ips ?? []).filter((w) => w.ip);
  if (type === "geo")                             body.geo_ips      = (geo_ips ?? []).filter((g) => g.country);
  return body;
}

export default DNSRecordsPanel;
