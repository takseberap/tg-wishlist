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

const DB_PATH = './wishlists.json';
const FRIENDS_PATH = './friends.json';
const USERS_PATH = './users.json';

function readJSON(path) {
  if (!fs.existsSync(path)) {
    fs.writeFileSync(path, '[]');
    return [];
  }
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function writeJSON(path, data) {
  fs.writeFileSync(path, JSON.stringify(data, null, 2));
}

function readWishes() { return readJSON(DB_PATH); }
function writeWishes(data) { writeJSON(DB_PATH, data); }
function readFriends() { return readJSON(FRIENDS_PATH); }
function writeFriends(data) { writeJSON(FRIENDS_PATH, data); }
function readUsers() { return readJSON(USERS_PATH); }
function writeUsers(data) { writeJSON(USERS_PATH, data); }

// Регистрация пользователя (вызывается при первом входе)
app.post('/api/users/register', (req, res) => {
  const { user_id, username } = req.body;
  if (!user_id) return res.status(400).json({ error: 'user_id required' });
  
  const users = readUsers();
  const existing = users.find(u => u.user_id === parseInt(user_id));
  
  if (existing) {
    // Обновляем username если изменился
    if (username && existing.username !== username) {
      existing.username = username;
      writeUsers(users);
    }
    return res.json(existing);
  }
  
  const newUser = {
    user_id: parseInt(user_id),
    username: username || null,
    registered_at: new Date().toISOString()
  };
  users.push(newUser);
  writeUsers(users);
  res.json(newUser);
});

// Поиск пользователя по username
app.get('/api/users/search', (req, res) => {
  const username = req.query.username;
  if (!username) return res.status(400).json({ error: 'username required' });
  
  const users = readUsers();
  const user = users.find(u => u.username && u.username.toLowerCase() === username.toLowerCase().replace('@', ''));
  
  if (user) {
    res.json({ found: true, user });
  } else {
    res.json({ found: false });
  }
});

// === API: Желания ===
app.get('/api/wishes', (req, res) => {
  const userId = req.query.user_id;
  if (!userId) return res.status(400).json({ error: 'user_id is required' });
  const wishes = readWishes().filter(w => w.tg_user_id === parseInt(userId));
  res.json(wishes);
});

app.post('/api/wishes', (req, res) => {
  const { user_id, title, link, category } = req.body;
  if (!user_id || !title) return res.status(400).json({ error: 'user_id and title are required' });
  const wishes = readWishes();
  const newWish = {
    id: Date.now(),
    tg_user_id: parseInt(user_id),
    title, link: link || null,
    category: category || 'other',
    completed: false, reserved: false,
    created_at: new Date().toISOString()
  };
  wishes.push(newWish);
  writeWishes(wishes);
  res.json(newWish);
});

app.delete('/api/wishes/:id', (req, res) => {
  const id = parseInt(req.params.id);
  writeWishes(readWishes().filter(w => w.id !== id));
  res.json({ success: true });
});

app.post('/api/wishes/:id/toggle', (req, res) => {
  const id = parseInt(req.params.id);
  const wishes = readWishes();
  const wish = wishes.find(w => w.id === id);
  if (wish) { wish.completed = !wish.completed; writeWishes(wishes); res.json(wish); }
  else res.status(404).json({ error: 'Not found' });
});

app.post('/api/wishes/:id/reserve', (req, res) => {
  const id = parseInt(req.params.id);
  const { user_id } = req.body;
  if (!user_id) return res.status(400).json({ error: 'user_id is required' });
  const wishes = readWishes();
  const wish = wishes.find(w => w.id === id);
  if (!wish) return res.status(404).json({ error: 'Not found' });
  if (wish.tg_user_id === parseInt(user_id)) return res.status(400).json({ error: 'Нельзя бронировать свой подарок' });
  if (wish.reserved) return res.status(400).json({ error: 'Уже забронировано' });
  wish.reserved = true;
  wish.reserved_by = parseInt(user_id);
  writeWishes(wishes);
  res.json(wish);
});

app.post('/api/wishes/:id/unreserve', (req, res) => {
  const id = parseInt(req.params.id);
  const { user_id } = req.body;
  if (!user_id) return res.status(400).json({ error: 'user_id is required' });
  const wishes = readWishes();
  const wish = wishes.find(w => w.id === id);
  if (!wish) return res.status(404).json({ error: 'Not found' });
  if (wish.tg_user_id !== parseInt(user_id)) return res.status(403).json({ error: 'Только владелец' });
  wish.reserved = false;
  delete wish.reserved_by;
  writeWishes(wishes);
  res.json(wish);
});

// === API: Друзья ===
app.get('/api/friends', (req, res) => {
  const userId = req.query.user_id;
  if (!userId) return res.status(400).json({ error: 'user_id is required' });
  const friends = readFriends().filter(f => f.user_id === parseInt(userId));
  const wishes = readWishes();
  const result = friends.map(f => {
    const count = wishes.filter(w => w.tg_user_id === f.friend_id).length;
    return { ...f, wishes_count: count };
  });
  res.json(result);
});

app.post('/api/friends', (req, res) => {
  const { user_id, friend_id, nickname } = req.body;
  if (!user_id || !friend_id) return res.status(400).json({ error: 'user_id and friend_id required' });
  const friends = readFriends();
  const uid = parseInt(user_id);
  const fid = parseInt(friend_id);
  if (uid === fid) return res.status(400).json({ error: 'Нельзя добавить себя' });
  if (friends.find(f => f.user_id === uid && f.friend_id === fid)) {
    return res.status(400).json({ error: 'Уже в друзьях' });
  }
  friends.push({
    user_id: uid,
    friend_id: fid,
    nickname: nickname || 'Друг',
    added_at: new Date().toISOString()
  });
  writeFriends(friends);
  res.json({ success: true });
});

app.delete('/api/friends/:friend_id', (req, res) => {
  const userId = req.query.user_id;
  const friendId = parseInt(req.params.friend_id);
  if (!userId) return res.status(400).json({ error: 'user_id required' });
  writeFriends(readFriends().filter(f => !(f.user_id === parseInt(userId) && f.friend_id === friendId)));
  res.json({ success: true });
});

app.listen(PORT, () => {
  console.log('Server running on http://localhost:' + PORT);
});