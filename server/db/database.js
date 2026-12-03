const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
const DB_PATH = path.join(DB_DIR, 'wk2.db');

const db = new sqlite3.Database(DB_PATH);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

async function init() {
  await run(`PRAGMA foreign_keys = ON;`);

  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      avatar TEXT,
      emoji TEXT DEFAULT '👤',
      persona TEXT DEFAULT 'positive',
      created_at INTEGER NOT NULL
    );
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK(type IN ('private','group')),
      name TEXT,
      created_at INTEGER NOT NULL
    );
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS chat_members (
      chat_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      PRIMARY KEY (chat_id, user_id),
      FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      type TEXT NOT NULL DEFAULT 'text',
      text TEXT,
      media_url TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  await run(`CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, created_at);`);
  await run(`CREATE INDEX IF NOT EXISTS idx_members_user ON chat_members(user_id);`);

  // демо-пользователи
  const demo = [
    { name: 'Иван Петров',     email: 'ivan@mail.ru',   emoji: '👤', persona: 'positive' },
    { name: 'Мария Смирнова',  email: 'maria@mail.ru',  emoji: '👩', persona: 'emoji' },
    { name: 'Анна Козлова',    email: 'anna@mail.ru',   emoji: '👩‍💼', persona: 'business' },
    { name: 'Дмитрий Волков',  email: 'dmitry@mail.ru', emoji: '👨', persona: 'sarcastic' },
    { name: 'Команда WK',      email: 'team@wk.ru',     emoji: '👥', persona: 'official' },
  ];
  const bcrypt = require('bcryptjs');
  const hash = await bcrypt.hash('123456', 10);
  for (const u of demo) {
    const exists = await get(`SELECT id FROM users WHERE email = ?`, [u.email]);
    if (!exists) {
      await run(
        `INSERT INTO users (name, email, password_hash, emoji, persona, created_at) VALUES (?,?,?,?,?,?)`,
        [u.name, u.email, hash, u.emoji, u.persona, Date.now()]
      );
    }
  }
}

module.exports = { db, run, get, all, init };