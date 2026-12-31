import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  collection,
  addDoc,
  serverTimestamp,
  runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDzNn7DNl1ytsKKrZAXWzs7fuS0_hDBlXg",
  authDomain: "the-sarajevo-chronicles.firebaseapp.com",
  projectId: "the-sarajevo-chronicles",
  storageBucket: "the-sarajevo-chronicles.firebasestorage.app",
  messagingSenderId: "927142696731",
  appId: "1:927142696731:web:d2f802ecf6770d71f6a5be"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const USERS = {
  admin: "CFZjX7jv29VNKIzXec7cS9CHEZq1",
  witcher: "iiwV3eZ5lJQa8OjOGcS0MNlFuPr1",
  test: "26G9VbWoxfS9Ij5cr0AhH7ML2Cd2"
};

export {
  auth,
  db,
  USERS,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  collection,
   addDoc,
  serverTimestamp,
  runTransaction
};
