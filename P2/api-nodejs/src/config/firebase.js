/**
 * Entrada:  Variables de entorno FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL,
 *           FIREBASE_PRIVATE_KEY, FIREBASE_STORAGE_BUCKET
 * Proceso:  Inicializa el SDK Admin de Firebase con las credenciales inyectadas por env.
 *           La clave privada requiere reemplazar \\n por \n porque los archivos .env
 *           no preservan saltos de línea literales en el valor del PEM.
 * Salida:   Instancias de Firestore (`db`) y Storage (`storageBucket`) listas para usar.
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
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
  });
}

const db = admin.firestore();
const storageBucket = admin.storage().bucket();

module.exports = { db, storageBucket };
