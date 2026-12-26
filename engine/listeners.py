"""Sample public ListenBrainz listeners' top artists, without names. python listeners.py LB_DIR TARGET SECONDS (resumable)"""
import sys, os, json, time, random, hashlib, threading, requests
from concurrent.futures import ThreadPoolExecutor
d, target, stop = sys.argv[1], int(sys.argv[2]), time.time() + float(sys.argv[3]); API = "https://api.listenbrainz.org/1/stats/"; loc = threading.local(); random.seed(5)
def rq(p):
    for k in range(6):
        try:
            if not hasattr(loc, 's'): loc.s = requests.Session(); loc.s.headers['User-Agent'] = 'dig-discovery/0.1'
            x = loc.s.get(API + p, timeout=40)
            if x.status_code in (204, 404): return None
            if x.status_code in (429, 500, 502, 503, 504): time.sleep(float(x.headers.get('X-RateLimit-Reset-In') or 2 ** k)); continue
            if int(x.headers.get('X-RateLimit-Remaining') or 9) < 5: time.sleep(float(x.headers.get('X-RateLimit-Reset-In', 5)))
            return x.json().get('payload')
        except (requests.RequestException, ValueError): loc.__dict__.clear(); time.sleep(.5 * 2 ** k)
f = os.path.join(d, 'listeners.json'); S = json.load(open(f)) if os.path.exists(f) else dict(users=[], seen=[], artists=[])
seen, done, lock = set(S['seen']), set(S['artists']), threading.Lock(); h = lambda s: hashlib.sha256(('dig' + s).encode()).hexdigest()[:16]
def one(m):
    if time.time() > stop: return
    L = [x['user_name'] for x in (rq(f'artist/{m}/listeners') or {}).get('listeners', [])]; random.shuffle(L)
    for u in L[:3]:                       # few per artist, so no fan base dominates
        with lock:
            if h(u) in seen: continue
            seen.add(h(u))
        a = (rq(f'user/{requests.utils.quote(u, safe="")}/artists?count=300&range=all_time') or {}).get('artists', [])
        v = [[x['artist_mbid'], x['listen_count']] for x in a if x.get('artist_mbid')]
        if len(v) >= 40:
            with lock: S['users'].append(v)
    done.add(m)
pool = [m for m in json.load(open(os.path.join(d, 'name.json'))) if m not in done]; random.shuffle(pool)
def save(): S.update(seen=list(seen), artists=list(done)); json.dump(S, open(f + '.t', 'w')); os.replace(f + '.t', f)
with ThreadPoolExecutor(3) as ex:
    while len(S['users']) < target and time.time() < stop and pool: list(ex.map(one, [pool.pop() for _ in range(min(60, len(pool)))])); save()
print('listeners', len(S['users']))
