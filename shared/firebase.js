// Shared Firebase setup for the list pages (to-do, grocery list).
// The config below is not a secret: access is enforced by the Firestore security rules,
// which only let the approved Google accounts read or write.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, terminate, clearIndexedDbPersistence,
  collection, doc, getDoc, onSnapshot, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyC5cboQtAIZw_FyNPccAoyL7UcECDB3FPA',
  authDomain: 'puneeth-alaina.firebaseapp.com',
  projectId: 'puneeth-alaina',
  storageBucket: 'puneeth-alaina.firebasestorage.app',
  messagingSenderId: '430292943650',
  appId: '1:430292943650:web:b994169bb6b8135a049b7b'
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Keep a copy on the device so the list opens instantly and works with bad signal in a store.
let db, persistent = true;
try {
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch (e) {
  db = initializeFirestore(app, {});
  persistent = false;
}

// That on-device copy is shared by every account that signs in on this browser, so a
// different account could see the previous account's data for a moment before the
// database says no. Remember whose data is cached; wipe it when someone else signs in,
// and on sign-out.
const OWNER_KEY = 'fs.cacheOwner';
function getOwner() { try { return localStorage.getItem(OWNER_KEY); } catch (e) { return null; } }
function setOwner(v) {
  try { localStorage.setItem(OWNER_KEY, v); return localStorage.getItem(OWNER_KEY) === v; }
  catch (e) { return false; }
}
// Other open tabs of the site hold the copy open; ask them to let go, then reload them.
const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('fs-cache') : null;
if (tabs) tabs.onmessage = e => {
  if (e.data !== 'release') return;
  setState('loading');
  terminate(db).catch(() => {});
  setTimeout(() => location.reload(), 1500);
};
async function clearCache() {
  try { await terminate(db); } catch (e) { /* already stopped */ }
  for (let i = 0; i < 5; i++) {
    try { await clearIndexedDbPersistence(db); return true; }
    catch (e) {
      if (tabs && i === 0) tabs.postMessage('release');
      await new Promise(r => setTimeout(r, 250));
    }
  }
  return false;
}
export { db, collection, doc, getDoc, onSnapshot, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, serverTimestamp };

/*
  Sign-in gate. The page marks up these elements:
    [data-show="loading" | "out" | "in" | "denied"]  shown only in that state
    .js-signin, .js-signout (buttons), .who (filled with the signed-in email)
  and calls startGate({ onSignedIn(user), onSignedOut() }).
*/
function setState(s) { document.body.dataset.auth = s; }

export function denied() { setState('denied'); }

export function startGate({ onSignedIn, onSignedOut }) {
  setState('loading');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  async function signIn() {
    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      const code = e && e.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(auth, provider);
      } else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        alert('Sign-in didn’t work: ' + (e.message || code));
      }
    }
  }
  async function out() {
    await signOut(auth);
    if (!persistent) return;
    setState('loading');
    setOwner((await clearCache()) ? '' : 'unknown');
    location.reload();
  }
  document.querySelectorAll('.js-signin').forEach(b => b.addEventListener('click', signIn));
  document.querySelectorAll('.js-signout').forEach(b => b.addEventListener('click', out));

  onAuthStateChanged(auth, async user => {
    if (user) {
      if (persistent) {
        const owner = getOwner();
        if (owner === '') {
          setOwner(user.uid);                      // wiped at sign-out, nothing to clear
        } else if (owner !== user.uid && setOwner(user.uid)) {
          setState('loading');                     // may hold another account's data
          await clearCache();
          location.reload();
          return;
        }
      }
      document.querySelectorAll('.who').forEach(el => { el.textContent = user.email || ''; });
      setState('in');
      onSignedIn(user);
    } else {
      setState('out');
      if (onSignedOut) onSignedOut();
    }
  });
}

// True when a Firestore error means "this account isn't on the allowed list".
export function isDenied(err) { return !!err && err.code === 'permission-denied'; }
