/**
 * Entrada:  Request/Response de Vercel (compatible con http.IncomingMessage / http.ServerResponse)
 * Proceso:  Exporta la app Express como handler serverless de Vercel.
 *           Vercel detecta automáticamente un export de Express y lo adapta al runtime serverless.
 * Salida:   Handler invocable por el runtime de Vercel Functions
 */

const app = require('../src/app');

module.exports = app;
