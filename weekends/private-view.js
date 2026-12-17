// Draws a private weekend (see private.js and the README: Private weekends). Pure rendering, no Firebase:
// the plan object comes in already decrypted, and ticks are kept in this browser only.
// Uses the same classes as weekend.js so it looks like every other weekend page.

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function icon(d) {
  const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'none');
  p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2.6'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
  s.append(p); return s;
}
const I_CHECK = 'M5 12.5l4.5 4.5L19 7.5';
const I_NAV = 'M3 11l18-8-8 18-2-8-8-2z';

const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function todayISO() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function nowMins() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function mins(t) { if (!t) return 9999; const [a, b] = t.split(':').map(Number); return a * 60 + b; }
function clock(t) {
  if (!t) return { t: '', ap: '' };
  let [a, b] = t.split(':').map(Number); const ap = a >= 12 ? 'pm' : 'am'; a = a % 12 || 12;
  return { t: `${a}:${String(b).padStart(2, '0')}`, ap };
}
function clockStr(t) { const c = clock(t); return c.t ? `${c.t} ${c.ap}` : ''; }
export function rangeLabel(start, end) {
  const a = parseISO(start), b = parseISO(end || start);
  if (start === end || !end) return `${MON[a.getMonth()]} ${a.getDate()}`;
  if (a.getMonth() === b.getMonth()) return `${MON[a.getMonth()]} ${a.getDate()}–${b.getDate()}`;
  return `${MON[a.getMonth()]} ${a.getDate()} – ${MON[b.getMonth()]} ${b.getDate()}`;
}
function dayLabel(iso) { const d = parseISO(iso); return `${DOW[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}`; }
function inLabel(m) { if (m < 60) return `in ${m} min`; const hrs = Math.floor(m / 60), r = m % 60; return `in ${hrs} hr${r ? ' ' + r + ' min' : ''}`; }

function dirUrl(q) { return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(q); }
function routeUrl(qs) {
  const list = qs.filter((q, i) => q && q !== qs[i - 1]);
  if (!list.length) return '';
  const dest = list[list.length - 1], way = list.slice(0, -1).slice(0, 9);
  let u = dirUrl(dest);
  if (way.length) u += '&waypoints=' + encodeURIComponent(way.join('|'));
  return u;
}
// Only https and phone links from the plan become anchors.
function okLinks(list) { return (list || []).filter(l => l && l.label && /^(https:\/\/|tel:\+?[\d-]+$)/.test(l.href || '')); }
function linkAttrs(l) { return l.href.startsWith('tel:') ? { href: l.href } : { href: l.href, target: '_blank', rel: 'noopener' }; }

/* ---------- ticks, kept on this device ---------- */
function tickStore(id) {
  const KEY = 'pw.ticks.' + id;
  let t = { items: {}, todos: {} };
  try { t = Object.assign(t, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* fresh */ }
  return {
    has: (kind, k) => !!t[kind][k],
    toggle(kind, k) { if (t[kind][k]) delete t[kind][k]; else t[kind][k] = 1; try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) { /* in-memory only */ } }
  };
}

/* =====================================================================
   mount(app, id, plan): draws the page and keeps it current.
   ===================================================================== */
export function mount(app, id, plan) {
  const ticks = tickStore(id);
  let selDay = null, wx = null;
  const days = plan.days || [];
  const placeById = pid => (plan.places || []).find(p => p.id === pid);
  const itemsFor = day => (plan.items || []).filter(i => i.day === day).sort((a, b) => mins(a.time) - mins(b.time));
  const done = it => ticks.has('items', it.id);

  function progress() {
    let d = 0, total = 0;
    for (const it of plan.items || []) { total++; if (ticks.has('items', it.id)) d++; }
    for (const t of plan.todos || []) { total++; if (ticks.has('todos', t.id)) d++; }
    return { done: d, total };
  }

  function pickNext() {
    const t = todayISO();
    if (!days.length) return null;
    if (t < plan.start) {
      const first = itemsFor(days[0].id).find(i => !done(i));
      return first ? { item: first, label: `First up · ${days[0].name}` } : null;
    }
    if (t > (plan.end || plan.start)) return { over: true };
    const idx = days.findIndex(d => d.date === t);
    const list = idx >= 0 ? itemsFor(days[idx].id) : [];
    // Go by the clock as well as the ticks: anything scheduled before the stop that's under way now counts
    // as behind you, even if nobody ticked it.
    const now = nowMins();
    let from = 0;
    list.forEach((it, i) => { if (mins(it.time) <= now) from = i; });
    const cur = list.slice(from).find(i => !done(i));
    if (cur) {
      const gap = mins(cur.time) - now;
      return { item: cur, label: gap > 0 ? `Next · ${inLabel(gap)}` : 'Now', current: true };
    }
    for (let k = idx + 1; k < days.length; k++) {
      const n = itemsFor(days[k].id).find(i => !done(i));
      if (n) return { item: n, label: `Today’s done · first up ${days[k].name}` };
    }
    return { done: true };
  }

  async function loadWeather() {
    if (!plan.weather) return;
    const w = plan.weather, ws = w.start || plan.start, we = w.end || plan.end || plan.start;
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code` +
      `&temperature_unit=fahrenheit&timezone=${encodeURIComponent(w.tz || 'America/Chicago')}&start_date=${ws}&end_date=${we}`;
    try { const r = await fetch(u); if (!r.ok) return; wx = (await r.json()).daily; render(); } catch (e) { /* nice-to-have */ }
  }
  function wxWord(c) {
    if (c === 0) return 'Clear'; if (c <= 2) return 'Partly cloudy'; if (c === 3) return 'Cloudy';
    if (c <= 48) return 'Fog'; if (c <= 57) return 'Drizzle'; if (c <= 67) return 'Rain';
    if (c <= 77) return 'Snow'; if (c <= 82) return 'Showers'; return 'Storms';
  }

  function render() {
    const scrollY = window.scrollY;
    if (!selDay || !days.some(d => d.id === selDay)) {
      const t = todayISO(); selDay = (days.find(d => d.date === t) || days.find(d => d.date > t) || days[0] || {}).id;
    }
    document.title = `${rangeLabel(plan.start, plan.end)} · Weekend`;
    const pr = progress(), next = pickNext();
    const frag = document.createDocumentFragment();

    const wxRow = h('div', { class: 'wx' });
    if (wx && wx.time) wx.time.forEach((d, i) => {
      if (wx.temperature_2m_max[i] == null) return;
      wxRow.append(h('span', null, h('b', { text: DOW[parseISO(d).getDay()] }), ` ${Math.round(wx.temperature_2m_max[i])}° / ${Math.round(wx.temperature_2m_min[i])}° · ${wxWord(wx.weather_code[i])}` +
        (wx.precipitation_probability_max[i] >= 20 ? ` · ${wx.precipitation_probability_max[i]}% rain` : '')));
    });
    (plan.pills || []).forEach(p => wxRow.append(h('span', null, h('b', { text: p.lead }), ' ' + p.text)));

    frag.append(h('header', { class: 'top wrap' },
      h('a', { class: 'back', href: '/weekends/', text: '← Weekends' }),
      h('p', { class: 'eyebrow', text: plan.eyebrow || 'Weekend of' }),
      h('h1', { text: rangeLabel(plan.start, plan.end) }),
      plan.title ? h('p', { class: 'title', text: plan.title }) : null,
      plan.summary ? h('p', { class: 'summary', text: plan.summary }) : null,
      h('div', { class: 'statline' },
        h('div', { class: 'meter', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(pr.total), 'aria-valuenow': String(pr.done), 'aria-label': 'Progress' },
          h('i', { style: `width:${pr.total ? Math.round(pr.done / pr.total * 100) : 0}%` })),
        h('span', { text: `${pr.done} of ${pr.total} done` })),
      wxRow.childNodes.length ? wxRow : null,
      renderNext(next)));

    frag.append(h('nav', { class: 'snav', 'aria-label': 'Sections' }, h('div', { class: 'wrap' },
      h('a', { href: '#plan', text: 'Timetable' }),
      (plan.guide || []).length ? h('a', { href: '#guide', text: 'Know before you go' }) : null,
      (plan.todos || []).length ? h('a', { href: '#checklist', text: 'Checklist' }) : null,
      h('a', { href: '#places', text: 'Places' }))));

    frag.append(h('div', { class: 'wrap' }, renderPlan(next), renderGuide(), renderChecklist(), renderPlaces()),
      h('footer', { class: 'wrap' }, plan.footer || 'Ticks are saved on this device.'));
    app.replaceChildren(frag);
    window.scrollTo(0, scrollY);
  }

  function renderNext(n) {
    if (!n) return null;
    if (n.done) return h('div', { class: 'next alldone' }, h('p', { class: 'lab', text: 'All done' }), h('p', { class: 'what', text: 'Everything on the timetable is checked off.' }));
    if (n.over) return h('div', { class: 'next alldone' }, h('p', { class: 'lab', text: 'That’s a wrap' }), h('p', { class: 'what', text: 'Hope it was a good one.' }));
    const it = n.item, pl = placeById(it.place);
    return h('div', { class: 'next', 'aria-live': 'polite' },
      h('p', { class: 'lab', text: n.label }),
      h('p', { class: 'when', text: clockStr(it.time) }),
      h('p', { class: 'what', text: it.title }),
      pl && pl.id !== 'home' ? h('p', { class: 'where', text: [pl.name, pl.addr].filter(Boolean).join(' · ') }) : null,
      it.drive ? h('p', { class: 'where drive', text: it.drive }) : null,
      it.note ? h('p', { class: 'note', text: it.note }) : null,
      h('div', { class: 'acts' },
        pl && pl.q ? h('a', { class: 'btn primary', href: dirUrl(pl.q), target: '_blank', rel: 'noopener' }, icon(I_NAV), 'Directions') : null,
        ...okLinks(it.links).map(l => h('a', { class: 'btn', ...linkAttrs(l), text: l.label })),
        h('button', { class: 'btn', type: 'button', onclick: () => { ticks.toggle('items', it.id); render(); } }, icon(I_CHECK), 'Done')));
  }

  function renderPlan(next) {
    const sec = h('section', { id: 'plan', 'aria-labelledby': 'plan-h' }, h('h2', { id: 'plan-h', text: 'Timetable' }),
      h('p', { class: 'hint', text: plan.planHint || 'Tick each stop as you go.' }));
    if (days.length > 1) {
      const tabs = h('div', { class: 'tabs' + (days.length > 3 ? ' many' : ''), role: 'tablist' });
      days.forEach(d => {
        const its = itemsFor(d.id), dn = its.filter(done).length;
        tabs.append(h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': String(d.id === selDay), onclick: () => { selDay = d.id; render(); } },
          h('span', { class: 'd', text: d.name }), h('span', { class: 's', text: `${dayLabel(d.date)} · ${dn}/${its.length}` })));
      });
      sec.append(tabs);
    }
    const day = days.find(d => d.id === selDay);
    if (!day) return sec;
    const its = itemsFor(day.id);
    const route = routeUrl(its.map(i => (placeById(i.place) || {}).q || ''));
    sec.append(h('div', { class: 'daybar' }, h('p', { text: day.theme || dayLabel(day.date) }),
      h('div', { class: 'dayacts' }, route ? h('a', { class: 'btn small', href: route, target: '_blank', rel: 'noopener' }, icon(I_NAV), 'The whole route') : null)));
    const ol = h('ol', { class: 'tl' });
    its.forEach(it => {
      const pl = placeById(it.place), c = clock(it.time), isDone = done(it);
      const isCur = next && next.current && next.item && next.item.id === it.id;
      ol.append(h('li', { class: (isDone ? 'done' : '') + (isCur ? ' cur' : '') },
        h('div', { class: 't' }, c.t, h('small', { text: c.ap })),
        h('div', { class: 'rail' }, h('button', { class: 'chk', type: 'button', 'aria-pressed': String(isDone), 'aria-label': (isDone ? 'Undo ' : 'Done: ') + it.title,
          onclick: () => { ticks.toggle('items', it.id); render(); } }, icon(I_CHECK))),
        h('div', { class: 'body' },
          h('p', { class: 'ttl', text: it.title }),
          h('div', { class: 'meta' },
            it.fixed ? h('span', { class: 'badge fixed', text: 'Set time' }) : null,
            pl && pl.id !== 'home' ? h('span', { text: pl.name }) : null,
            pl && pl.id === 'home' ? h('span', { text: 'At home' }) : null,
            pl && pl.q ? h('a', { href: dirUrl(pl.q), target: '_blank', rel: 'noopener', text: 'Directions' }) : null,
            it.drive ? h('span', { class: 'drive', text: it.drive }) : null,
            ...okLinks(it.links).map(l => h('a', { ...linkAttrs(l), text: l.label }))),
          it.note ? h('p', { class: 'note', text: it.note }) : null)));
    });
    sec.append(ol);
    return sec;
  }

  function renderGuide() {
    const guide = plan.guide || [];
    if (!guide.length) return document.createTextNode('');
    const sec = h('section', { id: 'guide', 'aria-labelledby': 'gd-h' }, h('h2', { id: 'gd-h', text: 'Know before you go' }),
      plan.guideHint ? h('p', { class: 'hint', text: plan.guideHint }) : null);
    const grid = h('div', { class: 'guide' });
    guide.forEach(g => {
      const ul = h('ul', { class: 'gpts' });
      (g.points || []).forEach(p => ul.append(h('li', null, p.lead ? h('b', { text: p.lead + ' ' }) : null, p.text || '')));
      const links = okLinks(g.links);
      grid.append(h('div', { class: 'card gcard' + (g.tone === 'alert' ? ' alert' : '') },
        h('h3', { text: g.title }), g.intro ? h('p', { class: 'gintro', text: g.intro }) : null, ul,
        links.length ? h('p', { class: 'glinks' }, 'Sources: ',
          ...links.flatMap((l, i) => [i ? ' · ' : null, h('a', { ...linkAttrs(l), text: l.label })])) : null));
    });
    sec.append(grid);
    return sec;
  }

  function renderChecklist() {
    const todos = plan.todos || [];
    if (!todos.length) return document.createTextNode('');
    const groups = [...new Set(todos.map(t => t.group || 'Other'))];
    const sec = h('section', { id: 'checklist', 'aria-labelledby': 'cl-h' }, h('h2', { id: 'cl-h', text: 'Checklist' }));
    const grid = h('div', { class: 'groups' });
    groups.forEach(g => {
      const list = todos.filter(t => (t.group || 'Other') === g);
      const ul = h('ul', { class: 'checks' });
      list.forEach(t => {
        const d = ticks.has('todos', t.id);
        ul.append(h('li', { class: d ? 'done' : '' },
          h('button', { class: 'chk', type: 'button', 'aria-pressed': String(d), 'aria-label': (d ? 'Undo ' : 'Done: ') + t.text,
            onclick: () => { ticks.toggle('todos', t.id); render(); } }, icon(I_CHECK)),
          h('div', { class: 'txt' }, h('span', { text: t.text }),
            t.note ? h('small', { text: t.note }) : null,
            ...okLinks(t.links).map(l => h('small', null, h('a', { ...linkAttrs(l), text: l.label + ' →' }))))));
      });
      const dn = list.filter(t => ticks.has('todos', t.id)).length;
      grid.append(h('div', { class: 'card' }, h('h3', null, g, h('span', { text: `${dn}/${list.length}` })), ul));
    });
    sec.append(grid);
    return sec;
  }

  function renderPlaces() {
    const order = (plan.items || []).slice().sort((a, b) => mins(a.time) - mins(b.time)).map(i => i.place);
    const places = (plan.places || []).filter(p => p.id !== 'home')
      .sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
    const sec = h('section', { id: 'places', 'aria-labelledby': 'pl-h' }, h('h2', { id: 'pl-h', text: 'Places & directions' }),
      h('p', { class: 'hint', text: 'Directions open Google Maps from wherever you are.' }));
    const grid = h('div', { class: 'places' });
    places.forEach(p => grid.append(h('div', { class: 'card place' },
      h('h4', { text: p.name }),
      p.addr ? h('p', { text: p.addr }) : null,
      p.hours ? h('p', null, h('b', { text: 'Hours: ' }), p.hours) : null,
      p.note ? h('p', { text: p.note }) : null,
      h('div', { class: 'acts' },
        p.q ? h('a', { class: 'btn small primary', href: dirUrl(p.q), target: '_blank', rel: 'noopener' }, icon(I_NAV), 'Directions') : null,
        ...okLinks(p.links).map(l => h('a', { class: 'btn small', ...linkAttrs(l), text: l.label }))))));
    sec.append(grid);
    return sec;
  }

  render();
  loadWeather();
  setInterval(() => { if (!document.hidden) render(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
}
