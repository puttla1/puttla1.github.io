// A locked page: the folder holds a small sign-in shell (index.html) and the real page as an
// encrypted page.enc.json. After Google sign-in this reads the site's private key from Firestore
// (only the approved accounts can), decrypts the page and shows it in place of the shell.
//
// One-time setup: the private key first travels in a link ending #k=…; the first signed-in open with
// that link saves it to Firestore. After that every locked page opens with sign-in alone.
import { app, db, doc, setDoc, serverTimestamp, startGate, denied, isDenied } from '/shared/firebase.js';
// getDoc comes straight from the SDK (same version as firebase.js) so a browser holding an older cached
// copy of firebase.js, from before it exported getDoc, still loads this page.
import { getDoc } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import { unlockPage } from '/shared/page-crypto.js';

// Lives beside the weekend plans because that collection is already limited to the approved accounts.
const KEY_DOC = ['weekends', 'page-keys'];
const DIRECT_TIMEOUT_MS = 10000;  // give up on the direct read and use the regular client after this
const SLOW_MS = 8000;             // show "still opening" and a Try again button after this

// Reads the key with one plain request to Firestore's REST API, signed in as the visitor, so the same
// security rules apply. The regular Firestore client keeps an on-device copy and a connection that it
// shares with every other open tab of the site; when one of those tabs is asleep in the background, or
// the on-device copy is busy, its read can wait indefinitely and the page sat on "Opening…".
// Returns null if the request fails for any reason; the caller then falls back to the regular client.
async function readKeyDirect(user) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl && setTimeout(() => ctl.abort(), DIRECT_TIMEOUT_MS);
  try {
    const token = await user.getIdToken();
    const url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(app.options.projectId) +
      '/databases/(default)/documents/' + KEY_DOC.join('/');
    const r = await fetch(url, {
      headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: ctl ? ctl.signal : undefined
    });
    if (!r.ok) return null;
    const j = await r.json();
    return (j && j.fields && j.fields.d && j.fields.d.stringValue) || null;
  } catch (e) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readKey(user) {
  const d = user ? await readKeyDirect(user) : null;
  if (d) return d;
  // Not there, not allowed, offline or blocked: ask the regular client, which gives the real answer
  // (including "permission-denied" for accounts that aren't on the list) and can use the on-device copy.
  const snap = await getDoc(doc(db, ...KEY_DOC));
  return snap.exists() ? snap.data().d : null;
}

export function bootLocked() {
  const msg = document.getElementById('lockmsg');
  const say = t => { if (msg) msg.textContent = t; };
  let started = false;

  function showSlow(what) {
    say('Still opening… (' + what + ')');
    if (!msg || document.getElementById('lockretry')) return;
    const b = document.createElement('button');
    b.id = 'lockretry';
    b.type = 'button';
    b.className = 'btn';
    b.textContent = 'Try again';
    b.addEventListener('click', () => location.reload());
    msg.after(b);
  }

  async function json(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error('Couldn’t load ' + url);
    return r.json();
  }

  async function open(user) {
    const linkKey = (location.hash.match(/[#&]k=([\w-]+)/) || [])[1] || null;
    const waiting = { files: true, key: true };
    const slow = setTimeout(() => {
      showSlow(waiting.key ? 'waiting on the database' : 'downloading the page');
    }, SLOW_MS);
    try {
      const files = Promise.all([json('/shared/page-key.pub.json'), json('page.enc.json')])
        .then(v => { waiting.files = false; return v; });
      const key = readKey(user).then(v => { waiting.key = false; return v; });
      const [[pub, box], saved] = await Promise.all([files, key]);
      if (!saved && !linkKey) { say('This page needs its one-time setup link. Open that link once, signed in, and it will work everywhere after.'); return; }

      let html;
      try { html = await unlockPage(box, pub, saved || linkKey); }
      catch (e) { say(saved ? 'Couldn’t unlock this page. It may need to be published again.' : 'That setup link doesn’t match this site.'); return; }

      if (!saved) await setDoc(doc(db, ...KEY_DOC), { kind: 'page-keys', d: linkKey, at: serverTimestamp() });
      if (linkKey) history.replaceState(null, '', location.pathname + location.search);

      clearTimeout(slow);
      document.open();
      document.write(html);
      document.close();
    } finally {
      clearTimeout(slow);
    }
  }

  startGate({
    onSignedIn(user) {
      if (started) return;
      started = true;
      say('Opening…');
      open(user).catch(e => {
        started = false;
        if (isDenied(e)) denied(); else say('Couldn’t open this page: ' + (e.message || e));
      });
    },
    onSignedOut() { started = false; }
  });
}
