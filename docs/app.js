{
const $ = i => document.getElementById(i), KEY = 'dig-2', el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null)); return e; };
const svg = d => { const s = document.createElement('span'); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return s.firstChild; };
const HEART = 'M12 20s-7.5-4.6-9-9.3C1.9 7 4.300 4.500 7.200 4.500c2 0 3.700 1 4.800 2.700 1.100-1.700 2.800-2.700 4.800-2.700 2.900 0 5.300 2.500 4.200 6.200C19.500 15.400 12 20 12 20z', X = 'M7 7l10 10M17 7L7 17', PLAY = 'M8 5v14l11-7z', PAUSE = 'M8 5v14M16 5v14';
let E, S = { seeds: [], saved: [], passedSongs: [], passedArtists: [], depth: 1, example: true }, R, tab = 'songs', now = {}, clock, ids = new Map();
const uuid = s => { const h = [...atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==')].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join(''); return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'); };
// People's choices are stored by song id and artist name, so a data refresh keeps them.
const ref = s => s.t === 'a' ? { a: E.artists[s.i][0] } : { s: E.songs[s.i][3] }; let songId, artId;
const unref = r => { const i = r.s ? songId.get(r.s) : artId.get(r.a); return i === undefined ? null : { t: r.s ? 's' : 'a', i }; };
const list = k => S[k].map(unref).filter(Boolean);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const art = (i, size = 250) => { const s = E.songs[i]; return s[4] ? `https://coverartarchive.org/release/${uuid(s[4])}/${s[5]}-${size}.jpg` : null; };
const TINT = ['#a63a50', '#5c4a9e', '#2c6e8f', '#b85c38', '#2f7a68', '#8c3f7d'];
const tint = n => TINT[[...n].reduce((a, x) => a + x.charCodeAt(0), 0) % 6];
// The room takes its light from whichever cover is up
let lit; function light(i) { if (lit === i) return; lit = i; const d = el('div'), u = art(i); d.style.setProperty('--c', tint(E.songs[i][0])); if (u) d.append(el('img', { src: u, alt: '', onload() { d.style.background = 'none'; }, onerror() { this.remove(); } })); const old = [...$('glow').children]; $('glow').append(d); requestAnimationFrame(() => requestAnimationFrame(() => { d.className = 'up'; old.forEach(o => o.className = ''); })); setTimeout(() => old.forEach(o => o.remove()), 1700); }
function cover(i, name, round, size) { const c = el('span', { className: 'cv' + (round ? ' round' : ''), textContent: (name.match(/[\p{L}\p{N}]/u) || ['♪'])[0].toUpperCase() }); c.style.setProperty('--c', tint(name)); const u = i == null ? null : art(i, size); if (u) c.append(el('img', { src: u, alt: '', loading: 'lazy', decoding: 'async', onerror() { this.remove(); } })); return c; }
const artistArt = a => E.by[a].find(i => E.songs[i][4]) ?? E.by[a][0], label = s => s.t === 'a' ? E.artists[s.i][0] : E.songs[s.i][0], pic = (s, r) => s.t === 'a' ? cover(artistArt(s.i), label(s), r) : cover(s.i, label(s), r);
const say = m => $('note').textContent = m, text = (a, b) => el('div', { className: 't' }, el('b', { textContent: a }), b ? el('span', { textContent: b }) : null);
const same = (a, b) => (a.s && a.s === b.s) || (a.a && a.a === b.a);
function add(s) { if (S.example) { S.seeds = []; S.example = false; } const r = ref(s); if (!S.seeds.some(x => same(x, r))) S.seeds.unshift(r); $('q').value = ''; $('hits').hidden = true; say(''); refresh(); }
function toggleSaved(i) { const r = ref({ t: 's', i }), had = S.saved.some(x => same(x, r)); S.saved = had ? S.saved.filter(x => !same(x, r)) : [r, ...S.saved]; save(); draw(); return !had; }
function heart(i) { const yes = S.saved.some(x => x.s === E.songs[i][3]); return el('button', { className: 'ic' + (yes ? ' yes' : ''), ariaLabel: (yes ? 'Unsave ' : 'Save ') + E.songs[i][0], onclick: e => { const b = e.currentTarget, y = toggleSaved(i); b.classList.toggle('yes', y); b.classList.add('pop'); } }, svg(HEART)); }
function refresh() { const seeds = list('seeds'); save(); R = seeds.length ? E.recommend({ seeds, passedSongs: list('passedSongs').map(s => s.i), passedArtists: list('passedArtists').map(s => s.i), depth: S.depth }) : null; draw(); fresh(); ready(); }
let wait; function ready() { clearTimeout(wait); if (R && Player.ready()) wait = setTimeout(() => { const q = R.songs.map(r => r.i); spotifyIds(q).then(() => Player.check(q.map(track))).catch(() => {}); }, 600); }
let calm; function fresh() { const m = $('mix'); m.classList.remove('fresh'); void m.offsetWidth; [...m.querySelectorAll('.item,.grid button')].forEach((e, n) => e.style.setProperty('--n', Math.min(n, 10))); m.classList.add('fresh'); clearTimeout(calm); calm = setTimeout(() => m.classList.remove('fresh'), 1400); }
const why = w => w.length ? 'Because of ' + w.map(label).join(' and ') : '';
function draw() {
  $('seeds').replaceChildren(...list('seeds').map(s => el('button', { ariaLabel: 'Remove ' + label(s), onclick: () => { const r = ref(s); S.seeds = S.seeds.filter(x => !same(x, r)); S.example = false; refresh(); } }, pic(s, true), el('b', { textContent: label(s) }), el('i', { textContent: '×' }))));
  $('depth').value = S.depth; $('mix').hidden = !R; $('spot').textContent = Player.ready() ? 'Spotify ✓' : 'Spotify';
  if (!R) return say(E ? 'Add a song or an artist to get your mix.' : 'Loading music…'); if (!R.songs.length) return say('Nothing left to suggest. Add another song or artist.');
  const lead = { i: now.song ?? R.songs[0].i }, L = E.songs[lead.i], disc = el('i'); disc.style.setProperty('--c', tint(L[0])); light(lead.i);
  $('hero').replaceChildren(el('div', { id: 'disc' }, disc, cover(lead.i, L[0], false, 500)), text(L[0], L[1]), el('div', { className: 'go' }, el('button', { className: 'main', textContent: now.song == null ? 'Play your mix' : 'Restart mix', onclick: () => play(R.songs[0].i) }), el('button', { className: 'soft', textContent: 'More like this', onclick: () => add({ t: 's', i: lead.i }) })));
  $('tSongs').ariaSelected = String(tab === 'songs'); $('tArtists').ariaSelected = String(tab === 'artists');
  $('list').replaceChildren(...(tab === 'songs' ? R.songs.map(r => songRow(r.i, why(r.why), R.songs.map(x => x.i))) : [el('div', { className: 'grid' }, ...R.artists.map(r => { const n = E.artists[r.i][0]; return el('button', { onclick: () => artistSheet(r.i, why(r.why)) }, cover(artistArt(r.i), n, true), el('b', { textContent: n })); }))]));
}
function songRow(i, sub, queue) {
  const s = E.songs[i]; return el('div', { className: 'item' + (now.song === i ? ' on' : '') }, el('button', { className: 'row', ariaLabel: `Play ${s[0]} by ${s[1]}`, onclick: () => play(i, queue) }, (() => { const c = cover(i, s[0]); if (now.song === i) c.append(el('span', { className: 'eq' }, el('i'), el('i'), el('i'))); return c; })(), el('div', { className: 't' }, el('b', { textContent: s[0] }), el('span', { textContent: s[1] }), sub ? el('span', { textContent: sub }) : null)), heart(i),
    el('button', { className: 'ic', ariaLabel: 'Not for me: ' + s[0], onclick: () => { const r = ref({ t: 's', i }); S.passedSongs.push(r); refresh(); say(''); $('note').append(`Hid “${s[0]}”. `, el('button', { className: 'soft', textContent: 'Undo', onclick: () => { S.passedSongs = S.passedSongs.filter(x => !same(x, r)); say(''); refresh(); } })); } }, svg(X)));
}
function sheet(...k) { $('sheet').replaceChildren(el('div', { className: 'sheet' }, ...k, el('button', { className: 'soft', textContent: 'Close', onclick: () => $('sheet').close() }))); if (!$('sheet').open) $('sheet').showModal(); }
function artistSheet(a, sub) {
  const [n, , tags] = E.artists[a], songs = E.by[a].slice(0, 6);
  sheet(el('div', { className: 'head' }, cover(artistArt(a), n, true), el('div', {}, el('h2', { textContent: n }), el('p', { textContent: [tags.join(', '), sub].filter(Boolean).join('. ') }))),
    el('div', { className: 'acts' }, el('button', { className: 'main', textContent: 'Play', onclick: () => play(songs[0], songs) }), el('button', { className: 'soft', textContent: 'More like them', onclick: () => { $('sheet').close(); add({ t: 'a', i: a }); scrollTo(0, 0); } }), el('button', { className: 'soft', textContent: 'Not for me', onclick: () => { S.passedArtists.push(ref({ t: 'a', i: a })); $('sheet').close(); refresh(); } })),
    el('div', {}, ...songs.map(i => songRow(i, '', songs))));
}
// ---- playing
async function spotifyIds(songs) { // ListenBrainz knows which Spotify tracks match each recording
  const need = songs.filter(i => !ids.has(i)); if (need.length) { const r = await fetch('https://labs.api.listenbrainz.org/spotify-id-from-mbid/json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(need.map(i => ({ recording_mbid: uuid(E.songs[i][3]) }))) }); if (!r.ok) throw Error('match'); const d = new Map((await r.json()).map(x => [x.recording_mbid, x.spotify_track_ids || []])); need.forEach(i => ids.set(i, d.get(uuid(E.songs[i][3])) || [])); }
}
const link = i => 'https://open.spotify.com/search/' + encodeURIComponent(E.songs[i][0] + ' ' + E.songs[i][1]);
const track = i => ({ song: i, title: E.songs[i][0], artist: E.songs[i][1], ids: ids.get(i) || [] });
async function play(i, queue = R.songs.map(x => x.i)) {
  if (!Player.ready()) return connectSheet(i); Player.wake(); const q = queue.slice(queue.indexOf(i)), was = { ...now }; bar({ song: i, paused: true, position: 0, duration: 0 });
  try { await spotifyIds(q).catch(() => {}); if (await Player.play(q.map(track))) say(''); else { if (was.song != null) bar(was); else { now = {}; $('player').hidden = true; draw(); } say(`Spotify doesn’t have a playable version of “${E.songs[i][0]}”. Try another.`); } }
  catch (e) { say(e.message === 'premium' ? 'Spotify needs a regular Premium plan to play here.' : e.message === 'sign-in' ? 'Your Spotify sign-in expired. Connect again.' : 'Couldn’t start the music. Tap the song to try again.'); }
}
function bar(s) {
  if (s.error) return say(s.error); const was = now.song; now = { ...now, ...s, song: s.song ?? now.song, at: Date.now() }; if (now.song == null) return; const x = E.songs[now.song]; $('player').hidden = false; $('pt').textContent = x[0]; $('pa').textContent = x[1]; if (was !== now.song || !$('pc').firstChild) $('pc').replaceChildren(cover(now.song, x[0]));
  document.body.classList.toggle('playing', !now.paused); $('toggle').replaceChildren(svg(now.paused ? PLAY : PAUSE)); $('toggle').ariaLabel = now.paused ? 'Play' : 'Pause'; if (was !== now.song) draw();
  clearInterval(clock); const tick = () => $('prog').firstChild.style.width = now.duration ? Math.min(100, (now.position + (now.paused ? 0 : Date.now() - now.at)) / now.duration * 100) + '%' : '0'; tick(); if (!now.paused) clock = setInterval(tick, 500);
}
function connectSheet(i) {
  const f = el('input', { id: 'cid', placeholder: 'Client ID', value: Player.load().clientId || '', autocomplete: 'off', ariaLabel: 'Spotify Client ID' });
  sheet(el('h2', { textContent: Player.ready() ? 'Spotify is connected' : 'Play full songs' }), ...(Player.ready() ? [el('button', { className: 'soft', textContent: 'Disconnect', onclick: () => { Player.signOut(); location.reload(); } })] : [
    el('p', { textContent: 'In your Spotify developer dashboard, add this address as a Redirect URI and turn on the Web Playback SDK and Web API:' }), el('code', { textContent: Player.here() }), el('p', { textContent: 'Then enter your app’s Client ID, not the secret. You only do this once.' }), f, el('button', { className: 'main', textContent: 'Connect Spotify', onclick: () => /^[0-9a-f]{32}$/i.test(f.value.trim()) ? Player.signIn(f.value.trim()) : (f.focus(), f.setCustomValidity('A Client ID is 32 letters and numbers.'), f.reportValidity(), f.oninput = () => f.setCustomValidity('')) })]),
    i == null ? null : el('a', { className: 'soft', href: link(i), target: '_blank', rel: 'noopener', textContent: 'Open this song in Spotify instead' }));
}
$('spot').onclick = () => connectSheet(); $('toggle').onclick = () => Player.toggle(); $('next').onclick = () => Player.next(); $('prev').onclick = () => Player.prev(); Player.listen(bar);
$('tSongs').onclick = () => { tab = 'songs'; draw(); fresh(); }; $('tArtists').onclick = () => { tab = 'artists'; draw(); fresh(); }; $('depth').onchange = e => { S.depth = +e.target.value; refresh(); };
$('q').oninput = () => { if (!E) return; const h = E.search($('q').value, 7); $('hits').hidden = !$('q').value.trim(); $('hits').replaceChildren(...h.map(s => el('button', { type: 'button', className: 'row', onclick: () => add(s) }, pic(s, s.t === 'a'), text(label(s), s.t === 'a' ? 'Artist' : E.songs[s.i][1])))); if (!h.length) $('hits').append(el('p', { className: 't', style: 'padding:8px 12px;margin:0', textContent: 'No match. Try the artist’s name.' })); };
$('find').onsubmit = e => { e.preventDefault(); const h = E?.search($('q').value, 1); if (h?.length) add(h[0]); }; addEventListener('click', e => { if (!$('find').contains(e.target)) $('hits').hidden = true; });
$('paste').onclick = () => { const t = el('textarea', { id: 'pt2', placeholder: 'Artist - Song\nArtist', ariaLabel: 'Songs or artists' }); sheet(el('h2', { textContent: 'Paste a list' }), el('p', { textContent: 'One per line, as “Artist - Song” or just the artist.' }), t, el('button', { className: 'main', textContent: 'Make my mix', onclick: () => { const r = E.parse(t.value); if (!r.seeds.length) return t.focus(); S.seeds = r.seeds.map(ref); S.example = false; $('sheet').close(); refresh(); say(`Found ${r.seeds.length}.` + (r.missed.length ? ` Not found: ${r.missed.slice(0, 4).join(', ')}${r.missed.length > 4 ? '…' : ''}` : '')); } })); };
$('saved').onclick = () => { const s = list('saved').map(x => x.i); sheet(el('h2', { textContent: 'Saved songs' }), ...(s.length ? [el('div', {}, ...s.map(i => songRow(i, '', s))), el('button', { className: 'soft', textContent: 'Copy list', onclick: async e => { const b = e.target; try { await navigator.clipboard.writeText(s.map(i => E.songs[i][1] + ' - ' + E.songs[i][0]).join('\n')); b.textContent = 'Copied'; } catch { b.textContent = 'Couldn’t copy'; } } })] : [el('p', { textContent: 'Tap the heart on a song to keep it here.' })])); };
(async () => {
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch {}
  let msg = ''; try { if (await Player.finishSignIn()) msg = 'Spotify is connected. Tap a song to play it.'; } catch { msg = 'Spotify sign-in didn’t finish. Try connecting again.'; }
  try {
    const get = async f => { const r = await fetch('data/' + f + '?v=3'); if (!r.ok) throw 0; return r; }, [c, a, s] = await Promise.all([get('catalog.json').then(r => r.json()), get('artist.bin').then(r => r.arrayBuffer()), get('song.bin').then(r => r.arrayBuffer())]);
    E = Discovery.create(c, a, s); songId = new Map(E.songs.map((x, i) => [x[3], i])); artId = new Map(); E.artists.forEach((x, i) => { const o = artId.get(x[0]); if (o === undefined || E.artists[o][1] < x[1]) artId.set(x[0], i); });
  } catch { return say('The music data didn’t load. Check your connection and reload.'); }
  if (S.example && !S.seeds.length) S.seeds = E.parse('Portishead - Roads\nFrank Ocean\nFleetwood Mac - Dreams').seeds.map(ref);
  refresh(); say(msg || (S.example ? 'Here’s an example. Search for something you love to start yours.' : '')); Player.start();
})();
}
