// src/main.js
import { auth, db } from './config/firebase.js';
import { 
  createUserWithEmailAndPassword, 
  sendEmailVerification,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
  doc, 
  setDoc, 
  collection, 
  query, 
  where, 
  getDocs, 
  addDoc, 
  serverTimestamp, 
  onSnapshot,
  orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Глобальные переменные для текущего состояния
let currentUser = null;
let activeChatId = null;
let unsubscribeMessages = null; // Для отписки от прослушивания сообщений

// ==========================================
// 1. РЕГИСТРАЦИЯ (с сохранением в базу)
// ==========================================
async function registerUser(name, email, password) {
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    
    // Сохраняем профиль в Firestore
    await setDoc(doc(db, "users", user.uid), {
      uid: user.uid,
      name: name,
      email: email,
      createdAt: serverTimestamp()
    });

    await sendEmailVerification(user);
    alert("Успех! Проверьте почту для подтверждения.");
    return true;
  } catch (error) {
    console.error("Ошибка регистрации:", error.message);
    alert("Ошибка: " + error.message);
    return false;
  }
}

// ==========================================
// 2. ВХОД
// ==========================================
async function loginUser(email, password) {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    if (!userCredential.user.emailVerified) {
      alert("Подтвердите почту!");
      return false;
    }
    return true;
  } catch (error) {
    alert("Неверный email или пароль.");
    return false;
  }
}

// ==========================================
// 3. ПОИСК ЛЮДЕЙ
// ==========================================
async function searchUsers(searchTerm) {
  const resultsBox = document.getElementById('user-results');
  resultsBox.innerHTML = '<p style="text-align:center; padding:20px;">Ищем...</p>';
  
  try {
    const usersRef = collection(db, "users");
    // Ищем точное совпадение по email
    const q = query(usersRef, where("email", "==", searchTerm));
    const querySnapshot = await getDocs(q);
    
    resultsBox.innerHTML = '';
    
    if (querySnapshot.empty) {
      resultsBox.innerHTML = '<div class="empty-state"><p>Никого не нашли</p></div>';
      return;
    }

    querySnapshot.forEach((doc) => {
      const userData = doc.data();
      if (userData.uid === currentUser.uid) return; // Не показываем себя

      const div = document.createElement('div');
      div.className = 'user-result';
      div.innerHTML = `
        <div class="item-avatar">👤</div>
        <div class="info"><div class="name">${userData.name}</div><div class="email">${userData.email}</div></div>
        <button>Написать</button>
      `;
      
      div.querySelector('button').onclick = () => startChatWithUser(userData);
      resultsBox.appendChild(div);
    });
  } catch (error) {
    console.error("Ошибка поиска:", error);
    resultsBox.innerHTML = '<p style="color:red;">Ошибка поиска</p>';
  }
}

// ==========================================
// 4. СОЗДАНИЕ ЧАТА
// ==========================================
async function startChatWithUser(otherUser) {
  // Создаем уникальный ID чата из двух UID (сортируем, чтобы не было дублей)
  const chatId = [currentUser.uid, otherUser.uid].sort().join("_");
  
  const chatRef = doc(db, "chats", chatId);
  await setDoc(chatRef, {
    participants: [currentUser.uid, otherUser.uid],
    participantsNames: [currentUser.displayName || "Я", otherUser.name],
    lastMessage: "Чат создан",
    updatedAt: serverTimestamp()
  }, { merge: true }); // merge:true не перезапишет старые данные

  closeModal('search-modal');
  openChatWindow(chatId, otherUser.name);
}

// ==========================================
// 5. ОТКРЫТИЕ ОКНА ЧАТА И ЗАГРУЗКА СООБЩЕНИЙ
// ==========================================
function openChatWindow(chatId, chatName) {
  activeChatId = chatId;
  
  // Меняем интерфейс
  document.getElementById('chat-header').style.display = 'flex';
  document.getElementById('input-row').style.display = 'flex';
  document.getElementById('chat-title').textContent = chatName;
  document.getElementById('messages').innerHTML = '';

  // Отписываемся от старого чата, если было
  if (unsubscribeMessages) unsubscribeMessages();

  // Слушаем сообщения в реальном времени
  const messagesRef = collection(db, "chats", chatId, "messages");
  const q = query(messagesRef, orderBy("createdAt", "asc"));

  unsubscribeMessages = onSnapshot(q, (snapshot) => {
    const messagesBox = document.getElementById('messages');
    messagesBox.innerHTML = '';
    
    snapshot.forEach((doc) => {
      const msg = doc.data();
      const isMine = msg.senderId === currentUser.uid;
      
      const bubble = document.createElement('div');
      bubble.className = 'bubble ' + (isMine ? 'out' : 'in');
      bubble.textContent = msg.text;
      messagesBox.appendChild(bubble);
    });
    
    messagesBox.scrollTop = messagesBox.scrollHeight;
  });
}

// ==========================================
// 6. ОТПРАВКА СООБЩЕНИЯ
// ==========================================
async function sendMessage(text) {
  if (!text || !activeChatId) return;

  try {
    await addDoc(collection(db, "chats", activeChatId, "messages"), {
      text: text,
      senderId: currentUser.uid,
      createdAt: serverTimestamp()
    });

    // Обновляем последнее сообщение в самом чате (для списка чатов)
    await setDoc(doc(db, "chats", activeChatId), {
      lastMessage: text,
      updatedAt: serverTimestamp()
    }, { merge: true });

  } catch (error) {
    console.error("Ошибка отправки:", error);
  }
}

// ==========================================
// 7. СВЯЗКА С ИНТЕРФЕЙСОМ
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  
  // Проверяем, вошел ли пользователь (автоматически при загрузке)
  onAuthStateChanged(auth, (user) => {
    if (user) {
      currentUser = user;
      document.getElementById('auth-screen').style.display = 'none';
      document.getElementById('chat-screen').classList.add('active');
    } else {
      currentUser = null;
      document.getElementById('auth-screen').style.display = 'flex';
      document.getElementById('chat-screen').classList.remove('active');
    }
  });

  // Регистрация
  document.querySelector('#register-form .btn-primary').addEventListener('click', async (e) => {
    e.preventDefault();
    const name = document.getElementById('reg-name').value;
    const email = document.getElementById('reg-email').value;
    const pass = document.getElementById('reg-pass').value;
    if (name && email && pass) await registerUser(name, email, pass);
  });

  // Вход
  document.querySelector('#login-form .btn-primary').addEventListener('click', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const pass = document.getElementById('login-pass').value;
    if (email && pass) await loginUser(email, pass);
  });

  // Кнопка поиска (открывает модалку)
  document.getElementById('open-new-chat-btn').addEventListener('click', () => {
    document.getElementById('user-search').value = '';
    document.getElementById('user-results').innerHTML = '';
    document.querySelector('.modal#search-modal').classList.add('active');
  });

  // Поле поиска (при вводе)
  document.getElementById('user-search').addEventListener('input', (e) => {
    if (e.target.value.length > 3) { // Ищем только если ввели больше 3 символов
      searchUsers(e.target.value);
    }
  });

  // Отправка сообщения
  document.getElementById('send-btn').addEventListener('click', () => {
    const input = document.getElementById('msg-input');
    sendMessage(input.value);
    input.value = '';
  });

  // Отправка по Enter
  document.getElementById('msg-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const input = document.getElementById('msg-input');
      sendMessage(input.value);
      input.value = '';
    }
  });

  // Закрытие модалок (крестики)
  document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.target.closest('.modal').classList.remove('active');
    });
  });

  // Выход
  document.getElementById('logout-btn').addEventListener('click', async () => {
    await signOut(auth);
    if (unsubscribeMessages) unsubscribeMessages();
    activeChatId = null;
  });

});

// Вспомогательная функция для закрытия модалок
function closeModal(id) {
  document.getElementById(id).classList.remove('active');
}