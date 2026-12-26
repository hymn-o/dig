// Spotify playback: signs in from the browser (no secret), plays full songs through the Web Playback SDK. Needs Premium.
const Player = (() => {
  const K = 'dig-spotify', AUTH = 'https://accounts.spotify.com/', API = 'https://api.spotify.com/v1/', here = () => location.origin + location.pathname;
  const load = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch { return {}; } }, save = o => { try { localStorage.setItem(K, JSON.stringify({ ...load(), ...o })); } catch {} };
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  let sdk, device, on = () => {}, queue = [], activated = false;
  async function signIn(clientId) {
    const verifier = b64(crypto.getRandomValues(new Uint8Array(48))), state = b64(crypto.getRandomValues(new Uint8Array(12))); save({ clientId, verifier, state });
    const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    location.href = AUTH + 'authorize?' + new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: here(), state, code_challenge_method: 'S256', code_challenge: challenge, scope: 'streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state' });
  }
  async function token(body) {
    const r = await fetch(AUTH + 'api/token', { method: 'POST', body: new URLSearchParams({ client_id: load().clientId, ...body }) }); if (!r.ok) throw Error('sign-in');
    const d = await r.json(); save({ access: d.access_token, until: Date.now() + (d.expires_in - 60) * 1e3, ...(d.refresh_token ? { refresh: d.refresh_token } : {}) }); return d.access_token;
  }
  let renewing; const access = async () => { const s = load(); if (s.access && s.until > Date.now()) return s.access; if (!s.refresh) throw Error('sign-in'); return renewing ??= token({ grant_type: 'refresh_token', refresh_token: s.refresh }).finally(() => renewing = null); };
  async function finishSignIn() { // returns true after coming back from Spotify
    const q = new URLSearchParams(location.search); if (!q.has('code') && !q.has('error')) return false; history.replaceState(null, '', here()); const s = load();
    if (q.has('error') || q.get('state') !== s.state) throw Error('sign-in'); await token({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: here(), code_verifier: s.verifier }); save({ verifier: null, state: null }); return true;
  }
  const ready = () => !!load().refresh;
  function start() {
    if (sdk || !ready()) return; let ok; const made = new Promise(r => ok = r); start.done = made;
    window.onSpotifyWebPlaybackSDKReady = () => {
      sdk = new Spotify.Player({ name: 'Dig', volume: .8, getOAuthToken: cb => access().then(cb, () => on({ error: 'Your Spotify sign-in expired. Connect again.' })) });
      sdk.addListener('ready', e => { device = e.device_id; ok(); }); sdk.addListener('not_ready', () => device = null);
      sdk.addListener('account_error', () => on({ error: 'Spotify says this account can’t play here. It needs regular Premium.' }));
      sdk.addListener('authentication_error', () => { save({ refresh: null, access: null }); on({ error: 'Spotify sign-in failed. Connect again.' }); });
      sdk.addListener('initialization_error', () => on({ error: 'This browser can’t play Spotify.' }));
      sdk.addListener('playback_error', () => on({ error: 'Spotify couldn’t play that song.' })); sdk.addListener('autoplay_failed', () => on({ error: 'Tap play to start the music.' }));
      sdk.addListener('player_state_changed', s => { if (!s) return on({ paused: true }); const t = s.track_window.current_track, id = [t.id, t.linked_from?.id].find(x => queue.some(q => q.ids.includes(x))); const song = queue.find(q => q.ids.includes(id))?.song; if (song !== undefined && !s.loading) heard?.(song); on({ paused: s.paused, position: s.position, duration: s.duration, song }); });
      sdk.connect();
    };
    document.head.append(Object.assign(document.createElement('script'), { src: 'https://sdk.scdn.co/spotify-player.js', onerror: () => on({ error: 'Couldn’t reach Spotify. Check your connection.' }) }));
  }
  function wake() { if (sdk && !activated) { sdk.activateElement?.(); activated = true; } } // iPhones need this inside a tap
  const api = async (path, o = {}) => fetch(API + path, { ...o, headers: { Authorization: 'Bearer ' + await access(), ...(o.body ? { 'Content-Type': 'application/json' } : {}) } });
  // Spotify silently skips tracks that are gone or not licensed in the listener's country, so find a version that plays first.
  const plain = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s*[(\[].*?[)\]]|\s+-\s.*$/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
  const found = new Map(), bad = new Set();   // song -> { uri, ids } or null when Spotify has no playable version
  const keep = t => ({ uri: t.uri || 'spotify:track:' + t.id, ids: [t.id, t.linked_from?.id].filter(Boolean) });
  async function check(list) {                // [{song, title, artist, ids}] in bulk; leaves a song unset if nothing on its list plays
    const need = list.filter(q => !found.has(q.song) && q.ids.length), all = [...new Set(need.flatMap(q => q.ids.slice(0, 5)))], ok = new Map();
    for (let i = 0; i < all.length; i += 50) {
      const part = all.slice(i, i + 50), r = await api('tracks?market=from_token&ids=' + part.join(',')); if (!r.ok) return;
      (await r.json()).tracks.forEach((t, k) => { if (t && t.is_playable !== false) ok.set(part[k], t); });
    }
    for (const q of need) { const id = q.ids.find(x => ok.has(x) && !bad.has(x)); if (id) found.set(q.song, { ...keep(ok.get(id)), from: id }); }
  }
  async function hunt(q) {                    // look the song up by name
    if (found.has(q.song)) return; const words = plain(q.title), who = plain(q.artist.split(/\s+(?:feat\.?|ft\.?|with|x|&)\s+|,/i)[0]);
    const r = await api('search?type=track&limit=10&market=from_token&q=' + encodeURIComponent(q.title.replace(/["()\[\]]/g, ' ') + ' ' + q.artist)); if (!r.ok) return;
    const t = (await r.json()).tracks.items.find(t => t && t.is_playable !== false && !bad.has(t.id) && plain(t.name) === words && t.artists.some(a => plain(a.name).includes(who) || who.includes(plain(a.name)))); found.set(q.song, t ? { ...keep(t), from: t.id } : null);
  }
  let turn = 0, heard = null;
  async function play(list) { // first one plays now; resolves to false if Spotify has no playable version of it
    const mine = ++turn; wake(); start(); await Promise.race([start.done, new Promise((_, n) => setTimeout(() => n(Error('timeout')), 12e3))]);
    for (let go = 0; go < 3; go++) {
      await check(list); await hunt(list[0]); if (mine !== turn) return true;
      const first = found.get(list[0].song) || (found.has(list[0].song) ? null : list[0].ids.map(id => keep({ id })).find(x => !bad.has(x.ids[0]))); if (!first) return false;
      queue = [{ song: list[0].song, ...first }, ...list.slice(1).filter(q => found.get(q.song)).map(q => ({ song: q.song, ...found.get(q.song) }))]; heard = null; const got = new Promise(r => { heard = r; });
      const r = await api('me/player/play?device_id=' + encodeURIComponent(device), { method: 'PUT', body: JSON.stringify({ uris: queue.map(q => q.uri), offset: { position: 0 } }) });
      if (!r.ok) throw Error(r.status === 403 ? 'premium' : 'play ' + r.status); if (!go) api('me/player/shuffle?state=false&device_id=' + encodeURIComponent(device), { method: 'PUT' }).catch(() => {});
      const song = await Promise.race([got, new Promise(r => setTimeout(r, 4e3))]); if (mine !== turn || song === undefined || song === list[0].song) return true;
      first.ids.forEach(x => bad.add(x)); if (first.from) bad.add(first.from); found.delete(list[0].song);   // skipped anyway: try another version
    }
    return false;
  }
  const user = f => () => { turn++; return f(); };
  return { signIn, finishSignIn, ready, start, wake, play, check, load, save, here, toggle: () => { wake(); return sdk?.togglePlay(); }, next: user(() => sdk?.nextTrack()), prev: user(() => sdk?.previousTrack()), seek: ms => sdk?.seek(ms), listen: f => on = f, signOut: () => { sdk?.disconnect(); save({ access: null, refresh: null }); } };
})();
