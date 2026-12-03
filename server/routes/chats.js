const express = require('express');
const { all, get, run } = require('../db/database');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

async function userInChat(chatId, userId) {
  const row = await get(`SELECT 1 FROM chat_members WHERE chat_id = ? AND user_id = ?`, [chatId, userId]);
  return !!row;
}

router.get('/', authMiddleware, async (req, res) => {
  const chats = await all(
    `SELECT c.id, c.type, c.name, c.created_at FROM chats c
     JOIN chat_members m ON m.chat_id = c.id
     WHERE m.user_id = ? ORDER BY c.created_at DESC`,
    [req.userId]
  );

  const result = [];
  for (const c of chats) {
    const members = await all(
      `SELECT u.id, u.name, u.email, u.avatar, u.emoji FROM users u
       JOIN chat_members m ON m.user_id = u.id WHERE m.chat_id = ?`,
      [c.id]
    );
    const last = await get(
      `SELECT id, sender_id, type, text, media_url, created_at FROM messages
       WHERE chat_id = ? ORDER BY id DESC LIMIT 1`,
      [c.id]
    );
    result.push({ ...c, members, lastMessage: last || null });
  }
  res.json({ chats: result });
});

router.post('/private', authMiddleware, async (req, res) => {
  try {
    const { userId } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId обязателен' });
    if (Number(userId) === Number(req.userId)) return res.status(400).json({ error: 'Нельзя создать чат с собой' });
    const other = await get(`SELECT id FROM users WHERE id = ?`, [userId]);
    if (!other) return res.status(404).json({ error: 'Пользователь не найден' });

    // ищем существующий приватный чат с этими двумя
    const existing = await get(
      `SELECT c.id FROM chats c
       JOIN chat_members a ON a.chat_id = c.id AND a.user_id = ?
       JOIN chat_members b ON b.chat_id = c.id AND b.user_id = ?
       WHERE c.type = 'private' LIMIT 1`,
      [req.userId, userId]
    );
    if (existing) return res.json({ chatId: existing.id });

    const { lastID } = await run(
      `INSERT INTO chats (type, name, created_at) VALUES ('private', NULL, ?)`,
      [Date.now()]
    );
    await run(`INSERT INTO chat_members (chat_id, user_id) VALUES (?,?), (?,?)`,
      [lastID, req.userId, lastID, userId]);
    res.json({ chatId: lastID });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

router.post('/group', authMiddleware, async (req, res) => {
  try {
    const { name, memberIds } = req.body || {};
    if (!name || !Array.isArray(memberIds) || memberIds.length === 0) {
      return res.status(400).json({ error: 'Нужно название и хотя бы один участник' });
    }
    const ids = [...new Set(memberIds.map(Number).filter(Boolean))];
    if (ids.includes(Number(req.userId))) {
      // уже добавим себя отдельно
    }
    const { lastID } = await run(
      `INSERT INTO chats (type, name, created_at) VALUES ('group', ?, ?)`,
      [name.trim(), Date.now()]
    );
    const allIds = [...new Set([Number(req.userId), ...ids])];
    for (const uid of allIds) {
      await run(`INSERT OR IGNORE INTO chat_members (chat_id, user_id) VALUES (?,?)`, [lastID, uid]);
    }
    res.json({ chatId: lastID });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

router.get('/:id/messages', authMiddleware, async (req, res) => {
  try {
    const chatId = Number(req.params.id);
    if (!(await userInChat(chatId, req.userId))) return res.status(403).json({ error: 'Нет доступа' });
    const limit = Math.min(Number(req.query.limit) || 100, 200);
    const rows = await all(
      `SELECT m.id, m.chat_id, m.sender_id, m.type, m.text, m.media_url, m.created_at,
              u.name AS sender_name
       FROM messages m JOIN users u ON u.id = m.sender_id
       WHERE m.chat_id = ? ORDER BY m.id ASC LIMIT ?`,
      [chatId, limit]
    );
    res.json({ messages: rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = { router, userInChat };