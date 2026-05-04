import { useState, useCallback } from "react";

// Hook — maneja el estado de la notificación.
// Solo puede haber una notificación activa a la vez.
// Uso:
//   const { notification, notify, closeNotification } = useNotification();
//   notify("Registro creado")             → éxito
//   notify("Error al guardar", "error")   → error
export function useNotification() {
  const [notification, setNotification] = useState(null);

  const notify = useCallback((message, type = "success") => {
    setNotification({ message, type });
  }, []);

  const closeNotification = useCallback(() => {
    setNotification(null);
  }, []);

  return { notification, notify, closeNotification };
}

// Componente — ventana emergente centrada con overlay.
// Se cierra con el botón o haciendo clic fuera.
const Notification = ({ notification, onClose }) => {
  if (!notification) return null;

  return (
    <div className="notif-overlay" onClick={onClose}>
      <div className="notif-box" onClick={(e) => e.stopPropagation()}>
        <p className="notif-type">
          {notification.type === "error" ? "Error" : "Listo"}
        </p>
        <p className="notif-message">{notification.message}</p>
        <button className="notif-btn" onClick={onClose}>Cerrar</button>
      </div>
    </div>
  );
};

export default Notification;
