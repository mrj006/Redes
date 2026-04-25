// Base URL — en Docker el proxy de nginx redirige /api al dns-api:8080.
// En desarrollo local, vite.config.js tiene el mismo proxy configurado.
// Si se quiere apuntar a otro servidor, se usa la variable de entorno VITE_API_URL.
const API_BASE = import.meta?.env?.VITE_API_URL ?? "";

const api = {
  get: (path) =>
    fetch(`${API_BASE}${path}`).then((r) => r.json()),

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

  del: (path) =>
    fetch(`${API_BASE}${path}`, { method: "DELETE" }).then((r) => r.json()),
};

export default api;
