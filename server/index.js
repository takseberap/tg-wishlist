require('dotenv').config();
const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use((req, res, next) => {
    res.setHeader('ngrok-skip-browser-warning', 'true');
    next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Подключаем SQLite
const db = new sqlite3.Database('./wishlists.db', (err) => {
    if (err) console.error('DB error:', err.message);
    else console.log('Connected to SQLite');

    db.run(`CREATE TABLE IF NOT EXISTS wishes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tg_user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    link TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
});

// Получить желания пользователя
app.get('/api/wishes', (req, res) => {
    const userId = req.query.user_id;
    if (!userId) return res.status(400).json({ error: 'user_id is required' });

    db.all(
        `SELECT * FROM wishes WHERE tg_user_id = ? ORDER BY created_at DESC`,
        [userId],
        (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows);
        }
    );
});

// Добавить желание
app.post('/api/wishes', (req, res) => {
    const { user_id, title, link } = req.body;
    if (!user_id || !title) {
        return res.status(400).json({ error: 'user_id and title are required' });
    }

    db.run(
        `INSERT INTO wishes (tg_user_id, title, link) VALUES (?, ?, ?)`,
        [user_id, title, link || null],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID, user_id, title, link });
        }
    );
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});