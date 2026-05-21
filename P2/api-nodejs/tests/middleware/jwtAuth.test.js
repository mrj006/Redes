/**
 * Pruebas unitarias para el middleware jwtAuth.
 * sessionService se mockea para aislar el middleware de jsonwebtoken.
 */

jest.mock('../../src/services/sessionService');

const { verifyUIToken } = require('../../src/services/sessionService');
const jwtAuth = require('../../src/middleware/jwtAuth');

function mockReqRes(authHeader) {
  const req = { headers: { authorization: authHeader } };
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };
  const next = jest.fn();
  return { req, res, next };
}

beforeEach(() => jest.clearAllMocks());

test('pasa al siguiente middleware si el token es válido', () => {
  verifyUIToken.mockReturnValue({ sub: 'admin' });
  const { req, res, next } = mockReqRes('Bearer valid-token');

  jwtAuth(req, res, next);

  expect(next).toHaveBeenCalled();
  expect(req.user).toEqual({ username: 'admin' });
  expect(res.status).not.toHaveBeenCalled();
});

test('responde 401 si falta el header Authorization', () => {
  const { req, res, next } = mockReqRes(undefined);

  jwtAuth(req, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test('responde 401 si el header no empieza con "Bearer "', () => {
  const { req, res, next } = mockReqRes('Basic dXNlcjpwYXNz');

  jwtAuth(req, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test('responde 401 si el token es inválido o expirado', () => {
  verifyUIToken.mockImplementation(() => { throw new Error('invalid'); });
  const { req, res, next } = mockReqRes('Bearer bad-token');

  jwtAuth(req, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});
