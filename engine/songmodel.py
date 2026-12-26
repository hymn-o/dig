"""Song + artist model from ListenBrainz only. python songmodel.py LB_DIR eval|ship [OUT_DIR]"""
import sys, os, json, re, base64, unicodedata, collections, time, numpy as np, scipy.sparse as sp
from core import strength, ease, rp3, norm_rows, topk
ld, mode = sys.argv[1:3]; t0 = time.time(); log = lambda *a: print(f'[{time.time() - t0:.0f}s]', *a, flush=True)
def key(s):
    s = unicodedata.normalize('NFKD', s.lower()); s = re.sub('[\u0300-\u036f]', '', s).replace('&', ' and '); s = re.sub(r'^the\s+', '', s); return re.sub(r'[\W_]+', '', s)
def tkey(s): return key(re.sub(r'\s*[\(\[][^)\]]*(remaster|version|edit|mono|stereo|mix|live|feat|ft\.|bonus)[^)\]]*[\)\]]|\s+-\s+.*(remaster|version|edit|live).*$', '', s, flags=re.I)) or key(s)
name, sim, pop, tag, LU, SU = (json.load(open(os.path.join(ld, f + '.json'))) for f in ('name', 'sim', 'pop', 'tag', 'listeners', 'songs'))
BAD = re.compile(r'nsbm|rock against communism|\brac\b|white power|neo-?nazi|national socialist|hatecore|fascis', re.I)
ids = [m for m in sim if sim[m] and pop.get(m, [0])[0] > 0 and key(name[m]) not in ('variousartists', 'unknown', 'unknownartist', '') and not any(BAD.search(t) for t, _ in (tag.get(m) or {}).get('t', []))]
ix = {m: i for i, m in enumerate(ids)}; N = len(ids); fans = np.array([pop[m][0] for m in ids], float)
unit = lambda M: (np.fill_diagonal(M, 0), (M / np.partition(np.abs(M), -20, 1)[:, -20:].mean()).astype(np.float32))[1]
def mat(rows, cols, vals, n, m): return sp.csr_matrix((np.array(vals, float), (rows, cols)), (n, m))
# --- artists
r, c, v = [], [], []
for u, a in enumerate(LU['users']):
    for m, q in a[:200]:
        if m in ix: r.append(u); c.append(ix[m]); v.append(q)
XA = mat(r, c, v, len(LU['users']), N)
def artist_model():
    A = strength(XA); it = np.where(np.asarray((A > 0).sum(0)).ravel() >= 3)[0]; B = np.zeros((N, N), np.float32); g = np.ix_(it, it); W = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'weights_lb.json')))
    B[g] = W['ease'] * unit(ease(A[:, it], 20, 2.)) + W['rp3'] * unit(rp3(A[:, it], 1, .5)); r, c, v = [], [], []
    for m in ids:
        for x, q in sim[m]:
            if x in ix: r.append(ix[m]); c.append(ix[x]); v.append(q)
    G = mat(r, c, v, N, N); G = G.maximum(G.T); d = sp.diags(fans ** -.4); G = (d @ G @ d).tocsr(); G.data **= .5
    B += W['graph'] * unit((sp.diags(np.maximum(G.max(1).toarray().ravel(), 1e-12) ** -.7) @ G).toarray())
    T, voc = collections.defaultdict(float), {}
    for m in ids:
        for t, k in (tag.get(m) or {}).get('t', []):
            if k > 0: T[ix[m], voc.setdefault(t.lower(), len(voc))] += np.log1p(k)
    M = mat(*zip(*T), list(T.values()), N, len(voc)); df = np.asarray((M > 0).sum(0)).ravel(); M = norm_rows(M @ sp.diags(np.log(N / np.maximum(df, 1)) * (df >= 3)))
    B += W['tag'] * unit((M @ M.T).toarray()); np.fill_diagonal(B, 0); return B / np.partition(B, -20, 1)[:, -20:].mean()
# --- songs: same artist + same title = one song; the most played recording stands for it
SK, cnt = {}, collections.Counter()
for a in SU['users']:
    for k in {(SU['meta'][m][2][0], tkey(SU['meta'][m][0])) for m, _ in a if SU['meta'][m][2][0] in ix and re.search(r'\w', SU['meta'][m][0])}: cnt[k] += 1
rec = collections.defaultdict(collections.Counter)
for a in SU['users']:
    for m, _ in a:
        x = SU['meta'][m]
        if x[2][0] in ix: rec[x[2][0], tkey(x[0])][m] += 1 + .5 * bool(x[4])
per = collections.Counter(); songs = []
for k, n in sorted(cnt.items(), key=lambda x: -x[1]):
    if n >= 4 or per[k[0]] < 5: songs.append(k); per[k[0]] += 1
six = {k: i for i, k in enumerate(songs)}; S = len(songs); ar = np.array([ix[k[0]] for k in songs]); sc = np.array([cnt[k] for k in songs], float)
r, c, v = [], [], []
for u, a in enumerate(SU['users']):
    for m, q in a:
        i = six.get((SU['meta'][m][2][0], tkey(SU['meta'][m][0])))
        if i is not None: r.append(u); c.append(i); v.append(q)
XS = mat(r, c, v, len(SU['users']), S); log('artists', N, 'songs', S, 'song listeners', XS.shape[0])
def song_model(us, cap=9000):
    n = np.asarray((XS[us] > 0).sum(0)).ravel(); it = np.argsort(-n)[:cap]; it = np.sort(it[n[it] >= 3]); Y = strength(XS[us][:, it]); return it, unit(.6 * unit(ease(Y, 30, 2.)) + .4 * unit(rp3(Y, 1, .5)))
def inartist(us):
    n = np.asarray((XS[us] > 0).sum(0)).ravel() + .3; top = np.zeros(N); np.maximum.at(top, ar, n); return (n / top[ar]) ** .7
B = artist_model(); log('artist model')
if mode == 'eval':
    rng = np.random.default_rng(4); u = rng.permutation(XS.shape[0]); te, va, tr = u[:len(u) // 5], u[len(u) // 5:len(u) // 3], u[len(u) // 3:]
    def run(us, trn, grid):
        it, M = song_model(trn); pos = {s: j for j, s in enumerate(it)}; ia = inartist(trn); npop = np.asarray((XS[trn] > 0).sum(0)).ravel(); C = []; rg = np.random.default_rng(9)
        for x in us:
            q = XS[x]; t = q.indices[np.argsort(-q.data)][:200]
            if len(t) < 60: continue
            s = rg.choice(t[:100], 10, replace=False); known = set(ar[s]); h = [i for i in t if ar[i] not in known]
            if len(h) >= 20: C.append((s, known, set(h), {ar[i] for i in h}))
        out = {}
        for nm, (al, be) in grid.items():
            f, fa, hit5 = [], [], []
            for s, known, h, ha in C:
                a = B[ar[s]].sum(0); z = be * np.maximum(a, 0)[ar] * ia
                w = np.zeros(S); j = [pos[i] for i in s if i in pos]
                if j: w[it] = np.maximum(M[j].sum(0), 0)
                z = al * w + z if nm != 'popular' else npop.astype(float)
                pick, seen = [], collections.Counter()
                for i in np.argsort(-z)[:600]:
                    if ar[i] in known or seen[ar[i]] >= 2: continue
                    pick.append(i); seen[ar[i]] += 1
                    if len(pick) == 20: break
                f.append(sum(i in h for i in pick)); fa.append(sum(ar[i] in ha for i in pick)); hit5.append(any(i in h for i in pick[:5]))
            out[nm] = np.mean(f); print(f'{nm:22s} exact songs right/20 {np.mean(f):.2f}  by an artist they play {np.mean(fa):.2f}  song hit in top 5 {100 * np.mean(hit5):.0f}%  (n={len(C)})', flush=True)
        return out
    grid = {'popular': (0, 0), 'songs only': (1, 0), 'artists only': (0, 1), **{f'mix {a}': (a, 1) for a in (.25, .5, 1, 2)}}
    o = run(va, tr, grid); log('tuned'); b = max((k for k in o if k.startswith('mix')), key=o.get); print('--- final test on separate listeners'); run(te, np.r_[tr, va], {k: grid[k] for k in ('popular', 'songs only', 'artists only', b)}); json.dump(grid[b][0], open(os.path.join(ld, 'mix.json'), 'w')); log('done')
# Fame 0..1: how many of today's sampled listeners play an artist, or their all-time audience if that says more (it leans old)
heard = np.asarray((XA > 0).sum(0)).ravel() + 1e-9; lg = lambda x, lo, span: np.clip(np.log(np.maximum(x, 1e-9) / lo) / np.log(span), 0, 1)
fame = np.maximum(lg(heard, 3, 50), .9 * lg(fans, 3000, 60))
if mode in ('ship', 'testset'):   # testset: same files, but learned without the test listeners, plus their hidden songs
    out = sys.argv[3]; os.makedirs(out, exist_ok=True); al = json.load(open(os.path.join(ld, 'mix.json'))); us = np.arange(XS.shape[0]); te = []
    if mode == 'testset': u = np.random.default_rng(4).permutation(len(us)); te, us = u[:len(u) // 5], u[len(u) // 5:]
    it, M = song_model(us); ia = inartist(us); log('song model')
    def pack(M, K, f, hide=None):
        n = np.argsort(-M, 1)[:, :K]
        if hide is not None:   # plus matches with a mid-sized and a smaller following, so big names also lead somewhere new
            for aim in (.6, .35):
                D = M * np.exp(-((hide - aim) / .15) ** 2)[None, :].astype(np.float32); np.put_along_axis(D, n, -1, 1); n = np.c_[n, np.argsort(-D, 1)[:, :K]]
        v = np.maximum(np.take_along_axis(M, n, 1), 0); mx = np.maximum(v.max(1), 1e-6); q = np.round(np.sqrt(v / mx[:, None]) * 255).astype(np.uint8)
        open(os.path.join(out, f), 'wb').write(mx.astype('<f4').tobytes() + n.astype('<u2').tobytes() + q.tobytes()); return dict(n=len(n), k=n.shape[1])
    b64 = lambda u: base64.urlsafe_b64encode(bytes.fromhex(u.replace('-', ''))).decode()[:22] if u else ''
    def srow(i):
        m = rec[songs[i]].most_common(1)[0][0]; t, cr, _, rel, caa, cm = SU['meta'][m]; return [t, cr, int(ar[i]), b64(m), b64(cm) if caa else '', caa or 0, int(sc[i]), round(float(ia[i]), 3)]
    info = dict(artist=pack(B, 50, 'artist.bin', fame), song=dict(pack(M, 50, 'song.bin'), ids=it.tolist()), mix=al)
    json.dump(dict(info=info, artists=[[name[m], int(f), [t for t, k in sorted((tag.get(m) or {}).get('t', []), key=lambda x: -x[1])[:3]], round(float(h), 3)] for m, f, h in zip(ids, fans, fame)], songs=[srow(i) for i in range(S)]), open(os.path.join(out, 'catalog.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    log({f: os.path.getsize(os.path.join(out, f)) // 1000 for f in os.listdir(out)}, 'covers', np.mean([bool(SU['meta'][rec[k].most_common(1)[0][0]][4]) for k in songs]).round(3))
    if mode == 'testset':
        C = []; rg = np.random.default_rng(9)
        for x in te:
            q = XS[x]; t = q.indices[np.argsort(-q.data)]
            if len(t) >= 100: s = rg.choice(t[:60], 8, replace=False); C.append(dict(seeds=s.tolist(), hidden=np.setdiff1d(t, s).tolist()))
        json.dump(C, open(os.path.join(out, 'cases.json'), 'w'))
