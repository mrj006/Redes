/**
 * Entrada:  Variable de entorno PORT (default 3000)
 * Proceso:  Importa la app Express y llama app.listen() para uso local y Docker.
 *           Este archivo NO se usa en Vercel — Vercel usa api/index.js.
 * Salida:   Servidor HTTP escuchando en el puerto configurado
 */

const app = require('./src/app');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`API escuchando en http://localhost:${PORT}`);
});
