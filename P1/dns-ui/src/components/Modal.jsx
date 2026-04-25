import Icon from "./Icon";

// Modal genérico.
// Uso: <Modal title="Nuevo Registro" onClose={() => setOpen(false)}>
//        <MiFormulario />
//      </Modal>
const Modal = ({ title, onClose, children }) => (
  <div
    className="modal-overlay"
    onClick={(e) => e.target === e.currentTarget && onClose()}
  >
    <div className="modal-box">
      <div className="modal-header">
        <h3 className="modal-title">{title}</h3>
        <button className="btn btn-ghost small" onClick={onClose}>
          <Icon name="x" size={16} />
        </button>
      </div>
      <div className="modal-body">{children}</div>
    </div>
  </div>
);

export default Modal;
