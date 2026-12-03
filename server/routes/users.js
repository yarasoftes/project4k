const express = require('express');
const { all, get } = require('../db/database');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

router.get('/', authMiddleware, async (req, res) => {
  const q = (req.query.q || '').toString().toLowerCase().trim();
  let rows;
  if (q) {
    rows = await all(
      `SELECT id, name, email, avatar, emoji, persona FROM users
       WHERE id != ? AND (LOWER(name) LIKE ? OR LOWER(email) LIKE ?)
       ORDER BY name LIMIT 50`,
      [req.userId, `%${q}%`, `%${q}%`]
    );
  } else {
    rows = await all(
      `SELECT id, name, email, avatar, emoji, persona FROM users
       WHERE id != ? ORDER BY name LIMIT 50`,
      [req.userId]
    );
  }
  res.json({ users: rows });
});

router.get('/:id', authMiddleware, async (req, res) => {
  const u = await get(`SELECT id, name, email, avatar, emoji, persona FROM users WHERE id = ?`, [req.params.id]);
  if (!u) return res.status(404).json({ error: 'Не найден' });
  res.json({ user: u });
});

module.exports = router;