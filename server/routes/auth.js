const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { run, get } = require('../db/database');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: { error: 'Слишком много попыток, попробуйте позже' }
});

function sign(user) {
  return jwt.sign({ id: user.id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES || '7d'
  });
}

function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, avatar: u.avatar, emoji: u.emoji, persona: u.persona };
}

router.post('/register', loginLimiter, async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: 'Заполните все поля' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Некорректный email' });
    if (password.length < 6) return res.status(400).json({ error: 'Пароль минимум 6 символов' });

    const existing = await get(`SELECT id FROM users WHERE email = ?`, [email.toLowerCase()]);
    if (existing) return res.status(409).json({ error: 'Email уже занят' });

    const hash = await bcrypt.hash(password, 10);
    const { lastID } = await run(
      `INSERT INTO users (name, email, password_hash, emoji, persona, created_at) VALUES (?,?,?,?,?,?)`,
      [name.trim(), email.toLowerCase(), hash, '👤', 'positive', Date.now()]
    );
    const user = await get(`SELECT * FROM users WHERE id = ?`, [lastID]);
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Заполните все поля' });
    const user = await get(`SELECT * FROM users WHERE email = ?`, [email.toLowerCase()]);
    if (!user) return res.status(401).json({ error: 'Неверный email или пароль' });
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Неверный email или пароль' });
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

router.get('/me', authMiddleware, async (req, res) => {
  const user = await get(`SELECT * FROM users WHERE id = ?`, [req.userId]);
  if (!user) return res.status(404).json({ error: 'Не найден' });
  res.json({ user: publicUser(user) });
});

router.patch('/me', authMiddleware, async (req, res) => {
  try {
    const { name, email, avatar, oldPassword, newPassword } = req.body || {};
    const user = await get(`SELECT * FROM users WHERE id = ?`, [req.userId]);
    if (!user) return res.status(404).json({ error: 'Не найден' });

    if (email && email.toLowerCase() !== user.email) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Некорректный email' });
      const taken = await get(`SELECT id FROM users WHERE email = ? AND id != ?`, [email.toLowerCase(), user.id]);
      if (taken) return res.status(409).json({ error: 'Email уже занят' });
    }

    let password_hash = user.password_hash;
    if (newPassword) {
      if (!oldPassword) return res.status(400).json({ error: 'Введите текущий пароль' });
      const ok = await bcrypt.compare(oldPassword, user.password_hash);
      if (!ok) return res.status(400).json({ error: 'Текущий пароль неверный' });
      if (newPassword.length < 6) return res.status(400).json({ error: 'Новый пароль минимум 6 символов' });
      password_hash = await bcrypt.hash(newPassword, 10);
    }

    await run(
      `UPDATE users SET name = ?, email = ?, avatar = ?, password_hash = ? WHERE id = ?`,
      [name?.trim() || user.name, (email || user.email).toLowerCase(), avatar !== undefined ? avatar : user.avatar, password_hash, user.id]
    );
    const updated = await get(`SELECT * FROM users WHERE id = ?`, [user.id]);
    res.json({ user: publicUser(updated) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;