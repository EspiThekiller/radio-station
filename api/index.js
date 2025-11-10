require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const axios = require('axios');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const sqlite = require('better-sqlite3');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());
app.use(express.static('public'));          // para la web pública

const dbFile = process.env.DB_FILE || 'radio.db';
const db = sqlite(dbFile);

// Crear tablas si no existen
db.exec(`
CREATE TABLE IF NOT EXISTS tracks(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT UNIQUE,
  title TEXT, artist TEXT, album TEXT,
  year INTEGER, genre TEXT, bpm REAL,
  key TEXT, energy REAL, danceability REAL,
  duration INTEGER, play_count INTEGER DEFAULT 0,
  last_played DATETIME, fingerprint TEXT
);
CREATE TABLE IF NOT EXISTS plays(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  track_id INTEGER,
  started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  listener_cnt INTEGER
);
CREATE TABLE IF NOT EXISTS config(
  key TEXT PRIMARY KEY,
  value TEXT
);
`);

// 1. Health-check
app.get('/health', (_, res) => res.json({ status: 'ok' }));

// 2. Escanejar música → delegamos en analyzer
app.post('/scan', async (_req, res) => {
  try {
    // analyzer está en la red docker con nombre "analyzer"
    const { data } = await axios.post('http://localhost:5000/scan');
    res.json(data);                 // data = {"msg":"Scan finished","code":0}
  } catch (e) {
    res.status(500).json({ error: e.message || 'Scanner unreachable' });
  }
});

// 3. Listado de temas
app.get('/tracks', (req, res) => {
  const rows = db.prepare('SELECT * FROM tracks ORDER BY artist, title').all();
  res.json(rows);
});

// 4. Top reproducidas
app.get('/top', (req, res) => {
  const days = req.query.days || 30;
  const rows = db.prepare(`
    SELECT t.*, COUNT(p.id) as plays
    FROM tracks t
    JOIN plays p ON p.track_id = t.id
    WHERE p.started_at >= datetime('now', '-'+?||' days')
    GROUP BY t.id ORDER BY plays DESC LIMIT 50`).all(days);
  res.json(rows);
});

// 5. Now playing (última)
app.get('/now', (req, res) => {
  const row = db.prepare(`
    SELECT t.*, p.started_at
    FROM plays p JOIN tracks t ON t.id = p.track_id
    ORDER BY p.started_at DESC LIMIT 1`).get();
  res.json(row || {});
});

// 6. WebSocket: emite now-playing y listeners
let listeners = 0;
io.on('connection', socket => {
  listeners++;
  io.emit('listeners', listeners);
  socket.on('disconnect', () => {
    listeners--;
    io.emit('listeners', listeners);
  });
});

// 7. Rotación simple (cambia a tu gusto)
function pickNext() {
  const row = db.prepare(`
    SELECT * FROM tracks
    WHERE play_count < 5
    ORDER BY RANDOM() LIMIT 1`).get();
  return row || db.prepare('SELECT * FROM tracks ORDER BY RANDOM() LIMIT 1').get();
}

// 8. Simula “start song” cada 30 s (luego lo sustituyas por ices/liquidsoap)
setInterval(() => {
  const track = pickNext();
  if (!track) return;
  db.prepare('UPDATE tracks SET play_count = play_count + 1, last_played = CURRENT_TIMESTAMP WHERE id = ?').run(track.id);
  db.prepare('INSERT INTO plays (track_id, listener_cnt) VALUES (?, ?)').run(track.id, listeners);
  io.emit('now', track);
}, 30000);

const port = process.env.PORT || 4000;
server.listen(port, () => console.log(`API & WS on :${port}`));
