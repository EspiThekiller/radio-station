require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const http    = require('http');
const { Server } = require('socket.io');

const app  = express();
const server = http.createServer(app);
const io   = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());

app.get('/health', (_, res) => res.json({ status: 'ok' }));
io.on('connection', (socket) => { console.log('WS client ->', socket.id); });

const port = process.env.PORT || 4000;
server.listen(port, () => console.log(`API on ${port}`));
