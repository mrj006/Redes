// mock-server.js

/*
Para pruebas locales
utilizar con:

    npm install express cors
    node mock-server.cjs

*/


const express = require('express')
const cors = require('cors')
const app = express()
app.use(cors())
app.use(express.json())

const TOKEN = 'mock_token_123'

app.post('/api/auth/login', (req, res) => res.json({ token: TOKEN }))
app.post('/api/auth/register', (req, res) => res.json({ username: req.body.username }))
app.post('/api/auth/logout', (req, res) => res.json({ message: 'ok' }))
app.get('/api/domains', (req, res) => res.json([]))
app.get('/api/users', (req, res) => res.json([]))
app.get('/api/apikeys', (req, res) => res.json([]))

app.listen(3000, () => console.log('Mock server en http://localhost:3000'))