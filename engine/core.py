"""Data loading, candidate models and metrics for artist discovery."""
import os
import numpy as np, scipy.sparse as sp

def load(d, min_users=3):
    ids, names = {}, []
    for l in open(os.path.join(d, 'artists.dat'), encoding='utf8').read().split('\n')[1:]:
        p = l.rstrip('\r').split('\t')
        if len(p) > 1: ids[int(p[0])] = len(names); names.append(p[1])
    ua = np.loadtxt(os.path.join(d, 'user_artists.dat'), skiprows=1, dtype=np.int64)
    us = {u: i for i, u in enumerate(np.unique(ua[:, 0]))}
    r = np.array([us[u] for u in ua[:, 0]]); c = np.array([ids[a] for a in ua[:, 1]])
    P = sp.csr_matrix((ua[:, 2].astype(float), (r, c)), (len(us), len(names)))
    tg = np.loadtxt(os.path.join(d, 'user_taggedartists.dat'), skiprows=1, dtype=np.int64)
    tn = {}
    for l in open(os.path.join(d, 'tags.dat'), encoding='latin1').read().split('\n')[1:]:
        p = l.rstrip('\r').split('\t')
        if len(p) > 1: tn[int(p[0])] = p[1]
    keep = np.array([a in ids and u in us for u, a in tg[:, :2]])
    tg = tg[keep]
    tags = np.c_[[us[u] for u in tg[:, 0]], [ids[a] for a in tg[:, 1]], tg[:, 2]]
    return P, names, tags, tn

def strength(P):
    """Play counts -> 0..1 affinity relative to each listener. One obsession must not drown the rest."""
    X = P.tocsr().copy().astype(float); X.data = np.log1p(X.data)
    m = np.maximum(X.max(axis=1).toarray().ravel(), 1e-9)
    return sp.diags(1 / m) @ X

def norm_rows(X):
    X = sp.csr_matrix(X); n = np.sqrt(X.multiply(X).sum(1)).A1 if hasattr(X.multiply(X).sum(1), 'A1') else np.sqrt(np.asarray(X.multiply(X).sum(1)).ravel())
    return sp.diags(1 / np.maximum(n, 1e-9)) @ X

# ---- item-item models: each returns a dense (items x items) matrix, zero diagonal
def cosine(X, shrink=0.):
    G = (X.T @ X).toarray(); n = np.sqrt(np.diag(G))
    S = G / (np.outer(n, n) + shrink + 1e-9); np.fill_diagonal(S, 0); return S

def rp3(X, alpha=1., beta=.5):
    """Random walk listener<->artist, hub artists damped by popularity**beta."""
    B = X.copy(); B.data = B.data ** alpha
    ru = np.maximum(np.asarray(B.sum(1)).ravel(), 1e-9); ci = np.maximum(np.asarray(B.sum(0)).ravel(), 1e-9)
    W = ((sp.diags(1 / ci) @ B.T) @ (sp.diags(1 / ru) @ B)).toarray() / ci ** beta
    np.fill_diagonal(W, 0); return W

def ease(X, lam=100., pop=0.):
    """Closed-form linear autoencoder: learns which artist *independently* implies another."""
    G = (X.T @ X).toarray(); d = np.diag(G).copy()
    G[np.diag_indices_from(G)] += lam + pop * d
    Pm = np.linalg.inv(G); B = -Pm / np.diag(Pm); np.fill_diagonal(B, 0); return B

def tag_sim(tags, users, items, n_items_all):
    """TF-IDF tag cosine, using only tags applied by `users`."""
    t = tags[np.isin(tags[:, 0], users)]
    T = sp.csr_matrix((np.ones(len(t)), (t[:, 1], t[:, 2])), (n_items_all, int(tags[:, 2].max()) + 1))[items]
    T.data = np.log1p(T.data); df = np.asarray((T > 0).sum(0)).ravel()
    T = norm_rows(T @ sp.diags(np.log(len(items) / np.maximum(df, 1)) * (df >= 3)))
    S = (T @ T.T).toarray(); np.fill_diagonal(S, 0); return S, T

def split(X, users, seed, frac=.5):
    """Hide `frac` of each listener's artists."""
    rng = np.random.default_rng(seed); out = []
    for u in users:
        it = X.indices[X.indptr[u]:X.indptr[u + 1]]
        if len(it) < 10: continue
        p = rng.permutation(it); k = int(len(p) * frac); out.append((u, p[k:], p[:k]))
    return out

def fold(X, cases):
    M = sp.lil_matrix((len(cases), X.shape[1]))
    for i, (u, s, _) in enumerate(cases): M[i, s] = X[u, s].toarray().ravel()
    return M.tocsr()

def topk(S, seen, k):
    S = S.copy(); S[seen.nonzero()] = -np.inf
    p = np.argpartition(-S, k, 1)[:, :k]
    return np.take_along_axis(p, np.argsort(-np.take_along_axis(S, p, 1), 1), 1)

def metrics(R, cases, pop, k=20):
    """ndcg / recall over all hidden artists; tail = recall on hidden artists outside the 200 biggest."""
    big = set(np.argsort(-pop)[:200]); d = 1 / np.log2(np.arange(k) + 2); nd, rc, tl = [], [], []
    for r, (_, _, h) in zip(R, cases):
        h = set(h); hit = np.array([x in h for x in r[:k]])
        nd.append((hit * d).sum() / d[:min(k, len(h))].sum()); rc.append(hit.sum() / min(k, len(h)))
        t = h - big
        if t: tl.append(len(t & set(r[:k])) / min(k, len(t)))
    return dict(ndcg=np.mean(nd), recall=np.mean(rc), tail=np.mean(tl), listeners=np.median(pop[R[:, :k]]), catalog=len(np.unique(R[:, :k])), per=np.array(nd))
