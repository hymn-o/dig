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
      sdk.addListener('player_state_changed', s => { if (!s) return on({ paused: true }); const t = s.track_window.current_track, id = [t.id, t.linked_from?.id].find(x => queue.some(q => q.ids.includes(x))); on({ paused: s.paused, position: s.position, duration: s.duration, song: queue.find(q => q.ids.includes(id))?.song }); });
      sdk.connect();
    };
    document.head.append(Object.assign(document.createElement('script'), { src: 'https://sdk.scdn.co/spotify-player.js', onerror: () => on({ error: 'Couldn’t reach Spotify. Check your connection.' }) }));
  }
  function wake() { if (sdk && !activated) { sdk.activateElement?.(); activated = true; } } // iPhones need this inside a tap
  async function play(list) { // [{song, ids:[spotify track ids]}], first one plays now
    wake(); start(); await Promise.race([start.done, new Promise((_, n) => setTimeout(() => n(Error('timeout')), 12e3))]); queue = list;
    const r = await fetch(API + 'me/player/play?device_id=' + encodeURIComponent(device), { method: 'PUT', headers: { Authorization: 'Bearer ' + await access(), 'Content-Type': 'application/json' }, body: JSON.stringify({ uris: list.map(q => 'spotify:track:' + q.ids[0]) }) });
    if (!r.ok) throw Error(r.status === 403 ? 'premium' : 'play ' + r.status);
  }
  return { signIn, finishSignIn, ready, start, wake, play, load, save, here, toggle: () => { wake(); return sdk?.togglePlay(); }, next: () => sdk?.nextTrack(), prev: () => sdk?.previousTrack(), seek: ms => sdk?.seek(ms), listen: f => on = f, signOut: () => { sdk?.disconnect(); save({ access: null, refresh: null }); } };
})();
