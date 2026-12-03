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
  getDoc,
  collection, 
  query, 
  where, 
  getDocs, 
  addDoc, 
  serverTimestamp, 
  onSnapshot,
  orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let currentUser = null;
let activeChatId = null;
let unsubscribeMessages = null;

// ==========================================
// 1. РЕГИСТРАЦИЯ
// ==========================================
async function registerUser(name, email, password) {
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    
    await setDoc(doc(db, "users", user.uid), {
      uid: user.uid,
      name: name,
      email: email,
      createdAt: serverTimestamp()
    });

    await sendEmailVerification(user);
    alert("Успех! Проверьте почту (и папку Спам) для подтверждения аккаунта.");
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
    
    // Проверяем, подтверждена ли почта
    if (!userCredential.user.emailVerified) {
      alert("Вы не подтвердили почту! Зайдите в свою почту и нажмите на ссылку в письме.");
      // Разлогиниваем его, чтобы он не сидел в аккаунте без подтверждения
      await signOut(auth);
      return false;
    }
    
    // Обновляем имя на экране
    const userDoc = await getDoc(doc(db, "users", userCredential.user.uid));
    if (userDoc.exists()) {
      document.getElementById('my-name').textContent = userDoc.data().name;
    }
    
    return true;
  } catch (error) {
    console.error("Ошибка входа:", error.message);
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
    const q = query(usersRef, where("email", "==", searchTerm.trim()));
    const querySnapshot = await getDocs(q);
    
    resultsBox.innerHTML = '';
    
    if (querySnapshot.empty) {
      resultsBox.innerHTML = '<div class="empty-state"><p>Никого не нашли (вводите точный email)</p></div>';
      return;
    }

    querySnapshot.forEach((doc) => {
      const userData = doc.data();
      if (userData.uid === currentUser.uid) return;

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
  const chatId = [currentUser.uid, otherUser.uid].sort().join("_");
  const chatRef = doc(db, "chats", chatId);
  
  await setDoc(chatRef, {
    participants: [currentUser.uid, otherUser.uid],
    participantsNames: [document.getElementById('my-name').textContent, otherUser.name],
    lastMessage: "Чат создан",
    updatedAt: serverTimestamp()
  }, { merge: true });

  closeModal('search-modal');
  openChatWindow(chatId, otherUser.name);
}

// ==========================================
// 5. ОКНО ЧАТА
// ==========================================
function openChatWindow(chatId, chatName) {
  activeChatId = chatId;
  
  document.getElementById('chat-header').style.display = 'flex';
  document.getElementById('input-row').style.display = 'flex';
  document.getElementById('chat-title').textContent = chatName;
  document.getElementById('messages').innerHTML = '';

  if (unsubscribeMessages) unsubscribeMessages();

  const messagesRef = collection(db, "chats", chatId, "messages");
  const q = query(messagesRef, orderBy("createdAt", "asc"));

  unsubscribeMessages = onSnapshot(q, (snapshot) => {
    const messagesBox = document.getElementById('messages');
    messagesBox.innerHTML = '';
    
    if (snapshot.empty) {
       messagesBox.innerHTML = '<div class="chat-empty"><p>Напишите первое сообщение 👋</p></div>';
       return;
    }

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
// 6. ОТПРАВКА СООБЩЕНИЙ
// ==========================================
async function sendMessage(text) {
  if (!text || !activeChatId) return;

  try {
    await addDoc(collection(db, "chats", activeChatId, "messages"), {
      text: text,
      senderId: currentUser.uid,
      createdAt: serverTimestamp()
    });

    await setDoc(doc(db, "chats", activeChatId), {
      lastMessage: text,
      updatedAt: serverTimestamp()
    }, { merge: true });

  } catch (error) {
    console.error("Ошибка отправки:", error);
  }
}

// ==========================================
// 7. ЛОГИКА ИНТЕРФЕЙСА
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  
  // ВАЖНО: Теперь мы НЕ пускаем в чат автоматически, если ты не нажал "Войти" в этой сессии
  // Но Firebase все равно восстанавливает сессию. Мы просто проверяем имя.
  onAuthStateChanged(auth, async (user) => {
    if (user && user.emailVerified) {
      currentUser = user;
      
      const userDoc = await getDoc(doc(db, "users", user.uid));
      if (userDoc.exists()) {
        document.getElementById('my-name').textContent = userDoc.data().name;
        document.getElementById('prof-name').value = userDoc.data().name;
        document.getElementById('prof-email').value = userDoc.data().email;
      }
      
      // Если пользователь уже был залогинен ранее, показываем чат
      // (если хочешь, чтобы всегда показывался экран входа при обновлении страницы - убери эти 2 строки)
      document.getElementById('auth-screen').style.display = 'none';
      document.getElementById('chat-screen').classList.add('active');
      
    } else {
      currentUser = null;
      document.getElementById('auth-screen').style.display = 'flex';
      document.getElementById('chat-screen').classList.remove('active');
    }
  });

  // Кнопка РЕГИСТРАЦИИ
  document.querySelector('#register-form .btn-primary').addEventListener('click', async (e) => {
    e.preventDefault();
    const name = document.getElementById('reg-name').value;
    const email = document.getElementById('reg-email').value;
    const pass = document.getElementById('reg-pass').value;
    if (name && email && pass) await registerUser(name, email, pass);
  });

  // Кнопка ВХОДА
  document.querySelector('#login-form .btn-primary').addEventListener('click', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const pass = document.getElementById('login-pass').value;
    if (email && pass) {
       const success = await loginUser(email, pass);
       if (success) {
         document.getElementById('auth-screen').style.display = 'none';
         document.getElementById('chat-screen').classList.add('active');
       }
    }
  });

  // Кнопка ПОИСКА (ЛУПА)
  document.getElementById('open-new-chat-btn').addEventListener('click', () => {
    document.getElementById('user-search').value = '';
    document.getElementById('user-results').innerHTML = '';
    document.getElementById('search-modal').classList.add('active');
  });

  // Ввод в поиске
  document.getElementById('user-search').addEventListener('input', (e) => {
    if (e.target.value.length > 3) {
      searchUsers(e.target.value);
    }
  });

  // Кнопка НАСТРОЕК (ШЕСТЕРЕНКА)
  document.getElementById('open-profile-btn').addEventListener('click', () => {
    document.getElementById('profile-modal').classList.add('active');
  });

  // Кнопка ГРУППЫ (заглушка)
  document.getElementById('open-new-group-btn').addEventListener('click', () => {
    alert("Создание групп скоро появится!");
  });

  // Отправка сообщения
  document.getElementById('send-btn').addEventListener('click', () => {
    const input = document.getElementById('msg-input');
    sendMessage(input.value);
    input.value = '';
  });

  document.getElementById('msg-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const input = document.getElementById('msg-input');
      sendMessage(input.value);
      input.value = '';
    }
  });

  // Кнопка ВЫХОДА
  document.getElementById('logout-btn').addEventListener('click', async () => {
    await signOut(auth);
    if (unsubscribeMessages) unsubscribeMessages();
    activeChatId = null;
    document.getElementById('auth-screen').style.display = 'flex';
    document.getElementById('chat-screen').classList.remove('active');
  });

  // Закрытие модалок
  document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.target.closest('.modal').classList.remove('active');
    });
  });

});

function closeModal(id) {
  document.getElementById(id).classList.remove('active');
}