import { useState, useCallback } from "react";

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
