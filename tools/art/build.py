"""Build art/paintings.json for puneeth-alaina.com/art from the Wikidata snapshot (tools/art/raw/, made by
fetch.py in GitHub Actions) plus the hand-written layer in curated.py.

    python3 tools/art/build.py

Painting ids are Wikidata ids; the "seen" checkmarks in Firestore are keyed by them, so keep them stable.
"""
import collections, json, os, re, sys, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from curated import CATALOGS, DESC, SKIP, MUSEUMS, DATES  # noqa: E402

RAW = os.path.join(HERE, 'raw')
OUT = os.path.join(HERE, '..', '..', 'art', 'paintings.json')
CM = {'Q174728': 1, 'Q174789': 0.1, 'Q218593': 2.54, 'Q11573': 100}
qid = lambda u: u.rsplit('/', 1)[-1]

# Holders that are museums by name only, or that the collection moved out of.
DROP = {'Q475667', 'Q117293910', 'Q2982834', 'Q135728228', 'Q27430435', 'Q7703087', 'Q5063128', 'Q4854158',
        'Q15638014', 'Q3044768', 'Q768446'}
MERGE = {'Q809600': 'Q3783572', 'Q1470276': 'Q1416890', 'Q2051997': 'Q942713'}
VISIT_OK = {'Q35525', 'Q11701', 'Q7758868'}
STUDY = re.compile(r'\b(stud(y|ies)|sketch)\b', re.I)


def host(u):
    try:
        h = urllib.parse.urlparse(u).hostname or ''
    except ValueError:
        return ''
    return h[4:] if h.startswith('www.') else h


def load_museums():
    mus = {}
    for r in json.load(open(os.path.join(RAW, 'museums.json'))):
        m = mus.setdefault(qid(r['c']), {})
        m['isMuseum'] = m.get('isMuseum') or r.get('isMuseum') == 'true'
        if r.get('site') and 'site' not in m:
            m['site'] = r['site']
    return mus


def load(artist):
    d = json.load(open(os.path.join(RAW, artist + '.json')))
    P = {}
    for r in d['paintings']:
        k = qid(r['p'])
        p = P.setdefault(k, {'id': k, 'nature': set(), 'years': set(), 'h': None, 'w': None, 'holders': []})
        if r.get('title'): p['title'] = r['title']
        if r.get('img') and 'img' not in p: p['img'] = urllib.parse.unquote(r['img'].rsplit('/', 1)[-1])
        if r.get('wp'): p['wp'] = r['wp']
        if r.get('natureLabel'): p['nature'].add(r['natureLabel'])
        if r.get('inc'):
            p['years'].add((int(re.match(r'[+-]?(\d+)', r['inc']).group(1)), int(r.get('prec', 9))))
        for dim, u in (('h', 'hu'), ('w', 'wu')):
            if r.get(dim) and qid(r.get(u, '')) in CM and p[dim] is None:
                p[dim] = round(float(r[dim]) * CM[qid(r[u])], 1)
    for r in d['holders']:
        if qid(r['p']) in P: P[qid(r['p'])]['holders'].append((r['kind'], qid(r['c'])))
    urls = collections.defaultdict(set)
    for r in d['extids']:
        if '$1' in r['fmt']:
            urls[qid(r['p'])].add(r['fmt'].replace('$1', urllib.parse.quote(r['id'], safe='/:-_.~')))
    for r in d['described']:
        urls[qid(r['p'])].add(r['url'])
    for k, p in P.items():
        p['urls'] = urls.get(k, set())
    return P


def current_museum(p, mus):
    cands = []
    for kind, c in p['holders']:
        c = MERGE.get(c, c)
        if c in DROP or c not in MUSEUMS: continue
        if not (mus.get(c, {}).get('isMuseum') or c in VISIT_OK): continue
        cands.append((0 if kind == 'location' else 1, c))
    return sorted(set(cands))[0][1] if cands else None


OTHER_LANG = re.compile(r'/(nl-nl|nl|de|fr|zh|jp|ja|es|it)/|langue=fr|%E[0-9A-F]|[^\x00-\x7f]', re.I)
DEAD = re.compile(r'cartel(en|fr)\.louvre|louvre\.fr/.*oeuvre-notices')


def museum_page(p, site):
    """The painting's page on its museum's own website, preferring current, English pages."""
    if not site: return None
    mh = host(site)
    root = '.'.join(mh.split('.')[-2:])
    scored = []
    for u in p['urls']:
        h = host(u)
        if not (h and (h == mh or h == root or h.endswith('.' + root)) and u.startswith('http')): continue
        score = (2 if u.startswith('https') else 0) + (3 if re.search(r'/en(/|-|$)', u) else 0) \
            - (4 if OTHER_LANG.search(u) else 0) - (6 if DEAD.search(u) else 0)
        scored.append((-score, len(u), u))
    return min(scored)[2] if scored else None


def year_of(p):
    ys = sorted(p['years'], key=lambda x: (-x[1], x[0]))
    if not ys: return None, None
    y, prec = ys[0]
    if prec >= 9: return str(y), y
    if prec == 8: return f'{y // 10 * 10}s', y // 10 * 10 + 5
    return None, None


def main():
    mus = load_museums()
    out, used = [], set()

    # Vermeer and Fabritius: hand-curated catalogues, with photos and links from Wikidata.
    for a, catalog in CATALOGS.items():
        VP = load(a)
        for k, title, date, m, status, desc in catalog:
            p = VP.get(k, {'urls': set(), 'h': None, 'w': None, 'holders': []})
            m = m or current_museum(p, mus)
            if not m: raise SystemExit(f'No museum for {a} {k} {title}: set one in curated.py')
            y = int(re.search(r'\d{4}', date).group(0))
            out.append({'id': k, 'a': a, 't': title, 'd': date, 'y': y, 'm': m, 'img': p.get('img'),
                        'wp': p.get('wp'), 'url': museum_page(p, mus.get(m, {}).get('site')), 'h': p.get('h'),
                        'w': p.get('w'), 'desc': desc, 'st': status, 'hl': True})
            used.add(m)

    for a in ('church', 'bierstadt'):
        P = load(a)
        if not P: raise SystemExit(f'No {a} paintings in the snapshot')
        seen_keys = set()
        for p in sorted(P.values(), key=lambda p: (0 if p['id'] in DESC else 1, 0 if p.get('wp') else 1, p['id'])):
            if p['id'] in SKIP or not p.get('title'): continue
            m = current_museum(p, mus)
            if not m: continue
            dkey = (m, p.get('img') or p['id'])
            if dkey in seen_keys: continue
            seen_keys.add(dkey)
            d, y = year_of(p)
            if p['id'] in DATES: d, y = DATES[p['id']]
            status = 'attributed' if p['nature'] & {'attribution', 'possibly', 'attributed to'} else None
            out.append({'id': p['id'], 'a': a, 't': p['title'], 'd': d, 'y': y, 'm': m, 'img': p.get('img'),
                        'wp': p.get('wp'), 'url': museum_page(p, mus.get(m, {}).get('site')), 'h': p['h'], 'w': p['w'],
                        'desc': DESC.get(p['id']), 'st': status, 'hl': p['id'] in DESC,
                        'study': bool(STUDY.search(p['title']))})
            used.add(m)

    missing = [k for k in DESC if k not in {x['id'] for x in out}]
    if missing: print('WARNING: descriptions for paintings not in the output:', missing)
    museums = {}
    for m in sorted(used):
        name, place = MUSEUMS[m]
        museums[m] = {'n': name, 'p': place, 's': mus.get(m, {}).get('site')}
    for x in out:
        if x.get('url'): x['url'] = x['url'].replace('khm.at/de/', 'khm.at/en/')
    for x in out:  # drop empty fields to keep the file small
        for k in [k for k, v in x.items() if v in (None, False)]: del x[k]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump({'museums': museums, 'paintings': out}, f, ensure_ascii=False, separators=(',', ':'))
    c = collections.Counter(x['a'] for x in out)
    print(f'wrote {os.path.relpath(OUT)}: {dict(c)}, {len(museums)} museums, {os.path.getsize(OUT) // 1024} KB')
    for a in c:
        xs = [x for x in out if x['a'] == a]
        print(f"  {a}: {sum(1 for x in xs if x.get('img'))} with photos, {sum(1 for x in xs if x.get('url'))} with museum pages,"
              f" {sum(1 for x in xs if x.get('wp'))} with Wikipedia, {sum(1 for x in xs if x.get('hl'))} highlights,"
              f" {sum(1 for x in xs if x.get('study'))} studies")


if __name__ == '__main__':
    main()
