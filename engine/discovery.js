// node discovery.js DATA_DIR - is it right, and is it obvious? DATA_DIR comes from songmodel.py testset.
const fs = require('fs'), P = process.argv[2] + '/', { create } = require('../docs/engine.js'), ab = f => { const b = fs.readFileSync(P + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const e = create(JSON.parse(fs.readFileSync(P + 'catalog.json')), ab('artist.bin'), ab('song.bin')), C = JSON.parse(fs.readFileSync(P + 'cases.json'));
const rank = new Int32Array(e.artists.length); e.artists.map((a, i) => [a[3] + a[1] / 1e9, i]).sort((a, b) => b[0] - a[0]).forEach((x, r) => rank[x[1]] = r);
const srank = i => e.by[e.songs[i][2]].indexOf(i), med = a => a.sort((x, y) => x - y)[a.length >> 1], pc = (a, b) => (100 * a / b).toFixed(0).padStart(3) + '%';
const sweep = process.argv[3] === 'sweep', levels = sweep ? [.75, .65, .55, .45, .35].flatMap(aim => [.15, .25].map(width => ({ aim, width, dig: 3 }))) : [0, 1, 2, 3];
for (const l of levels) {
  const depth = sweep ? 1 : l, o = sweep ? { level: l } : { depth };
  let n = 0, song = 0, art = 0, big = 0, hit1 = 0, deepA = 0, all = new Set(), ranks = [];
  for (const c of C) { const h = new Set(c.hidden), ha = new Set(c.hidden.map(i => e.songs[i][2]));
    for (const { i } of e.recommend({ seeds: c.seeds.map(i => ({ t: 's', i })), ...o, songs: 20 }).songs) { const a = e.songs[i][2]; n++; song += h.has(i); art += ha.has(a); big += rank[a] < 300; hit1 += srank(i) === 0; deepA += ha.has(a) && rank[a] >= 1000; all.add(a); ranks.push(rank[a]); } }
  console.log(`${sweep ? 'aim ' + l.aim + ' width ' + l.width : 'depth ' + depth}  famous artists (top 300) ${pc(big, n)}  artist's biggest song ${pc(hit1, n)}  typical artist rank ${med(ranks)}  different artists ${all.size} | they play: song ${(20 * song / n).toFixed(2)}  artist ${(20 * art / n).toFixed(2)}  lesser-known artist ${(20 * deepA / n).toFixed(2)} of 20`);
}
