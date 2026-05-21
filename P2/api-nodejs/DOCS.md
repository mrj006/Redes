# REST API Node.js — Documentación

## 1. Descripción del componente

Esta API actúa como intermediario central entre tres partes del sistema:

- **UI (React/Vite):** administración de dominios, URLs, usuarios y API keys.
- **Cachés zonales (Rust):** validación de autenticación en tiempo real y consulta de configuración de dominios.
- **Firebase/Firestore:** toda la persistencia del sistema.

Se despliega en **Vercel** (serverless, deployments automáticos desde GitHub) y también puede ejecutarse localmente o en Kubernetes con Docker.

---

## 2. Stack y decisiones de diseño

| Tecnología | Rol | Justificación |
|---|---|---|
| **Express 4** | Framework HTTP | Simple, maduro, amplia documentación |
| **Firebase Admin SDK 12** | Acceso a Firestore | SDK oficial para Node.js; no requiere autenticación manual |
| **jsonwebtoken 9** | JWT para UI y cachés | Implementación estándar; secrets separados por contexto |
| **bcrypt 5** | Hash de passwords | Resistente a fuerza bruta por el factor de costo ajustable |
| **uuid 9** | IDs y valores de API keys | UUIDs v4 garantizan unicidad sin coordinación central |
| **express-validator 7** | Validación de body/params | Schemas legibles que también sirven como documentación |
| **dns (built-in Node.js)** | TXT lookup para verificación de dominio | Sin dependencias externas; `dns.promises.resolveTxt` es suficiente |
| **Jest 29 + supertest 6** | Pruebas unitarias e integración | Framework completo; mocking nativo sin librerías adicionales |

### Separación `app.js` / `server.js` / `api/index.js`

- `src/app.js` — factory de Express, sin `listen()`. Jest y Vercel lo importan sin abrir puertos.
- `server.js` — llama `app.listen()` para uso local y Docker.
- `api/index.js` — exporta la app como handler serverless de Vercel.

### Por qué dos JWT secrets

`JWT_SECRET` firma tokens de UI (8h). `JWT_CACHE_SECRET` firma tokens de sesión de caché (1h, con claim `type: "cache_session"`). Con secrets distintos, un token de caché no puede usarse en endpoints de administración y viceversa.

---

## 3. Modelo de datos (Firestore)

```
/domains/{domain_id}
  name:        "apache.local"       # hostname del dominio
  max_size_mb: 30                   # límite de caché en MB
  txt_record:  "proxycache-verify=abc123"  # para verificación de propiedad
  verified:    true

  /urls/{url_id}
    pattern:    "apache.local/*"    # patrón con soporte wildcard
    ttl_secs:   300                 # tiempo de vida en segundos
    policy:     "LRU"               # LRU | LFU | FIFO | MRU | Random
    extensions: ["html", "css", "js"]

/users/{username}
  username:      "admin"
  password_hash: "$2b$12$..."       # bcrypt, nunca texto plano
  active:        true
  domain_ids:    ["apache-local"]   # dominios a los que tiene acceso

/api_keys/{key_id}
  value:      "sk_apache-local_a1b2c3..."  # valor del header x-api-key
  active:     true
  domain_ids: ["apache-local"]
```

---

## 4. Flujo de autenticación

### 4a. JWT para la UI

```
UI                     Node.js API               Firestore
 |                         |                          |
 |-- POST /api/auth/login ->|                          |
 |   { username, password } |                          |
 |                         |-- getDoc /users/admin --->|
 |                         |<-- { password_hash } -----|
 |                         |  bcrypt.compare()         |
 |                         |  jwt.sign(JWT_SECRET, 8h) |
 |<-- 200 { token } --------|                          |
 |                         |                          |
 |-- GET /api/domains ------>|                          |
 |   Authorization: Bearer  | jwtAuth middleware        |
 |                         | jwt.verify(JWT_SECRET)    |
 |                         |-- listDocs /domains ------>|
 |<-- 200 [...] ------------|                          |
```

### 4b. API key para Zonal Caches

```
Zonal Cache            Node.js API               Firestore
     |                      |                          |
     |-- GET /api/cache/domains/:id/config             |
     |   x-api-key: sk_...  |                          |
     |                      | apiKeyAuth middleware     |
     |                      |-- queryDocs /api_keys --->|
     |                      |   where value == header   |
     |                      |<-- { active, domain_ids }--|
     |                      |  verifica active && domain |
     |                      |-- get domain + urls ------>|
     |<-- 200 { config } ----|                          |
```

### 4c. Sesión de caché (usuario/contraseña)

```
Zonal Cache            Node.js API               Firestore
     |                      |                          |
     |-- POST /api/cache/auth/login                     |
     |   { username, password, domain_id }              |
     |                      |  bcrypt.compare()         |
     |                      |  verifica domain_ids      |
     |                      |  jwt.sign(JWT_CACHE_SECRET, 1h)
     |<-- 200 { token } -----|                          |
     |                      |                          |
     |-- POST /api/cache/auth/validate                  |
     |   Authorization: Bearer <token>                  |
     |                      |  jwt.verify(JWT_CACHE_SECRET)
     |                      |  verifica type=="cache_session"
     |<-- 200 { valid: true }|                          |
```

---

## 5. Endpoints REST — Referencia completa

### Grupo A: UI (requieren `Authorization: Bearer <jwt>`)

#### Autenticación (pública)

| Método | Path | Body | Respuesta |
|---|---|---|---|
| `POST` | `/api/auth/register` | `{ username, password }` | `201 { username, active }` |
| `POST` | `/api/auth/login` | `{ username, password }` | `200 { token }` |
| `POST` | `/api/auth/logout` | — | `200 { message: "ok" }` |

#### Dominios

| Método | Path | Body | Respuesta |
|---|---|---|---|
| `GET` | `/api/domains` | — | `200 [{ domain_id, name, max_size_mb, verified, txt_record }]` |
| `POST` | `/api/domains` | `{ name, max_size_mb }` | `201 { domain_id, name, txt_record, verified: false }` |
| `GET` | `/api/domains/:id` | — | `200 { domain_id, name, max_size_mb, txt_record, verified }` |
| `PUT` | `/api/domains/:id` | `{ max_size_mb }` | `200 { domain_id, max_size_mb }` |
| `DELETE` | `/api/domains/:id` | — | `200 { message: "deleted" }` |
| `POST` | `/api/domains/:id/verify` | — | `200 { verified: true }` \| `400 { error }` |

#### URLs

| Método | Path | Body | Respuesta |
|---|---|---|---|
| `GET` | `/api/domains/:id/urls` | — | `200 [{ url_id, pattern, ttl_secs, policy, extensions }]` |
| `POST` | `/api/domains/:id/urls` | `{ pattern, ttl_secs, policy, extensions }` | `201 { url_id, ... }` |
| `GET` | `/api/domains/:id/urls/:url_id` | — | `200 { url_id, ... }` |
| `PUT` | `/api/domains/:id/urls/:url_id` | `{ pattern?, ttl_secs?, policy?, extensions? }` | `200 { url_id, ... }` |
| `DELETE` | `/api/domains/:id/urls/:url_id` | — | `200 { message: "deleted" }` |

> `policy` válidos: `LRU`, `LFU`, `FIFO`, `MRU`, `Random`

#### Usuarios

| Método | Path | Body | Respuesta |
|---|---|---|---|
| `GET` | `/api/users` | — | `200 [{ username, active, domain_ids }]` |
| `POST` | `/api/users` | `{ username, password, domain_ids? }` | `201 { username, active }` |
| `PUT` | `/api/users/:username` | `{ password?, active?, domain_ids? }` | `200 { username, ... }` |
| `DELETE` | `/api/users/:username` | — | `200 { message: "deleted" }` |

#### API Keys

| Método | Path | Body | Respuesta |
|---|---|---|---|
| `GET` | `/api/apikeys` | — | `200 [{ key_id, value_preview, active, domain_ids }]` |
| `POST` | `/api/apikeys` | `{ domain_ids }` | `201 { key_id, value, active, domain_ids }` |
| `DELETE` | `/api/apikeys/:key_id` | — | `200 { message: "deleted" }` |

> `value` completo solo en el POST de creación. En GET aparece truncado como `value_preview`.

---

### Grupo B: Zonal Caches

| Método | Path | Auth | Body | Respuesta |
|---|---|---|---|---|
| `POST` | `/api/cache/auth/apikey` | `x-api-key` | `{ domain_id }` | `200 { valid: true }` \| `401` |
| `POST` | `/api/cache/auth/login` | — | `{ username, password, domain_id }` | `200 { token, expires_at }` \| `401` |
| `POST` | `/api/cache/auth/validate` | `Authorization: Bearer` | `{ domain_id }` | `200 { valid: true }` \| `401` |
| `GET` | `/api/cache/domains/:domain_id/config` | `x-api-key` | — | `200 { domain_id, name, max_size_mb, urls: [...] }` |

---

## 6. Prerrequisitos para pruebas

### Herramientas necesarias

- Node.js >= 20
- `curl` o Postman
- Una cuenta de Firebase con un proyecto Firestore creado
- (Opcional para Docker) Docker Desktop

### Variables de entorno

Copiar `.env.example` a `.env` y completar:

```bash
cp .env.example .env
```

```env
PORT=3000
JWT_SECRET=<string aleatorio largo, mínimo 32 caracteres>
JWT_CACHE_SECRET=<string aleatorio largo, diferente al anterior>
JWT_EXPIRES_IN=8h
JWT_CACHE_EXPIRES_IN=1h

FIREBASE_PROJECT_ID=<id del proyecto Firebase>
FIREBASE_CLIENT_EMAIL=<client_email del serviceAccountKey.json>
FIREBASE_PRIVATE_KEY=<private_key del serviceAccountKey.json, con \\n en lugar de saltos de línea>
```

> **Cómo obtener las credenciales Firebase:** Consola Firebase → Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada. Abrir el JSON descargado y copiar `project_id`, `client_email` y `private_key`.

---

## 7. Cómo levantar el servidor

### Local (desarrollo)

```bash
npm install
node server.js
# Servidor disponible en http://localhost:3000
```

### Docker

```bash
docker build -t api-nodejs .
docker run --env-file .env -p 3000:3000 api-nodejs
```

### Docker Compose

```bash
docker compose up --build
```

### Vercel

El deploy se hace automáticamente al hacer push a la rama configurada en el proyecto de Vercel. Las variables de entorno deben configurarse en el dashboard de Vercel (Settings → Environment Variables).

---

## 8. Pruebas de endpoints con curl

En todos los ejemplos se asume que el servidor corre en `http://localhost:3000`.  
Reemplaza `<TOKEN>` con el JWT obtenido en `/api/auth/login` y `<API_KEY>` con el value de una API key creada.

---

### Autenticación

#### Registrar usuario

```bash
curl -s -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "password123"}'
```

Respuesta esperada:
```json
{"username": "admin", "active": true, "domain_ids": []}
```

Error — password corto:
```bash
curl -s -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "short"}'
# Respuesta: 400 { "errors": [...] }
```

#### Login

```bash
curl -s -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "password123"}'
```

Respuesta esperada:
```json
{"token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."}
```

Error — credenciales incorrectas:
```bash
curl -s -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "wrongpass"}'
# Respuesta: 401 { "error": "Invalid credentials" }
```

#### Logout

```bash
curl -s -X POST http://localhost:3000/api/auth/logout
# Respuesta: 200 { "message": "ok" }
```

---

### Dominios

#### Listar dominios

```bash
curl -s http://localhost:3000/api/domains \
  -H "Authorization: Bearer <TOKEN>"
```

Error — sin token:
```bash
curl -s http://localhost:3000/api/domains
# Respuesta: 401 { "error": "Missing or invalid Authorization header" }
```

#### Crear dominio

```bash
curl -s -X POST http://localhost:3000/api/domains \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"name": "apache.local", "max_size_mb": 30}'
```

Respuesta esperada:
```json
{
  "domain_id": "apache-local",
  "name": "apache.local",
  "max_size_mb": 30,
  "txt_record": "proxycache-verify=abc123def456",
  "verified": false
}
```

#### Obtener un dominio

```bash
curl -s http://localhost:3000/api/domains/apache-local \
  -H "Authorization: Bearer <TOKEN>"
```

#### Actualizar dominio

```bash
curl -s -X PUT http://localhost:3000/api/domains/apache-local \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"max_size_mb": 50}'
```

#### Verificar dominio (TXT record)

Antes de verificar, agregar el TXT record obtenido al crear el dominio en el DNS del dominio:

```
TXT proxycache-verify=abc123def456
```

Luego:

```bash
curl -s -X POST http://localhost:3000/api/domains/apache-local/verify \
  -H "Authorization: Bearer <TOKEN>"
# 200 { "verified": true }  si el TXT record existe en el DNS
# 400 { "error": "TXT record not found in DNS" }  si no está
```

#### Eliminar dominio

```bash
curl -s -X DELETE http://localhost:3000/api/domains/apache-local \
  -H "Authorization: Bearer <TOKEN>"
# Respuesta: 200 { "message": "deleted" }
```

---

### URLs

#### Crear URL en un dominio

```bash
curl -s -X POST http://localhost:3000/api/domains/apache-local/urls \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "pattern": "apache.local/*",
    "ttl_secs": 300,
    "policy": "LRU",
    "extensions": ["html", "css", "js"]
  }'
```

Error — policy inválida:
```bash
curl -s -X POST http://localhost:3000/api/domains/apache-local/urls \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"pattern": "*", "ttl_secs": 300, "policy": "INVALID", "extensions": ["html"]}'
# Respuesta: 400 { "errors": [...] }
```

#### Listar URLs

```bash
curl -s http://localhost:3000/api/domains/apache-local/urls \
  -H "Authorization: Bearer <TOKEN>"
```

#### Actualizar URL (parcial)

```bash
curl -s -X PUT http://localhost:3000/api/domains/apache-local/urls/<URL_ID> \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"ttl_secs": 600, "policy": "LFU"}'
```

#### Eliminar URL

```bash
curl -s -X DELETE http://localhost:3000/api/domains/apache-local/urls/<URL_ID> \
  -H "Authorization: Bearer <TOKEN>"
```

---

### Usuarios

#### Crear usuario

```bash
curl -s -X POST http://localhost:3000/api/users \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"username": "user1", "password": "securepass", "domain_ids": ["apache-local"]}'
```

#### Listar usuarios

```bash
curl -s http://localhost:3000/api/users \
  -H "Authorization: Bearer <TOKEN>"
```

#### Actualizar usuario (desactivar)

```bash
curl -s -X PUT http://localhost:3000/api/users/user1 \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"active": false}'
```

#### Eliminar usuario

```bash
curl -s -X DELETE http://localhost:3000/api/users/user1 \
  -H "Authorization: Bearer <TOKEN>"
```

---

### API Keys

#### Crear API key

```bash
curl -s -X POST http://localhost:3000/api/apikeys \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"domain_ids": ["apache-local"]}'
```

Respuesta esperada (guarda el `value`, solo se muestra aquí):
```json
{
  "key_id": "uuid-generado",
  "value": "sk_apache-loca_abcdef1234567890abcdef1234567890",
  "active": true,
  "domain_ids": ["apache-local"]
}
```

#### Listar API keys

```bash
curl -s http://localhost:3000/api/apikeys \
  -H "Authorization: Bearer <TOKEN>"
# value aparece como value_preview: "sk_apach..."
```

#### Eliminar (desactivar) API key

```bash
curl -s -X DELETE http://localhost:3000/api/apikeys/<KEY_ID> \
  -H "Authorization: Bearer <TOKEN>"
```

---

### Endpoints para Zonal Caches

#### Validar API key

```bash
curl -s -X POST http://localhost:3000/api/cache/auth/apikey \
  -H "x-api-key: <API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"domain_id": "apache-local"}'
# 200 { "valid": true, "domain_id": "apache-local" }

# Sin header x-api-key:
curl -s -X POST http://localhost:3000/api/cache/auth/apikey \
  -H "Content-Type: application/json" \
  -d '{"domain_id": "apache-local"}'
# 401 { "error": "Missing x-api-key header" }
```

#### Login de caché (obtener token de sesión)

```bash
curl -s -X POST http://localhost:3000/api/cache/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "user1", "password": "securepass", "domain_id": "apache-local"}'
# 200 { "token": "eyJ...", "expires_at": 1716000000 }

# Usuario sin acceso al dominio:
curl -s -X POST http://localhost:3000/api/cache/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "user1", "password": "securepass", "domain_id": "otro-dominio"}'
# 403 { "error": "User not authorized for this domain" }
```

#### Validar token de sesión de caché

```bash
curl -s -X POST http://localhost:3000/api/cache/auth/validate \
  -H "Authorization: Bearer <CACHE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"domain_id": "apache-local"}'
# 200 { "valid": true }

# Token expirado o inválido:
# 401 { "valid": false, "error": "Invalid or expired cache session token" }
```

#### Obtener configuración de dominio

```bash
curl -s http://localhost:3000/api/cache/domains/apache-local/config \
  -H "x-api-key: <API_KEY>"
```

Respuesta esperada:
```json
{
  "domain_id": "apache-local",
  "name": "apache.local",
  "max_size_mb": 30,
  "urls": [
    {
      "url_id": "uuid-1",
      "pattern": "apache.local/*",
      "ttl_secs": 300,
      "policy": "LRU",
      "extensions": ["html", "css", "js"]
    }
  ]
}
```

---

## 9. Pruebas unitarias con Jest

### Ejecutar todas las pruebas

```bash
npm test
```

### Ejecutar con reporte de cobertura

```bash
npm run test:coverage
# Genera el reporte en coverage/lcov-report/index.html
```

### Estructura de pruebas

```
tests/
├── services/
│   ├── domainService.test.js   # CRUD + verifyDomain (4 casos de TXT lookup)
│   ├── urlService.test.js      # CRUD + validación de policy
│   ├── userService.test.js     # CRUD + verifyCredentials (4 casos)
│   ├── apikeyService.test.js   # CRUD + validateApiKey (4 casos)
│   └── sessionService.test.js  # signUIToken, verifyUIToken, signCacheToken, verifyCacheToken
├── middleware/
│   ├── jwtAuth.test.js         # 4 casos: válido, sin header, formato incorrecto, token inválido
│   └── apiKeyAuth.test.js      # 5 casos: válido, sin header, sin domain_id, 401, 403
└── routes/
    ├── auth.test.js            # register, login, logout
    ├── domains.test.js         # CRUD + verify (happy path + errores)
    └── cache.test.js           # apikey, login, validate, config (happy path + errores)
```

### Estrategia de mocking

- **Servicios**: `jest.mock('../../src/services/firestore')` — Firestore nunca se contacta en pruebas.
- **bcrypt**: `jest.mock('bcrypt')` — evita el costo de tiempo de las rondas de hashing.
- **dns**: `jest.mock('dns', () => ({ promises: { resolveTxt: jest.fn() } }))` — simula respuestas DNS.
- **Firebase**: `jest.mock('../../src/config/firebase', () => ({ db: {} }))` — evita inicialización del SDK.
- **Rutas**: `verifyUIToken` se mockea para simular tokens válidos sin necesidad de un JWT real firmado.

### Interpretar la cobertura

Luego de `npm run test:coverage`, abrir `coverage/lcov-report/index.html` en un navegador. Las líneas en rojo no están cubiertas por pruebas. El objetivo mínimo es >80% de cobertura en `src/`.
