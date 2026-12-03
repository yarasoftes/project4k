// src/main.js
import { auth, db } from './config/firebase.js';
import { 
  createUserWithEmailAndPassword, 
  sendEmailVerification,
  signInWithEmailAndPassword,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// ==========================================
// 1. ФУНКЦИЯ РЕГИСТРАЦИИ
// ==========================================
async function registerUser(email, password) {
  try {
    // Создаем пользователя в Firebase
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;

    // Отправляем письмо для подтверждения почты
    await sendEmailVerification(user);
    
    console.log("Пользователь создан, письмо отправлено:", user.email);
    alert("Успех! Мы отправили ссылку для подтверждения на вашу почту. Проверьте входящие (и папку Спам).");
    
    return true;
  } catch (error) {
    console.error("Ошибка регистрации:", error.message);
    
    // Расшифровка частых ошибок Firebase для пользователя
    if (error.code === 'auth/email-already-in-use') {
      alert("Этот email уже зарегистрирован. Попробуйте войти.");
    } else if (error.code === 'auth/weak-password') {
      alert("Пароль слишком слабый. Минимум 6 символов.");
    } else {
      alert("Ошибка: " + error.message);
    }
    return false;
  }
}

// ==========================================
// 2. ФУНКЦИЯ ВХОДА
// ==========================================
async function loginUser(email, password) {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;

    // Проверяем, подтвердил ли он почту
    if (!user.emailVerified) {
      alert("Пожалуйста, подтвердите вашу почту! Мы отправили вам ссылку при регистрации.");
      // Можно разлогинить его обратно, чтобы не пускать без подтверждения
      // auth.signOut(); 
      return false;
    }

    console.log("Успешный вход:", user.email);
    return true;
  } catch (error) {
    console.error("Ошибка входа:", error.message);
    if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
      alert("Неверный email или пароль.");
    } else {
      alert("Ошибка: " + error.message);
    }
    return false;
  }
}

// ==========================================
// 3. СВЯЗКА С ИНТЕРФЕЙСОМ (HTML)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  console.log("main.js готов к работе с Firebase!");

  // --- Обработчик кнопки "Зарегистрироваться" ---
  const regBtn = document.querySelector('#register-form .btn-primary');
  if (regBtn) {
    regBtn.addEventListener('click', async (e) => {
      e.preventDefault(); // Отменяем перезагрузку формы
      
      const name = document.getElementById('reg-name').value.trim();
      const email = document.getElementById('reg-email').value.trim();
      const password = document.getElementById('reg-pass').value;

      if (!name || !email || !password) {
        alert("Пожалуйста, заполните имя, email и пароль.");
        return;
      }

      // Вызываем функцию регистрации
      const success = await registerUser(email, password);
      
      if (success) {
        // Если регистрация прошла успешно, можно очистить поля или переключить вкладку на "Вход"
        document.getElementById('login-email').value = email;
        document.getElementById('login-pass').value = password;
        // Переключаем вкладку на "Вход" (имитация клика)
        document.querySelector('.tab[data-tab="login"]').click();
      }
    });
  }

  // --- Обработчик кнопки "Войти" ---
  const loginBtn = document.querySelector('#login-form .btn-primary');
  if (loginBtn) {
    loginBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-pass').value;

      if (!email || !password) {
        alert("Заполните email и пароль.");
        return;
      }

      // Вызываем функцию входа
      const success = await loginUser(email, password);
      
      if (success) {
        // Тут мы потом вызовем функцию показа чата. 
        // Пока просто скроем экран входа и покажем чат (как в твоем старом коде)
        document.getElementById('auth-screen').style.display = 'none';
        document.getElementById('chat-screen').classList.add('active');
        console.log("Переход в чат выполнен!");
      }
    });
  }
});