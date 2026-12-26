"""Sample public ListenBrainz listeners' top songs, without names. python songs.py LB_DIR TARGET SECONDS (resumable)"""
import sys, os, json, time, random, hashlib, threading, requests
from concurrent.futures import ThreadPoolExecutor
d, target, stop = sys.argv[1], int(sys.argv[2]), time.time() + float(sys.argv[3]); API = "https://api.listenbrainz.org/1/stats/"; loc = threading.local(); random.seed(6)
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
f = os.path.join(d, 'songs.json'); S = json.load(open(f)) if os.path.exists(f) else dict(users=[], seen=[], artists=[], meta={})
seen, done, lock = set(S['seen']), set(S['artists']), threading.Lock(); h = lambda s: hashlib.sha256(('dig' + s).encode()).hexdigest()[:16]
def one(m):
    if time.time() > stop: return
    L = [x['user_name'] for x in (rq(f'artist/{m}/listeners') or {}).get('listeners', [])]; random.shuffle(L)
    for u in L[:3]:                       # few per artist, so no fan base dominates
        with lock:
            if h(u) in seen: continue
            seen.add(h(u))
        a = (rq(f'user/{requests.utils.quote(u, safe="")}/recordings?count=500&range=all_time') or {}).get('recordings', [])
        a = [x for x in a if x.get('recording_mbid') and x.get('artist_mbids')]
        if len(a) >= 40:
            with lock:
                S['users'].append([[x['recording_mbid'], x['listen_count']] for x in a])
                for x in a: S['meta'][x['recording_mbid']] = [x['track_name'], x['artist_name'], x['artist_mbids'], x.get('release_name'), x.get('caa_id'), x.get('caa_release_mbid')]
    done.add(m)
pool = [m for m in list(json.load(open(os.path.join(d, 'sim.json'))))[:7000] if m not in done]; random.shuffle(pool)
def save(): S.update(seen=list(seen), artists=list(done)); json.dump(S, open(f + '.t', 'w')); os.replace(f + '.t', f)
with ThreadPoolExecutor(3) as ex:
    while len(S['users']) < target and time.time() < stop and pool: list(ex.map(one, [pool.pop() for _ in range(min(60, len(pool)))])); save()
print('listeners', len(S['users']))
