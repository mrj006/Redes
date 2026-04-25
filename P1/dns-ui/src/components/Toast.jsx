import { useState, useCallback } from "react";
import Icon from "./Icon";

// Uso: const { toasts, add, remove } = useToast();
//      add("Registro creado")            → toast de éxito
//      add("Error al guardar", "error")  → toast de error
export function useToast() {
  const [toasts, setToasts] = useState([]);

  const add = useCallback((message, type = "success") => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    // Se elimina automáticamente después de 3.5 segundos
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  }, []);

  const remove = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, add, remove };
}

// Componente — renderiza la lista de toasts en la esquina superior derecha.
const Toast = ({ toasts, remove }) => (
  <div className="toast-container">
    {toasts.map((t) => (
      <div key={t.id} className={`toast ${t.type}`}>
        <Icon name={t.type === "error" ? "alert" : "check"} size={14} />
        <span className="toast-msg">{t.message}</span>
        <button className="toast-close" onClick={() => remove(t.id)}>
          <Icon name="x" size={12} />
        </button>
      </div>
    ))}
  </div>
);

export default Toast;
