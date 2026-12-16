// A locked page: the folder holds a small sign-in shell (index.html) and the real page as an
// encrypted page.enc.json. After Google sign-in this reads the site's private key from Firestore
// (only the approved accounts can), decrypts the page and shows it in place of the shell.
//
// One-time setup: the private key first travels in a link ending #k=…; the first signed-in open with
// that link saves it to Firestore. After that every locked page opens with sign-in alone.
//
// Shared pages: bootLocked({ share: 'greece-trip' }) also lets the accounts listed in
// pageAccess/greece-trip open that one page. That doc holds the page's own key (`k`, from pageSecret)
// and `who`, the guests' emails; the security rules let only those emails read it. Guests never see the
// site key. When Puneeth or Alaina opens the page, the doc's `k` is refreshed if the page was locked again.
import { app, db, doc, setDoc, serverTimestamp, startGate, denied, isDenied } from '/shared/firebase.js';
// getDoc comes straight from the SDK (same version as firebase.js) so a browser holding an older cached
// copy of firebase.js, from before it exported getDoc, still loads this page.
import { getDoc } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import { unlockPage, pageSecret, unlockPageWithSecret } from '/shared/page-crypto.js';

// Lives beside the weekend plans because that collection is already limited to the approved accounts.
const KEY_DOC = ['weekends', 'page-keys'];
const DIRECT_TIMEOUT_MS = 10000;  // give up on the direct read and use the regular client after this
const SLOW_MS = 8000;             // show "still opening" and a Try again button after this
const SYNC_TIMEOUT_MS = 5000;     // longest the page waits on refreshing a shared page's key

function docUrl(path) {
  return 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(app.options.projectId) +
    '/databases/(default)/documents/' + path.join('/');
}

function timeoutCtl(ms) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl && setTimeout(() => ctl.abort(), ms);
  return { signal: ctl ? ctl.signal : undefined, done: () => { if (timer) clearTimeout(timer); } };
}

// Reads one string field with one plain request to Firestore's REST API, signed in as the visitor, so the
// same security rules apply. The regular Firestore client keeps an on-device copy and a connection that it
// shares with every other open tab of the site; when one of those tabs is asleep in the background, or
// the on-device copy is busy, its read can wait indefinitely and the page sat on "Opening…".
// Returns { value } (null if the doc is missing), { denied: true } when the rules say no, or null if the
// request fails for any other reason; the caller then falls back to the regular client.
async function readDirect(user, path, field) {
  const t = timeoutCtl(DIRECT_TIMEOUT_MS);
  try {
    const token = await user.getIdToken();
    const r = await fetch(docUrl(path), { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: t.signal });
    if (r.status === 403) return { denied: true };
    if (r.status === 404) return { value: null };
    if (!r.ok) return null;
    const j = await r.json();
    return { value: (j && j.fields && j.fields[field] && j.fields[field].stringValue) || null };
  } catch (e) {
    return null;
  } finally {
    t.done();
  }
}

async function readField(user, path, field) {
  const direct = user ? await readDirect(user, path, field) : null;
  if (direct && direct.denied) { const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; throw e; }
  if (direct) return direct.value;
  // Offline or blocked: ask the regular client, which gives the real answer and can use the on-device copy.
  const snap = await getDoc(doc(db, ...path));
  return snap.exists() ? snap.data()[field] || null : null;
}

// Puneeth or Alaina opened a shared page: make sure the guests' copy of its key still fits the page.
// Only updates a doc that already exists (its `who` list is set up separately). Never throws.
async function syncShare(user, share, box, pub, d) {
  const t = timeoutCtl(SYNC_TIMEOUT_MS);
  try {
    const k = await pageSecret(box, pub, d);
    const path = ['pageAccess', share];
    const cur = await readDirect(user, path, 'k');
    if (!cur || !cur.value || cur.value === k) return;
    const token = await user.getIdToken();
    await fetch(docUrl(path) + '?updateMask.fieldPaths=k&updateMask.fieldPaths=at&currentDocument.exists=true', {
      method: 'PATCH', signal: t.signal,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { k: { stringValue: k }, at: { timestampValue: new Date().toISOString() } } })
    });
  } catch (e) {
    console.warn('Couldn’t refresh the shared key for ' + share, e);
  } finally {
    t.done();
  }
}

export function bootLocked(opts) {
  const share = (opts && opts.share) || null;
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

  function show(html) {
    document.open();
    document.write(html);
    document.close();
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
      // On a shared page a guest isn't allowed the site key; that just means "open it as a guest".
      const key = readField(user, KEY_DOC, 'd')
        .catch(e => { if (share && isDenied(e)) return null; throw e; })
        .then(v => { waiting.key = false; return v; });
      const [[pub, box], saved] = await Promise.all([files, key]);

      if (!saved && share) {
        waiting.key = true;
        const k = await readField(user, ['pageAccess', share], 'k');  // throws permission-denied if not on the list
        waiting.key = false;
        if (!k) { denied(); return; }
        let html;
        try { html = await unlockPageWithSecret(box, k); }
        catch (e) { say('This page was just updated. It will open again once Puneeth or Alaina has opened it.'); return; }
        clearTimeout(slow);
        show(html);
        return;
      }

      if (!saved && !linkKey) { say('This page needs its one-time setup link. Open that link once, signed in, and it will work everywhere after.'); return; }

      let html;
      try { html = await unlockPage(box, pub, saved || linkKey); }
      catch (e) { say(saved ? 'Couldn’t unlock this page. It may need to be published again.' : 'That setup link doesn’t match this site.'); return; }

      if (!saved) await setDoc(doc(db, ...KEY_DOC), { kind: 'page-keys', d: linkKey, at: serverTimestamp() });
      if (linkKey) history.replaceState(null, '', location.pathname + location.search);
      if (share && saved) await syncShare(user, share, box, pub, saved);

      clearTimeout(slow);
      show(html);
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
