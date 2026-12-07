require('dotenv').config();
const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Подключаем SQLite (синхронный API)
const db = new Database('./wishlists.db');
db.pragma('journal_mode = WAL');

// Создаём таблицу, если не существует
db.exec(`CREATE TABLE IF NOT EXISTS wishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  link TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
)`);

// Получить желания пользователя
app.get('/api/wishes', (req, res) => {
  const userId = req.query.user_id;
  if (!userId) return res.status(400).json({ error: 'user_id is required' });
  
  const wishes = db.prepare(
    'SELECT * FROM wishes WHERE tg_user_id = ? ORDER BY created_at DESC'
  ).all(userId);
  
  res.json(wishes);
});

// Добавить желание
app.post('/api/wishes', (req, res) => {
  const { user_id, title, link } = req.body;
  if (!user_id || !title) {
    return res.status(400).json({ error: 'user_id and title are required' });
  }
  
  const stmt = db.prepare(
    'INSERT INTO wishes (tg_user_id, title, link) VALUES (?, ?, ?)'
  );
  const result = stmt.run(user_id, title, link || null);
  
  res.json({ id: result.lastInsertRowid, user_id, title, link });
});

// Удалить желание (добавим позже)
app.delete('/api/wishes/:id', (req, res) => {
  const id = req.params.id;
  db.prepare('DELETE FROM wishes WHERE id = ?').run(id);
  res.json({ success: true });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});