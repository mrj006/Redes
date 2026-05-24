/**
 * Entrada:  Variables de entorno FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
 * Proceso:  Inicializa el SDK Admin de Firebase con las credenciales inyectadas por env.
 *           La clave privada requiere reemplazar \\n por \n porque los archivos .env
 *           no preservan saltos de línea literales en el valor del PEM.
 * Salida:   Instancia de Firestore lista para usar, exportada como `db`.
 */

const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY
        ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
        : undefined,
    }),
  });
}

const db = admin.firestore();

module.exports = { db };
