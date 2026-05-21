/**
 * Pruebas de integración ligera para rutas /api/auth.
 * userService y sessionService se mockean; no hay Firestore ni Firebase real.
 */

process.env.JWT_SECRET = 'test-ui-secret-32chars-minimum!!';
process.env.JWT_CACHE_SECRET = 'test-cache-secret-32chars-min!!!';

jest.mock('../../src/services/userService');
jest.mock('../../src/services/sessionService');
jest.mock('../../src/config/firebase', () => ({ db: {} }));

const request = require('supertest');
const app = require('../../src/app');
const userService = require('../../src/services/userService');
const sessionService = require('../../src/services/sessionService');

beforeEach(() => jest.clearAllMocks());

describe('POST /api/auth/register', () => {
  test('201 con datos válidos', async () => {
    userService.createUser.mockResolvedValue({ username: 'newuser', active: true, domain_ids: [] });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ username: 'newuser', password: 'password123' });

    expect(res.status).toBe(201);
    expect(res.body.username).toBe('newuser');
  });

  test('400 si falta el username', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ password: 'password123' });
    expect(res.status).toBe(400);
  });

  test('400 si el password tiene menos de 8 caracteres', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ username: 'user', password: 'short' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/auth/login', () => {
  test('200 con token si las credenciales son correctas', async () => {
    userService.verifyCredentials.mockResolvedValue({ username: 'admin' });
    sessionService.signUIToken.mockReturnValue('mock-jwt-token');

    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBe('mock-jwt-token');
  });

  test('401 si las credenciales son incorrectas', async () => {
    const err = new Error('Invalid credentials'); err.status = 401;
    userService.verifyCredentials.mockRejectedValue(err);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'wrongpass' });

    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  test('200 siempre (stateless)', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('ok');
  });
});
