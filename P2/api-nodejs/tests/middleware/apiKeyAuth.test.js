/**
 * Pruebas unitarias para el middleware apiKeyAuth.
 * apikeyService se mockea para aislar el middleware de Firestore.
 */

jest.mock('../../src/config/firebase', () => ({ db: {} }));
jest.mock('../../src/services/apikeyService');

const { validateApiKey } = require('../../src/services/apikeyService');
const apiKeyAuth = require('../../src/middleware/apiKeyAuth');

function mockReqRes(apiKeyHeader, domain_id) {
  const req = {
    headers: { 'x-api-key': apiKeyHeader },
    params: { domain_id },
    body: {},
  };
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };
  const next = jest.fn();
  return { req, res, next };
}

beforeEach(() => jest.clearAllMocks());

test('pasa al siguiente middleware si la key es válida para el dominio', async () => {
  validateApiKey.mockResolvedValue({ id: 'key-1', domain_ids: ['apache-local'] });
  const { req, res, next } = mockReqRes('sk_apache_abc', 'apache-local');

  await apiKeyAuth(req, res, next);

  expect(next).toHaveBeenCalled();
  expect(req.apikey).toEqual({ key_id: 'key-1', domain_ids: ['apache-local'] });
});

test('responde 401 si falta el header x-api-key', async () => {
  const { req, res, next } = mockReqRes(undefined, 'apache-local');

  await apiKeyAuth(req, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test('responde 400 si no hay domain_id en params ni body', async () => {
  const req = { headers: { 'x-api-key': 'sk_abc' }, params: {}, body: {} };
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const next = jest.fn();

  await apiKeyAuth(req, res, next);

  expect(res.status).toHaveBeenCalledWith(400);
});

test('responde 401 si validateApiKey lanza error 401', async () => {
  const err = new Error('Invalid key'); err.status = 401;
  validateApiKey.mockRejectedValue(err);
  const { req, res, next } = mockReqRes('sk_bad', 'apache-local');

  await apiKeyAuth(req, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test('responde 403 si validateApiKey lanza error 403', async () => {
  const err = new Error('Not authorized for domain'); err.status = 403;
  validateApiKey.mockRejectedValue(err);
  const { req, res, next } = mockReqRes('sk_ok', 'otro-dominio');

  await apiKeyAuth(req, res, next);

  expect(res.status).toHaveBeenCalledWith(403);
});
