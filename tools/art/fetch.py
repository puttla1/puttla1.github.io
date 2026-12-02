"""Snapshot Wikidata for the art tracker (puneeth-alaina.com/art).

Runs in GitHub Actions (.github/workflows/art-data.yml), because Wikidata isn't reachable from where the
site is edited. Writes raw query results to tools/art/raw/; tools/art/build.py turns them into art/paintings.json.
Standard library only.
"""
import json, os, sys, time, traceback, urllib.parse, urllib.request

EP = 'https://query.wikidata.org/sparql'
UA = 'puneeth-alaina-art-tracker/1.0 (https://puneeth-alaina.com; run from GitHub Actions)'
ARTISTS = {'vermeer': 'Q41264', 'church': 'Q366212', 'bierstadt': 'Q77132'}
# Hand-curated artists are fetched by painting id (some of their works aren't linked to them on Wikidata).
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from curated import FABRITIUS  # noqa: E402
ITEMS = {'fabritius': [x[0] for x in FABRITIUS]}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw')
log = []


def q(name, sparql):
    for attempt in range(4):
        try:
            body = urllib.parse.urlencode({'query': sparql, 'format': 'json'}).encode()
            req = urllib.request.Request(EP, data=body, headers={
                'User-Agent': UA, 'Accept': 'application/sparql-results+json',
                'Content-Type': 'application/x-www-form-urlencoded'})
            t = time.time()
            with urllib.request.urlopen(req, timeout=150) as r:
                rows = [{k: v['value'] for k, v in b.items()} for b in json.load(r)['results']['bindings']]
            log.append(f'{name}: {len(rows)} rows in {time.time() - t:.1f}s')
            return rows
        except Exception as e:
            log.append(f'{name}: attempt {attempt + 1} failed: {e!r}')
            time.sleep(15 * (attempt + 1))
    log.append(f'{name}: GAVE UP')
    return None


PAINTINGS = """
SELECT ?p ?title ?img ?wp ?inc ?prec ?nature ?natureLabel ?h ?hu ?w ?wu WHERE {
  %(sel)s %(kind)s
  OPTIONAL { ?p p:P170 ?cs . ?cs pq:P5102 ?nature }
  OPTIONAL { ?p rdfs:label ?title FILTER(LANG(?title) = "en") }
  OPTIONAL { ?p wdt:P18 ?img }
  OPTIONAL { ?wp schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> }
  OPTIONAL { ?p p:P571/psv:P571 [ wikibase:timeValue ?inc ; wikibase:timePrecision ?prec ] }
  OPTIONAL { ?p p:P2048/psv:P2048 [ wikibase:quantityAmount ?h ; wikibase:quantityUnit ?hu ] }
  OPTIONAL { ?p p:P2049/psv:P2049 [ wikibase:quantityAmount ?w ; wikibase:quantityUnit ?wu ] }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". ?nature rdfs:label ?natureLabel . }
}"""

# Current holder: collection (P195) or location (P276) statements without an end date.
HOLDERS = """
SELECT ?p ?kind ?c ?start WHERE {
  %(sel)s
  { ?p p:P195 ?st . ?st ps:P195 ?c . BIND("collection" AS ?kind) }
  UNION
  { ?p p:P276 ?st . ?st ps:P276 ?c . BIND("location" AS ?kind) }
  FILTER NOT EXISTS { ?st pq:P582 [] }
  OPTIONAL { ?st pq:P580 ?start }
}"""

INVENTORY = """
SELECT ?p ?inv ?c WHERE {
  %(sel)s
  ?p p:P217 ?st . ?st ps:P217 ?inv .
  OPTIONAL { ?st pq:P195 ?c }
}"""

# Every external ID that has a URL pattern, so build.py can pick the one on the museum's own site.
EXTIDS = """
SELECT ?p ?fmt ?id WHERE {
  %(sel)s
  ?p ?d ?id .
  ?prop wikibase:directClaim ?d ; wikibase:propertyType wikibase:ExternalId ; wdt:P1630 ?fmt .
}"""

DESCRIBED = """
SELECT ?p ?url WHERE { %(sel)s ?p wdt:P973 ?url . }"""

MUSEUMS = """
SELECT ?c ?cLabel ?type ?typeLabel ?isMuseum ?site ?city ?cityLabel ?country ?countryLabel ?coord WHERE {
  VALUES ?c { %(vals)s }
  OPTIONAL { ?c wdt:P31 ?type }
  BIND(EXISTS { ?c wdt:P31/wdt:P279* wd:Q33506 } AS ?isMuseum)
  OPTIONAL { ?c wdt:P856 ?site }
  OPTIONAL { ?c wdt:P131 ?city }
  OPTIONAL { ?c wdt:P17 ?country }
  OPTIONAL { ?c wdt:P625 ?coord }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}"""


def main():
    os.makedirs(OUT, exist_ok=True)
    holders = set()
    sels = {k: (f'?p wdt:P170 wd:{a} .', '?p wdt:P31/wdt:P279* wd:Q3305213 .') for k, a in ARTISTS.items()}
    sels.update({k: ('VALUES ?p { ' + ' '.join('wd:' + x for x in ids) + ' }', '') for k, ids in ITEMS.items()})
    for key, (sel, kind) in sels.items():
        data = {}
        for name, tpl in [('paintings', PAINTINGS), ('holders', HOLDERS), ('inventory', INVENTORY),
                          ('extids', EXTIDS), ('described', DESCRIBED)]:
            data[name] = q(f'{key}.{name}', tpl % {'sel': sel, 'kind': kind})
            time.sleep(2)
        for r in data['holders'] or []:
            holders.add(r['c'].rsplit('/', 1)[-1])
        path = os.path.join(OUT, f'{key}.json')
        if any(v is None for v in data.values()) and os.path.exists(path):
            # A query gave up (Wikidata is sometimes slow): keep the last good snapshot for those parts.
            prev = json.load(open(path))
            data = {k: (prev.get(k) if v is None else v) for k, v in data.items()}
            log.append(f'{key}: kept the previous snapshot for failed queries')
        with open(path, 'w') as f:
            json.dump(data, f, separators=(',', ':'), ensure_ascii=False)
    museums = []
    ids = sorted(holders)
    for i in range(0, len(ids), 150):
        rows = q(f'museums.{i}', MUSEUMS % {'vals': ' '.join('wd:' + x for x in ids[i:i + 150])})
        museums += rows or []
        time.sleep(2)
    with open(os.path.join(OUT, 'museums.json'), 'w') as f:
        json.dump(museums, f, separators=(',', ':'), ensure_ascii=False)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        log.append(traceback.format_exc())
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, '_log.txt'), 'w') as f:
        f.write(time.strftime('%Y-%m-%d %H:%M:%S UTC\n', time.gmtime()) + '\n'.join(log) + '\n')
    print('\n'.join(log))
