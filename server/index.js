require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Подключение к PostgreSQL
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// Создаём таблицы при запуске
pool.on('connect', () => {
  console.log('Connected to PostgreSQL');
});

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY,
      username VARCHAR(255),
      registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS wishes (
      id SERIAL PRIMARY KEY,
      tg_user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      link TEXT,
      category VARCHAR(50) DEFAULT 'other',
      completed BOOLEAN DEFAULT FALSE,
      reserved BOOLEAN DEFAULT FALSE,
      reserved_by INTEGER,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS friends (
      user_id INTEGER NOT NULL,
      friend_id INTEGER NOT NULL,
      nickname VARCHAR(255) NOT NULL,
      added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, friend_id)
    );
  `);
  console.log('Database tables created');
}

initDB().catch(err => console.error('DB init error:', err));

// === API: Пользователи ===
app.post('/api/users/register', async (req, res) => {
  const { user_id, username } = req.body;
  if (!user_id) return res.status(400).json({ error: 'user_id required' });
  
  try {
    const result = await pool.query(
      'INSERT INTO users (user_id, username) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET username = $2 RETURNING *',
      [user_id, username]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/users/search', async (req, res) => {
  const username = req.query.username;
  if (!username) return res.status(400).json({ error: 'username required' });
  
  try {
    const result = await pool.query(
      'SELECT * FROM users WHERE LOWER(username) = LOWER($1)',
      [username.replace('@', '')]
    );
    if (result.rows.length > 0) {
      res.json({ found: true, user: result.rows[0] });
    } else {
      res.json({ found: false });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === API: Желания ===
app.get('/api/wishes', async (req, res) => {
  const userId = req.query.user_id;
  if (!userId) return res.status(400).json({ error: 'user_id is required' });
  
  try {
    const result = await pool.query(
      'SELECT * FROM wishes WHERE tg_user_id = $1 ORDER BY created_at DESC',
      [userId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/wishes', async (req, res) => {
  const { user_id, title, link, category } = req.body;
  if (!user_id || !title) return res.status(400).json({ error: 'user_id and title are required' });
  
  try {
    const result = await pool.query(
      'INSERT INTO wishes (tg_user_id, title, link, category) VALUES ($1, $2, $3, $4) RETURNING *',
      [user_id, title, link, category || 'other']
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/wishes/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  try {
    await pool.query('DELETE FROM wishes WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/wishes/:id/toggle', async (req, res) => {
  const id = parseInt(req.params.id);
  try {
    const result = await pool.query(
      'UPDATE wishes SET completed = NOT completed WHERE id = $1 RETURNING *',
      [id]
    );
    if (result.rows.length > 0) res.json(result.rows[0]);
    else res.status(404).json({ error: 'Not found' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/wishes/:id/reserve', async (req, res) => {
  const id = parseInt(req.params.id);
  const { user_id } = req.body;
  if (!user_id) return res.status(400).json({ error: 'user_id is required' });
  
  try {
    const wish = await pool.query('SELECT * FROM wishes WHERE id = $1', [id]);
    if (wish.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    if (wish.rows[0].tg_user_id === parseInt(user_id)) return res.status(400).json({ error: 'Нельзя бронировать свой подарок' });
    if (wish.rows[0].reserved) return res.status(400).json({ error: 'Уже забронировано' });
    
    const result = await pool.query(
      'UPDATE wishes SET reserved = TRUE, reserved_by = $1 WHERE id = $2 RETURNING *',
      [user_id, id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/wishes/:id/unreserve', async (req, res) => {
  const id = parseInt(req.params.id);
  const { user_id } = req.body;
  if (!user_id) return res.status(400).json({ error: 'user_id is required' });
  
  try {
    const wish = await pool.query('SELECT * FROM wishes WHERE id = $1', [id]);
    if (wish.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    if (wish.rows[0].tg_user_id !== parseInt(user_id)) return res.status(403).json({ error: 'Только владелец' });
    
    const result = await pool.query(
      'UPDATE wishes SET reserved = FALSE, reserved_by = NULL WHERE id = $1 RETURNING *',
      [id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === API: Друзья ===
app.get('/api/friends', async (req, res) => {
  const userId = req.query.user_id;
  if (!userId) return res.status(400).json({ error: 'user_id is required' });
  
  try {
    const friends = await pool.query(
      'SELECT * FROM friends WHERE user_id = $1',
      [userId]
    );
    const wishes = await pool.query('SELECT tg_user_id, COUNT(*) as count FROM wishes GROUP BY tg_user_id');
    const wishesMap = {};
    wishes.rows.forEach(w => { wishesMap[w.tg_user_id] = parseInt(w.count); });
    
    const result = friends.rows.map(f => ({
      ...f,
      wishes_count: wishesMap[f.friend_id] || 0
    }));
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/friends', async (req, res) => {
  const { user_id, friend_id, nickname } = req.body;
  if (!user_id || !friend_id) return res.status(400).json({ error: 'user_id and friend_id required' });
  
  try {
    const uid = parseInt(user_id);
    const fid = parseInt(friend_id);
    if (uid === fid) return res.status(400).json({ error: 'Нельзя добавить себя' });
    
    const existing = await pool.query(
      'SELECT * FROM friends WHERE user_id = $1 AND friend_id = $2',
      [uid, fid]
    );
    if (existing.rows.length > 0) return res.status(400).json({ error: 'Уже в друзьях' });
    
    const result = await pool.query(
      'INSERT INTO friends (user_id, friend_id, nickname) VALUES ($1, $2, $3) RETURNING *',
      [uid, fid, nickname || 'Друг']
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/friends/:friend_id', async (req, res) => {
  const userId = req.query.user_id;
  const friendId = parseInt(req.params.friend_id);
  if (!userId) return res.status(400).json({ error: 'user_id required' });
  
  try {
    await pool.query(
      'DELETE FROM friends WHERE user_id = $1 AND friend_id = $2',
      [userId, friendId]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log('Server running on http://localhost:' + PORT);
});