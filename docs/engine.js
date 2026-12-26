// Song + artist discovery. Runs in the browser, no server.
(function (root) {
  const fold = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function create(cat, artistBin, songBin) {
    const A = cat.artists, S = cat.songs, I = cat.info, NA = A.length, NS = S.length;
    // file layout: one scale per row, then neighbour ids, then strengths (square-rooted into a byte)
    const table = (b, t) => ({ ...t, mx: new Float32Array(b, 0, t.n), id: new Uint16Array(b, t.n * 4, t.n * t.k), w: new Uint8Array(b, t.n * 4 + t.n * t.k * 2, t.n * t.k), val(j) { const q = this.w[j] / 255; return q * q * this.mx[j / this.k | 0]; } });
    const at = table(artistBin, I.artist), st = table(songBin, I.song), row = new Map(I.song.ids.map((s, r) => [s, r]));
    const by = Array.from({ length: NA }, () => []); S.forEach((s, i) => by[s[2]].push(i)); by.forEach(l => l.sort((a, b) => S[b][6] - S[a][6]));
    const pop = Float64Array.from(A, a => a[1]), top = pop.reduce((a, b) => Math.max(a, b), 1), hp = pop.map(p => Math.max(1, p / top * 600));
    const ak = A.map(a => fold(a[0])), sk = S.map(s => fold(s[0])), ck = S.map(s => fold(s[1]));
    const fame = A.map(a => a[3]);   // 0 hardly known .. 1 everyone knows them
    const place = new Uint16Array(NS); by.forEach(l => l.forEach((s, r) => place[s] = r));
    /* depth 0 familiar, 1 balanced, 2 deep cuts, 3 way out.
       aim, width: the range of fame a level looks in. dig: how many of a famous artist's biggest songs to go past.
       Lesser-known artists keep their best songs: those are already a discovery. */
    const DEPTH = [{ aim: 1, width: 0, dig: 0 }, { aim: .78, width: .25, dig: 4 }, { aim: .6, width: .25, dig: 5 }, { aim: .4, width: .18, dig: 5 }];
    function search(q, n = 8) {
      q = fold(q); if (!q) return []; const r = [], ws = q.split(' ');
      const rank = (k, base) => k === q ? base * 40 : k.startsWith(q) ? base * 6 : (' ' + k).includes(' ' + q) ? base : 0;
      for (let i = 0; i < NA; i++) { const v = rank(ak[i], hp[i] + 1); if (v && by[i].length) r.push([v * 2, 'a', i]); }
      for (let i = 0; i < NS; i++) { let v = rank(sk[i], S[i][6]); if (!v && ws.length > 1) { const full = sk[i] + ' ' + ck[i]; if (ws.every(w => (' ' + full).includes(' ' + w))) v = S[i][6] * 8; } if (v) r.push([v, 's', i]); }
      return r.sort((a, b) => b[0] - a[0]).slice(0, n).map(([, t, i]) => ({ t, i }));
    }
    const artistOf = s => s.t === 'a' ? s.i : S[s.i][2];
    // "Artist - Title" or "Artist" per line
    function parse(text) {
      const seeds = [], missed = [], names = new Map(); ak.forEach((k, i) => { const o = names.get(k); if (k && (o === undefined || pop[o] < pop[i])) names.set(k, i); });
      for (const l of text.split(/\r?\n/).map(x => x.trim()).filter(Boolean)) {
        const p = l.split(/\s+[-–—]\s+/); let hit = null;
        if (p.length > 1) for (const [a, t] of [[p[0], p[1]], [p[1], p[0]]]) { const i = names.get(fold(a)); if (i === undefined) continue; const s = by[i].find(x => sk[x] === fold(t)); hit = s !== undefined ? { t: 's', i: s } : hit || { t: 'a', i }; if (s !== undefined) break; }
        else if (names.has(fold(l))) hit = { t: 'a', i: names.get(fold(l)) };
        if (hit) { if (!seeds.some(s => s.t === hit.t && s.i === hit.i)) seeds.push(hit); } else missed.push(l);
      }
      return { seeds, missed };
    }
    function recommend({ seeds, passedSongs = [], passedArtists = [], depth = 1, level = DEPTH[depth], songs = 30, artists = 24, perArtist = 2 }) {
      const known = new Set(seeds.map(artistOf)), no = new Set(passedArtists), noS = new Set(passedSongs), as = new Float64Array(NA), ss = new Float64Array(NS);
      const ev = seeds.map(() => new Map());
      seeds.forEach((s, e) => { const a = artistOf(s); for (let j = a * at.k; j < (a + 1) * at.k; j++) { const v = at.val(j); if (v) { as[at.id[j]] += v; ev[e].set(at.id[j], v); } }
        const r = s.t === 's' ? row.get(s.i) : undefined; if (r !== undefined) for (let j = r * st.k; j < (r + 1) * st.k; j++) ss[I.song.ids[st.id[j]]] += st.val(j); });
      const share = i => { const v = ev.map(m => m.get(i) || 0), t = v.reduce((a, b) => a + b, 0) || 1; return v.map(x => x / t); }, taste = a => level.width ? Math.exp(-(((fame[a] - level.aim) / level.width) ** 2)) : 1, fit = i => as[i] * taste(i);
      const cut = i => { const over = Math.max(0, (fame[S[i][2]] - .4) / .6) * level.dig - place[i]; return over > 0 ? Math.exp(-over) : 1; }, size = level.dig ? .5 : 1;
      const greedy = (pool, count, artist, cap) => { // spreads picks over every seed instead of letting one dominate
        const served = new Float64Array(seeds.length), used = new Map(), out = [], sh = pool.map(p => share(artist(p[0]))), done = new Uint8Array(pool.length);
        while (out.length < count) { let b = -1, bv = 0;
          for (let c = 0; c < pool.length; c++) { if (done[c] || (used.get(artist(pool[c][0])) || 0) >= cap) continue; let d = 0; sh[c].forEach((x, e) => { if (x) d += x / (1 + served[e]); }); if (!d) d = 1 / (1 + out.length / 4); const last = out.length && artist(out[out.length - 1].i) === artist(pool[c][0]) ? .5 : 1, v = pool[c][1] * d * last; if (v > bv) { bv = v; b = c; } }
          if (b < 0) break; done[b] = 1; const i = pool[b][0], a = artist(i); used.set(a, (used.get(a) || 0) + 1); sh[b].forEach((x, e) => served[e] += x); const w = sh[b].map((x, e) => [x, e]).filter(x => x[0] > .15).sort((x, y) => y[0] - x[0]).slice(0, 2).map(x => seeds[x[1]]); out.push({ i, why: w }); }
        return out; };
      const ap = [], sp = [];
      for (let i = 0; i < NA; i++) if (as[i] > 0 && !known.has(i) && !no.has(i) && by[i].length) ap.push([i, fit(i)]);
      for (let i = 0; i < NS; i++) { const a = S[i][2]; if (known.has(a) || no.has(a) || noS.has(i)) continue; const v = (fit(a) * Math.pow(S[i][7], size) + I.mix * ss[i] * taste(a)) * cut(i); if (v > 0) sp.push([i, v]); }
      ap.sort((a, b) => b[1] - a[1]); sp.sort((a, b) => b[1] - a[1]);
      // Every seed brings its own best candidates, so a lone rock song isn't crowded out by two pop ones.
      const pool = (l, artist, n, each) => { const keep = new Set(l.slice(0, n)); ev.forEach(m => { let c = 0; for (const p of l.map(p => [p, (m.get(artist(p[0])) || 0) / (as[artist(p[0])] || 1) * p[1]]).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1])) { keep.add(p[0]); if (++c >= each) break; } }); return [...keep]; };
      return { artists: greedy(pool(ap, i => i, 60, 25), artists, i => i, 1), songs: greedy(pool(sp, i => S[i][2], 120, 40), songs, i => S[i][2], perArtist) };
    }
    return { artists: A, songs: S, by, search, parse, recommend, artistOf };
  }
  const api = { create, fold }; if (typeof module !== 'undefined') module.exports = api; else root.Discovery = api;
})(this);
