require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const path = require('path');
const { Server } = require('socket.io');

const { init } = require('./db/database');
const authRoutes = require('./routes/auth');
const usersRoutes = require('./routes/users');
const { router: chatsRoutes } = require('./routes/chats');
const uploadRoutes = require('./routes/upload');
const initSocket = require('./socket/socket');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_ORIGIN || '*', methods: ['GET', 'POST'] }
});

app.use(cors({ origin: process.env.CLIENT_ORIGIN || '*' }));
app.use(express.json({ limit: '1mb' }));

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.get('/api/health', (req, res) => res.json({ ok: true, time: Date.now() }));
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/chats', chatsRoutes);
app.use('/api/upload', uploadRoutes);

// раздаём index.html (если положишь его в корень проекта)
app.use(express.static(path.join(__dirname, '..')));

// error handler
app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Файл слишком большой (макс 10 МБ)' });
  res.status(400).json({ error: err.message || 'Ошибка' });
});

initSocket(io);

const PORT = process.env.PORT || 3000;
init()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`✅ WK 2.0 backend: http://localhost:${PORT}`);
      console.log(`   Демо-логин: user@mail.ru / 123456 (создаётся автоматически? нет — см. ниже)`);
      console.log(`   Демо-пользователи: ivan@mail.ru / 123456 и т.д.`);
    });
  })
  .catch(e => {
    console.error('DB init failed', e);
    process.exit(1);
  });