const jwt = require('jsonwebtoken');
const { run, get, all } = require('../db/database');

module.exports = function initSocket(io) {
  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) return next(new Error('Нет токена'));
    try {
      const p = jwt.verify(token, process.env.JWT_SECRET);
      socket.userId = p.id;
      next();
    } catch (e) {
      next(new Error('Невалидный токен'));
    }
  });

  io.on('connection', async (socket) => {
    socket.join(`user:${socket.userId}`);

    // подписываем на все чаты пользователя
    const memberships = await all(`SELECT chat_id FROM chat_members WHERE user_id = ?`, [socket.userId]);
    for (const m of memberships) socket.join(`chat:${m.chat_id}`);

    socket.on('chat:join', async ({ chatId }, ack) => {
      const member = await get(
        `SELECT 1 FROM chat_members WHERE chat_id = ? AND user_id = ?`,
        [chatId, socket.userId]
      );
      if (!member) return ack && ack({ error: 'Нет доступа' });
      socket.join(`chat:${chatId}`);
      ack && ack({ ok: true });
    });

    socket.on('message:send', async (payload, ack) => {
      try {
        const { chatId, type = 'text', text = null, mediaUrl = null } = payload || {};
        if (!chatId) return ack && ack({ error: 'chatId обязателен' });

        const member = await get(
          `SELECT 1 FROM chat_members WHERE chat_id = ? AND user_id = ?`,
          [chatId, socket.userId]
        );
        if (!member) return ack && ack({ error: 'Нет доступа' });

        if (type === 'text' && (!text || !text.trim())) return ack && ack({ error: 'Пустое сообщение' });
        if (type !== 'text' && !mediaUrl) return ack && ack({ error: 'Нет mediaUrl' });

        const createdAt = Date.now();
        const { lastID } = await run(
          `INSERT INTO messages (chat_id, sender_id, type, text, media_url, created_at) VALUES (?,?,?,?,?,?)`,
          [chatId, socket.userId, type, text, mediaUrl, createdAt]
        );

        const msg = await get(
          `SELECT m.*, u.name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`,
          [lastID]
        );

        io.to(`chat:${chatId}`).emit('message:new', msg);

        // лёгкий «автоответ» от собеседника (демо)
        if (type === 'text') {
          setImmediate(() => maybeAutoReply(io, chatId, socket.userId, msg));
        }

        ack && ack({ ok: true, message: msg });
      } catch (e) {
        console.error('message:send', e);
        ack && ack({ error: 'Ошибка сервера' });
      }
    });
  });
};

async function maybeAutoReply(io, chatId, senderId, lastMsg) {
  try {
    const chat = await get(`SELECT * FROM chats WHERE id = ?`, [chatId]);
    if (!chat) return;
    const members = await all(
      `SELECT u.id, u.persona, u.name FROM chat_members m JOIN users u ON u.id = m.user_id WHERE m.chat_id = ?`,
      [chatId]
    );
    const others = members.filter(m => m.id !== senderId);
    if (others.length === 0) return;
    const responder = others[Math.floor(Math.random() * others.length)];

    const replies = {
      positive: ['Согласен! 👍', 'Круто! 🔥', 'Интересно, расскажи ещё'],
      emoji: ['Ого! 😍', 'Класс! ✨', 'Ахаха 😂'],
      business: ['Принято.', 'Зафиксировала.', 'Обсудим на созвоне.'],
      sarcastic: ['Ну-ну, интересно.', 'Ага, конечно.', 'Мда...'],
      official: ['Спасибо за сообщение!', 'Передали в команду.', 'Работаем над этим.']
    };
    const pool = replies[responder.persona] || replies.positive;
    const text = pool[Math.floor(Math.random() * pool.length)];

    await new Promise(r => setTimeout(r, 800 + Math.random() * 1200));

    const createdAt = Date.now();
    const { lastID } = await run(
      `INSERT INTO messages (chat_id, sender_id, type, text, media_url, created_at) VALUES (?,?,?,?,?,?)`,
      [chatId, responder.id, 'text', text, null, createdAt]
    );
    const msg = await get(
      `SELECT m.*, u.name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`,
      [lastID]
    );
    io.to(`chat:${chatId}`).emit('message:new', msg);
  } catch (e) {
    console.error('autoReply', e);
  }
}