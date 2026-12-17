// Private weekends: a plan that only Puneeth's two accounts can open.
// See README: Private weekends.
//
// These are kept out of Firestore on purpose: the "weekends" collection is readable by every approved
// account and the hub lists everything in it. Instead the plan ships as an AES-GCM-encrypted
// plan.enc.json beside the page, and its key exists only in Puneeth's link (#k=…). The first open of
// that link on a device, signed in as one of his accounts, keeps the key in that browser's storage, so
// after that the page (and its entry on the Weekends list) opens with sign-in alone on that device.
// Anyone else who signs in is turned away, and without the key the file can't be read anyway.
import { auth, startGate, denied } from '/shared/firebase.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { mount, rangeLabel } from '/weekends/private-view.js';

const OWNERS = ['puneeth.uttla@gmail.com', 'kiwiluver75@gmail.com'];
const STORE = 'pw.keys';   // { [weekend id]: { k, start, end, title } }

const isOwner = user => !!(user && user.email && user.emailVerified !== false && OWNERS.includes(user.email.toLowerCase()));
function readStore() { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { return {}; } }
function writeStore(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) { /* private mode: link needed each time */ } }

function b64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
async function decrypt(keyStr) {
  const res = await fetch('plan.enc.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('missing');
  const { iv, ct } = await res.json();
  const key = await crypto.subtle.importKey('raw', b64(keyStr), 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(iv) }, key, b64(ct));
  return JSON.parse(new TextDecoder().decode(plain));
}

function say(app, head, text) {
  const wrap = document.createElement('div'); wrap.className = 'wrap top';
  const back = document.createElement('a'); back.className = 'back'; back.href = '/weekends/'; back.textContent = '← Weekends';
  const h1 = document.createElement('h1'); h1.textContent = head; h1.style.fontSize = 'clamp(36px,9vw,56px)';
  const p = document.createElement('p'); p.className = 'summary'; p.textContent = text;
  wrap.append(back, h1, p); app.replaceChildren(wrap);
}

/* One private weekend page. */
export function bootPrivate(id) {
  const app = document.getElementById('app');
  // Take the key out of the address right away (before sign-in, which can reload the page) and keep it
  // for this tab only until the plan opens.
  const m = location.hash.match(/[#&]k=([\w-]+)/);
  if (m) { try { sessionStorage.setItem('pw.link.' + id, m[1]); } catch (e) { /* keep in memory */ } history.replaceState(null, '', location.pathname + location.search); }
  let linkKey = m ? m[1] : null;
  try { linkKey = linkKey || sessionStorage.getItem('pw.link.' + id); } catch (e) { /* none */ }
  let started = false;

  startGate({
    async onSignedIn(user) {
      if (!isOwner(user)) { try { sessionStorage.removeItem('pw.link.' + id); } catch (e) { /* fine */ } denied(); return; }
      if (started) return; started = true;
      const store = readStore(), saved = store[id] && store[id].k;
      // A fresh link wins over a key saved earlier (the plan may have been re-made with a new link).
      const keys = [...new Set([linkKey, saved].filter(Boolean))];
      if (!keys.length) { say(app, 'Not on this device yet', 'Open this page once with its link, signed in, and it will open here from then on.'); return; }
      say(app, 'Opening…', '');
      let plan = null, used = null;
      for (const k of keys) {
        try { plan = await decrypt(k); used = k; break; }
        catch (e) { if (e && e.message === 'missing') { say(app, 'Not found', 'This page’s plan file is missing.'); return; } }
      }
      if (!plan) {
        if (saved) { delete store[id]; writeStore(store); }
        try { sessionStorage.removeItem('pw.link.' + id); } catch (e) { /* fine */ }
        say(app, 'Can’t open this', 'That link doesn’t match this page.'); return;
      }
      store[id] = { k: used, start: plan.start, end: plan.end || plan.start, title: plan.title || '' };
      writeStore(store);
      try { sessionStorage.removeItem('pw.link.' + id); } catch (e) { /* fine */ }
      mount(app, id, plan);
    },
    onSignedOut() { started = false; app.replaceChildren(); }
  });
}

/* On the Weekends list: show this device's private weekends, only to Puneeth's accounts. */
export function listPrivate() {
  const box = document.getElementById('mine');
  if (!box) return;
  onAuthStateChanged(auth, user => {
    box.replaceChildren();
    if (!isOwner(user)) return;
    const store = readStore();
    const ids = Object.keys(store).filter(k => store[k] && store[k].start).sort((a, b) => store[a].start < store[b].start ? -1 : 1);
    if (!ids.length) return;
    const t = new Date(), today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const ul = document.createElement('ul'); ul.className = 'wlist mine';
    ids.forEach(id => {
      const w = store[id];
      const past = (w.end || w.start) < today;
      const a = document.createElement('a'); a.href = `/weekends/${encodeURIComponent(id)}/`;
      const dt = document.createElement('span'); dt.className = 'dt'; dt.textContent = rangeLabel(w.start, w.end);
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = w.title || 'Weekend';
      const sb = document.createElement('span'); sb.className = 'sb';
      const tag = document.createElement('span'); tag.className = 'tag private'; tag.textContent = 'Just you';
      const note = document.createElement('span'); note.textContent = past ? 'Past · only you can open it' : 'Only you can open it';
      sb.append(tag, note); a.append(dt, nm, sb);
      const li = document.createElement('li'); li.append(a); ul.append(li);
    });
    box.append(ul);
  });
}
