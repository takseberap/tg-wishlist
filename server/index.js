require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// JSON-хранилище
const DB_PATH = './wishlists.json';

function readDB() {
    if (!fs.existsSync(DB_PATH)) {
        fs.writeFileSync(DB_PATH, '[]');
        return [];
    }
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function writeDB(data) {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

// API endpoints
app.get('/api/wishes', (req, res) => {
    const userId = req.query.user_id;
    if (!userId) return res.status(400).json({ error: 'user_id is required' });

    const wishes = readDB().filter(w => w.tg_user_id === parseInt(userId));
    res.json(wishes);
});

app.post('/api/wishes', (req, res) => {
    const { user_id, title, link, category } = req.body;
    if (!user_id || !title) {
        return res.status(400).json({ error: 'user_id and title are required' });
    }

    const wishes = readDB();
    const newWish = {
        id: Date.now(),
        tg_user_id: parseInt(user_id),
        title,
        link: link || null,
        category: category || 'other',
        completed: false,
        created_at: new Date().toISOString()
    };
    wishes.push(newWish);
    writeDB(wishes);

    res.json(newWish);
});

app.delete('/api/wishes/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const wishes = readDB().filter(w => w.id !== id);
    writeDB(wishes);
    res.json({ success: true });
});

app.post('/api/wishes/:id/toggle', (req, res) => {
    const id = parseInt(req.params.id);
    const wishes = readDB();
    const wish = wishes.find(w => w.id === id);
    if (wish) {
        wish.completed = !wish.completed;
        writeDB(wishes);
        res.json(wish);
    } else {
        res.status(404).json({ error: 'Wish not found' });
    }
});

// Забронировать подарок (анонимно)
app.post('/api/wishes/:id/reserve', (req, res) => {
    const id = parseInt(req.params.id);
    const { user_id } = req.body;

    if (!user_id) return res.status(400).json({ error: 'user_id is required' });

    const wishes = readDB();
    const wish = wishes.find(w => w.id === id);

    if (!wish) return res.status(404).json({ error: 'Wish not found' });
    if (wish.tg_user_id === parseInt(user_id)) {
        return res.status(400).json({ error: 'Нельзя бронировать свой подарок' });
    }
    if (wish.reserved) {
        return res.status(400).json({ error: 'Уже забронировано' });
    }

    wish.reserved = true;
    wish.reserved_by = parseInt(user_id); // храним кто, но не показываем
    writeDB(wishes);

    res.json(wish);
});

// Снять бронь (только владелец вишлиста)
app.post('/api/wishes/:id/unreserve', (req, res) => {
    const id = parseInt(req.params.id);
    const { user_id } = req.body;

    if (!user_id) return res.status(400).json({ error: 'user_id is required' });

    const wishes = readDB();
    const wish = wishes.find(w => w.id === id);

    if (!wish) return res.status(404).json({ error: 'Wish not found' });
    if (wish.tg_user_id !== parseInt(user_id)) {
        return res.status(403).json({ error: 'Только владелец может снять бронь' });
    }

    wish.reserved = false;
    delete wish.reserved_by;
    writeDB(wishes);

    res.json(wish);
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});