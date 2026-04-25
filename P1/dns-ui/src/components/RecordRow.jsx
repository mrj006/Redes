import { useState } from "react";
import Icon from "./Icon";
import TypeBadge from "./TypeBadge";
import { Btn } from "./FormFields";

// Genera el texto de preview corto según el tipo de registro.
function buildPreview(record) {
  if (record.type === "single")                          
    return record.ip ?? "—";
  if (record.type === "multi" || record.type === "round-trip")                                                     
    return (record.ips ?? []).join(", ");
  if (record.type === "weight")
    return (record.weighted_ips ?? []).map((w) => `${w.ip}(${w.weight})`).join(", ");
  if (record.type === "geo")
    return (record.geo_ips ?? []).map((g) => g.country).join(", ");
  return "—";
}

// Fila de registro DNS 
// expansión para ver JSON.

//   domain: nombre del dominio
//   record: objeto del registro (type, ip, ips...)
const RecordRow = ({ domain, record, onEdit, onDelete }) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="record-row">
      <div className="record-row-head" onClick={() => setOpen((prev) => !prev)}>
        <Icon
          name="chevronDown"
          size={14}
          style={{
            color: "#555",
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform 0.2s",
            flexShrink: 0,
          }}
        />
        <TypeBadge type={record.type} />
        <span className="record-row-domain">{domain}</span>
        <span className="record-row-preview">{buildPreview(record)}</span>

        <div className="record-row-actions" onClick={(e) => e.stopPropagation()}>
          <Btn variant="ghost" small onClick={onEdit}>
            <Icon name="edit" size={12} />
          </Btn>
          <Btn variant="danger" small onClick={onDelete}>
            <Icon name="trash" size={12} />
          </Btn>
        </div>
      </div>

      {open && (
        <div className="record-row-detail">
          <pre>{JSON.stringify(record, null, 2)}</pre>
        </div>
      )}
    </div>
  );
};

export default RecordRow;
