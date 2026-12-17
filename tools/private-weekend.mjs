// Private weekends (see README: Private weekends). The plan JSON never goes in this repo.
//
//   node tools/private-weekend.mjs lock plan.json 2026-12-19          new key: writes weekends/2026-12-19/plan.enc.json
//                                                                      and prints the link (the only copy of the key)
//   node tools/private-weekend.mjs lock plan.json 2026-12-19 <key>    same key, so the existing link keeps working
//   node tools/private-weekend.mjs open 2026-12-19 <key> [out.json]   decrypt the plan to edit it
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const subtle = globalThis.crypto.subtle;
const enc = b => Buffer.from(b).toString('base64url');
const dec = s => new Uint8Array(Buffer.from(s, 'base64url'));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [cmd, ...args] = process.argv.slice(2);
const usage = () => { console.error('usage: node tools/private-weekend.mjs lock <plan.json> <id> [key] | open <id> <key> [out.json]'); process.exit(1); };
const fileFor = id => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id || '')) usage();
  return path.join(root, 'weekends', id, 'plan.enc.json');
};

if (cmd === 'lock') {
  const [src, id, given] = args; if (!src) usage();
  const plan = JSON.parse(await readFile(src, 'utf8'));   // fails loudly on bad JSON
  if (!plan.start) throw new Error('plan.start (YYYY-MM-DD) is required');
  const raw = given ? dec(given) : globalThis.crypto.getRandomValues(new Uint8Array(32));
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(plan)));
  const out = fileFor(id);
  await writeFile(out, JSON.stringify({ iv: enc(iv), ct: enc(ct) }) + '\n');
  console.log('wrote', path.relative(root, out));
  console.log(`link: https://puneeth-alaina.com/weekends/${id}/#k=${enc(raw)}`);
} else if (cmd === 'open') {
  const [id, k, out] = args; if (!k) usage();
  const { iv, ct } = JSON.parse(await readFile(fileFor(id), 'utf8'));
  const key = await subtle.importKey('raw', dec(k), 'AES-GCM', false, ['decrypt']);
  const plain = new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: dec(iv) }, key, dec(ct)));
  const pretty = JSON.stringify(JSON.parse(plain), null, 2) + '\n';
  if (out) { await writeFile(out, pretty); console.log('wrote', out); } else process.stdout.write(pretty);
} else usage();
