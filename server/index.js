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

// JSON-файл для хранения данных
const DB_PATH = './wishlists.json';

// Читаем или создаём файл
function readDB() {
    if (!fs.existsSync(DB_PATH)) {
        fs.writeFileSync(DB_PATH, '[]');
        return [];
    }
    const data = fs.readFileSync(DB_PATH, 'utf8');
    return JSON.parse(data);
}

// Записываем в файл
function writeDB(data) {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

// Получить желания пользователя
app.get('/api/wishes', (req, res) => {
    const userId = req.query.user_id;
    if (!userId) return res.status(400).json({ error: 'user_id is required' });

    const wishes = readDB().filter(w => w.tg_user_id === parseInt(userId));
    res.json(wishes);
});

// Добавить желание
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

// Удалить желание
app.delete('/api/wishes/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const wishes = readDB().filter(w => w.id !== id);
    writeDB(wishes);
    res.json({ success: true });
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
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