// src/config/firebase.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBOXTc8cU1HBCC1nOGYCQttSFfsYvJZqPs",
  authDomain: "wk20-4cbf8.firebaseapp.com",
  projectId: "wk20-4cbf8",
  storageBucket: "wk20-4cbf8.firebasestorage.app",
  messagingSenderId: "1046311792686",
  appId: "1:1046311792686:web:6e356ca02d34b8f600afbf"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);