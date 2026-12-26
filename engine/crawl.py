"""Crawl ListenBrainz artist graph. python crawl.py OUT_DIR TARGET_ARTISTS [SECONDS]  (resumable; needs requests)"""
import sys, os, json, time, collections, threading, requests
from concurrent.futures import ThreadPoolExecutor
out, target = sys.argv[1], int(sys.argv[2]); stop = time.time() + float(sys.argv[3] if len(sys.argv) > 3 else 100); os.makedirs(out, exist_ok=True)
ALG = "session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30"; API = "https://api.listenbrainz.org/1/"
loc = threading.local()
def rq(url, body=None):
    for k in range(6):
        try:
            if not hasattr(loc, 's'): loc.s = requests.Session(); loc.s.headers['User-Agent'] = 'dig-discovery/0.1'
            x = loc.s.get(url, timeout=40) if body is None else loc.s.post(url, json=body, timeout=40)
            if x.status_code in (429, 500, 502, 503, 504): time.sleep(float(x.headers.get('X-RateLimit-Reset-In') or 2 ** k)); continue
            if not x.ok: raise SystemExit(f"{url[:90]} {x.status_code} {x.text[:200]}")
            if int(x.headers.get('X-RateLimit-Remaining') or 9) < 4: time.sleep(float(x.headers.get('X-RateLimit-Reset-In', 5)))
            return x.json()
        except (requests.RequestException, ValueError): loc.__dict__.clear(); time.sleep(.5 * 2 ** k)
    raise RuntimeError('gave up on ' + url[:90])
def read(f): p = os.path.join(out, f); return json.load(open(p)) if os.path.exists(p) else {}
def write(f, d): p = os.path.join(out, f); json.dump(d, open(p + '.t', 'w')); os.replace(p + '.t', p)
def save():
    for f, d in dict(name=name, sim=sim, pop=pop, tag=tag).items(): write(f + '.json', d)
name, sim, pop, tag = (read(f + '.json') for f in ('name', 'sim', 'pop', 'tag'))
if not name:
    for r in ('all_time', 'year', 'this_year', 'half_yearly', 'month'):
        for a in rq(API + f'stats/sitewide/artists?count=1000&range={r}')['payload']['artists']:
            if a['artist_mbid']: name.setdefault(a['artist_mbid'], a['artist_name'])
    print('chart artists', len(name))
want = collections.Counter({m: 1e9 for m in name}) if not sim else collections.Counter()
if sim:
    for s in sim.values():
        for m, _ in s: want[m] += 1
    for m in name: want[m] += 0
L = read('listeners.json')
if L:  # artists that 5+ sampled listeners play but the spread from the charts missed come first
    k = collections.Counter(m for x in L['users'] for m, _ in x[:200]); target = len(sim)
    for m, c in k.items():
        if c >= 5 and m not in sim and time.time() < stop: want[m] = 1e6 + c; target += 1
def nb(ids):  # one artist per call: batched calls share a single row limit and silently lose neighbours
    d = rq("https://labs.api.listenbrainz.org/similar-artists/json", [dict(artist_mbids=ids, algorithm=ALG)]); r = {i: [] for i in ids}
    for x in d: r[ids[0]].append((x['artist_mbid'], x['score'])); name[x['artist_mbid']] = x['name']
    return r
def info(ids):
    p = {x['artist_mbid']: [x['total_user_count'] or 0, x['total_listen_count'] or 0] for x in rq(API + 'popularity/artist', dict(artist_mbids=ids))}
    t = {x['artist_mbid']: dict(y=x.get('begin_year'), t=[[g['tag'], g['count']] for g in (x.get('tag') or {}).get('artist', [])]) for x in rq(API + 'metadata/artist/?inc=tag&artist_mbids=' + ','.join(ids))}
    return p, t
chunks = lambda a, n: [a[i:i + n] for i in range(0, len(a), n)]
with ThreadPoolExecutor(3) as ex:
    while len(sim) < target and time.time() < stop:
        todo = [m for m, _ in want.most_common() if m not in sim][:min(300, target - len(sim))]
        if not todo: break
        for r in ex.map(nb, chunks(todo, 1)):
            for m, s in r.items():
                sim[m] = s
                for x, _ in s: want[x] += 1
        save()
    while time.time() < stop:
        todo = [m for m in sim if m not in pop][:300]
        if not todo: break
        for ids, (p, t) in zip(chunks(todo, 50), ex.map(info, chunks(todo, 50))):
            pop.update({i: p.get(i, [0, 0]) for i in ids}); tag.update(t)
lost = [m for m in sim if m not in name]     # artists known only from listeners' histories
for ids in chunks(lost, 50):
    for x in rq(API + 'metadata/artist/?artist_mbids=' + ','.join(ids)): name[x['artist_mbid']] = x['name']
for m in lost:
    if m not in name: sim.pop(m)
print('names filled', len(lost), 'still unknown', sum(m not in name for m in lost))
save()
print('similar', len(sim), 'info', len(pop), 'seen', len(name), 'empty', sum(not s for s in sim.values()))
