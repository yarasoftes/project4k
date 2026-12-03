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

// Глобальные переменные
let currentUser = null;
let activeChatId = null;
let unsubscribeMessages = null;
let unsubscribeChats = null; // Для отписки от списка чатов

// ==========================================
// 1. РЕГИСТРАЦИЯ
// ==========================================
async function registerUser(name, email, password) {
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    
    // Сохраняем юзера, сразу ставим статус false (пока не вошел)
    await setDoc(doc(db, "users", user.uid), {
      uid: user.uid,
      name: name,
      email: email,
      isOnline: false,
      lastSeen: serverTimestamp(),
      createdAt: serverTimestamp()
    });

    await sendEmailVerification(user);
    alert("Успех! Проверьте почту для подтверждения. Если письма нет - посмотрите в Спам.");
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
      alert("Вы не подтвердили почту! Зайдите в свою почту и нажмите на ссылку в письме.");
      await signOut(auth);
      return false;
    }
    return true;
  } catch (error) {
    console.error("Ошибка входа:", error.message);
    alert("Неверный email или пароль.");
    return false;
  }
}

// ==========================================
// 3. УПРАВЛЕНИЕ СТАТУСОМ (ONLINE/OFFLINE)
// ==========================================
function setupPresence(userId) {
  const userStatusRef = doc(db, "users", userId);

  // Этот код срабатывает, когда пользователь закрывает вкладку или теряет сеть
  // (Firebase делает это автоматически на своей стороне)
  import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js").then(({ onDisconnect }) => {
      onDisconnect(userStatusRef).set({
          isOnline: false,
          lastSeen: serverTimestamp()
      }).then(() => {
          console.log("Слушатель отключения установлен.");
      });
  });

  // Как только вошел - ставим статус "В сети"
  setDoc(userStatusRef, {
    isOnline: true,
    lastSeen: serverTimestamp()
  }, { merge: true });
}

// ==========================================
// 4. ЗАГРУЗКА СПИСКА ЧАТОВ (С реальным временем)
// ==========================================
function loadUserChats() {
  if (!currentUser) return;
  
  const chatList = document.getElementById('chat-list');
  chatList.innerHTML = '<li style="padding:20px; text-align:center; color:var(--muted);">Загрузка чатов...</li>';

  if (unsubscribeChats) unsubscribeChats();

  const chatsRef = collection(db, "chats");
  const q = query(chatsRef, where("participants", "array-contains", currentUser.uid));
  
  unsubscribeChats = onSnapshot(q, (snapshot) => {
    chatList.innerHTML = '';
    
    if (snapshot.empty) {
      chatList.innerHTML = '<li class="empty-state"><div class="icon">💬</div><p>Нет чатов</p><span>Найдите собеседника 🔍</span></li>';
      return;
    }

    const sortedDocs = snapshot.docs.sort((a, b) => {
      const timeA = a.data().updatedAt?.toMillis() || 0;
      const timeB = b.data().updatedAt?.toMillis() || 0;
      return timeB - timeA;
    });

    sortedDocs.forEach((doc) => {
      const chatData = doc.data();
      const chatId = doc.id;
      
      let chatName = "Чат";
      let otherUid = null;
      
      if (chatData.participants.length === 2) {
        otherUid = chatData.participants.find(id => id !== currentUser.uid);
        if (chatData.participantsNames) {
             const myName = document.getElementById('my-name').textContent;
             chatName = chatData.participantsNames.find(n => n !== myName) || "Собеседник";
        }
      }

      const li = document.createElement('li');
      li.className = 'chat-item';
      if (chatId === activeChatId) li.classList.add('active');
      
      // Слушаем статус собеседника в реальном времени, чтобы менять зеленую точку
      if (otherUid) {
        onSnapshot(doc(db, "users", otherUid), (userSnap) => {
          if (userSnap.exists()) {
             const isOnline = userSnap.data().isOnline;
             const dot = li.querySelector('.online-dot');
             if (dot) {
                 dot.style.display = isOnline ? 'block' : 'none';
             }
          }
        });
      }
      
      li.innerHTML = `
        <div class="item-avatar" style="position:relative;">
            👤
            <div class="online-dot" style="display:none; position:absolute; bottom:0; right:0; width:12px; height:12px; background:var(--green); border-radius:50%; border:2px solid #fff;"></div>
        </div>
        <div class="item-body">
          <div class="item-name">${chatName}</div>
          <div class="item-last">${chatData.lastMessage || 'Нет сообщений'}</div>
        </div>
      `;
      
      li.onclick = () => {
        document.querySelectorAll('.chat-item').forEach(el => el.classList.remove('active'));
        li.classList.add('active');
        openChatWindow(chatId, chatName, otherUid);
      };
      
      chatList.appendChild(li);
    });
  });
}

// ==========================================
// 5. ПОИСК ЛЮДЕЙ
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
    resultsBox.innerHTML = `<p style="color:red; font-size:12px;">Ошибка: ${error.message}</p>`;
  }
}

// ==========================================
// 6. СОЗДАНИЕ ЧАТА
// ==========================================
async function startChatWithUser(otherUser) {
  const chatId = [currentUser.uid, otherUser.uid].sort().join("_");
  const chatRef = doc(db, "chats", chatId);
  const myName = document.getElementById('my-name').textContent;

  await setDoc(chatRef, {
    participants: [currentUser.uid, otherUser.uid],
    participantsNames: [myName, otherUser.name],
    lastMessage: "Чат создан",
    updatedAt: serverTimestamp()
  }, { merge: true });

  closeModal('search-modal');
  openChatWindow(chatId, otherUser.name, otherUser.uid);
}

// ==========================================
// 7. ОКНО ЧАТА
// ==========================================
function openChatWindow(chatId, chatName, otherUid) {
  activeChatId = chatId;
  
  document.getElementById('chat-header').style.display = 'flex';
  document.getElementById('input-row').style.display = 'flex';
  document.getElementById('chat-title').textContent = chatName;
  document.getElementById('messages').innerHTML = '';

  // Обновляем статус в шапке чата
  if (otherUid) {
      onSnapshot(doc(db, "users", otherUid), (userSnap) => {
          if (userSnap.exists()) {
              const data = userSnap.data();
              const subtitle = document.getElementById('chat-subtitle');
              if (data.isOnline) {
                  subtitle.textContent = "В сети";
                  subtitle.style.color = "var(--green)";
              } else {
                  subtitle.textContent = "Не в сети";
                  subtitle.style.color = "var(--muted)";
              }
          }
      });
  }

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
// 8. ОТПРАВКА СООБЩЕНИЙ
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
// 9. ИНТЕРФЕЙС И СОБЫТИЯ
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  
  onAuthStateChanged(auth, async (user) => {
    if (user && user.emailVerified) {
      currentUser = user;
      
      // Включаем статус "В сети"
      setupPresence(user.uid);
      
      const userDoc = await getDoc(doc(db, "users", user.uid));
      if (userDoc.exists()) {
        document.getElementById('my-name').textContent = userDoc.data().name;
        document.getElementById('prof-name').value = userDoc.data().name;
        document.getElementById('prof-email').value = userDoc.data().email;
      }
      
      document.getElementById('auth-screen').style.display = 'none';
      document.getElementById('chat-screen').classList.add('active');
      
      loadUserChats();
      
    } else {
      currentUser = null;
      document.getElementById('auth-screen').style.display = 'flex';
      document.getElementById('chat-screen').classList.remove('active');
    }
  });

  // ... (Остальные обработчики кнопок остаются такими же, как в прошлом коде)
  document.querySelector('#register-form .btn-primary').addEventListener('click', async (e) => {
    e.preventDefault();
    const name = document.getElementById('reg-name').value;
    const email = document.getElementById('reg-email').value;
    const pass = document.getElementById('reg-pass').value;
    if (name && email && pass) await registerUser(name, email, pass);
  });

  document.querySelector('#login-form .btn-primary').addEventListener('click', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const pass = document.getElementById('login-pass').value;
    if (email && pass) await loginUser(email, pass);
  });

  document.getElementById('open-new-chat-btn').addEventListener('click', () => {
    document.getElementById('user-search').value = '';
    document.getElementById('user-results').innerHTML = '';
    document.getElementById('search-modal').classList.add('active');
  });

  document.getElementById('user-search').addEventListener('input', (e) => {
    if (e.target.value.length > 3) {
      searchUsers(e.target.value);
    }
  });

  document.getElementById('open-profile-btn').addEventListener('click', () => {
    document.getElementById('profile-modal').classList.add('active');
  });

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

  document.getElementById('logout-btn').addEventListener('click', async () => {
    // При выходе вручную ставим статус "не в сети"
    if (currentUser) {
        await setDoc(doc(db, "users", currentUser.uid), {
            isOnline: false,
            lastSeen: serverTimestamp()
        }, { merge: true });
    }
    await signOut(auth);
    if (unsubscribeMessages) unsubscribeMessages();
    if (unsubscribeChats) unsubscribeChats();
    activeChatId = null;
    document.getElementById('auth-screen').style.display = 'flex';
    document.getElementById('chat-screen').classList.remove('active');
  });

  document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.target.closest('.modal').classList.remove('active');
    });
  });

});

function closeModal(id) {
  document.getElementById(id).classList.remove('active');
}