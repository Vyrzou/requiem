// Requiem listen along. The link holds the song, when it started, and a few songs after it,
// so this page always knows where your friend is and can play the same moment.
const $ = id => document.getElementById(id), q = new URLSearchParams(location.hash.slice(1));
const ICON = { play: 'M7 4.5v15l12-7.5z', pause: 'M6.5 5h3v14h-3zm8 0h3v14h-3z', vol: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4 4 0 0 1 0 6m2.5-8.5a8 8 0 0 1 0 11', mute: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5m0-5-5 5', out: 'M14 5h5v5m0-5-8 8M17 14v4a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18V8a1.5 1.5 0 0 1 1.5-1.5H10' };
function icon(n) { const N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'), p = document.createElementNS(N, 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', ICON[n]); s.append(p); if (n === 'play' || n === 'pause') s.classList.add('solid'); return s; }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const time = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const wait = (ms, p) => Promise.race([p, new Promise(r => setTimeout(r, ms, null))]);
const json = url => wait(9000, fetch(url).then(r => r.ok ? r.json() : null).catch(() => null));

// ---------- the songs ----------
let start = +q.get('s') || 0;
let held = null; // how far in your friend stopped, while they're on pause
let list = [q.get('v') + '.' + (q.get('d') || 0), ...(q.get('q') || '').split(',')].map(x => /^([\w-]{11})\.(\d{1,5})$/.exec(x)).filter(Boolean).map(m => ({ id: m[1], dur: +m[2], title: '', artist: '', art: '' }));
if (list[0]) {
  list[0].title = (q.get('t') || '').slice(0, 100); list[0].artist = (q.get('a') || '').slice(0, 100);
  const c = q.get('c') || ''; if (/^[\w./-]{10,160}$/.test(c) && !c.includes('..')) list[0].art = `https://is1-ssl.mzstatic.com/image/thumb/${c}/600x600bb.jpg`;
}
// The song playing right now and how far in it is, or null once they've all ended.
function where() {
  if (held !== null && list[0]) return { i: 0, s: list[0], at: held };
  let t = Math.max(0, Date.now() / 1000 - start);
  for (let i = 0; i < list.length; i++) { const s = list[i]; if (!s.dur || t < s.dur) return { i, s, at: t }; t -= s.dur; }
  return null;
}
const tight = s => String(s || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const bare = t => t.replace(/[([].*?[)\]]/g, '').replace(/ - .*(remaster|version|edit|mix|live).*$/i, '').replace(/\s+(ft|feat)\.? .*$/i, '').trim() || t;
const thumb = s => `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg`;
// Fills in a song's name and cover. The link only names the first one.
function know(s) {
  return s.known ||= (async () => {
    if (!s.title) {
      const r = await json('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + s.id));
      let t = r?.title || 'Next song', a = (r?.author_name || '').replace(/ - Topic$|VEVO$/i, '');
      const m = /^(.+?)\s+[-–|]\s+(.+)$/.exec(t); if (m) { a = m[1]; t = m[2]; }
      s.title = bare(t); s.artist = a;
    }
    if (!s.art) {
      const r = await json('https://itunes.apple.com/search?entity=song&limit=8&term=' + encodeURIComponent(bare(s.title) + ' ' + s.artist)), want = tight(bare(s.title));
      const hit = (r?.results || []).filter(x => tight(bare(x.trackName || '')) === want && (!s.dur || Math.abs(x.trackTimeMillis / 1000 - s.dur) < 12))[0];
      s.art = hit ? hit.artworkUrl100.replace(/\/\d+x\d+bb/, '/600x600bb') : thumb(s);
    }
    return s;
  })();
}

// ---------- lyrics ----------
function words(s) {
  return s.words ||= know(s).then(async () => {
    const artist = s.artist.split(',')[0].trim(), title = bare(s.title), want = tight(title), who = tight(artist);
    const look = async p => (await json('https://lrclib.net/api/search?' + new URLSearchParams(p)) || []).filter(x => !x.instrumental && (x.syncedLyrics || x.plainLyrics) && tight(bare(x.trackName || '')) === want && (a => a.includes(who) || who.includes(a))(tight(x.artistName)));
    let r = await look({ track_name: title, artist_name: artist }); if (!r.length) r = await look({ q: title + ' ' + artist });
    const off = x => s.dur ? Math.abs(x.duration - s.dur) : 0;
    const same = r.filter(x => off(x) <= 4).sort((a, b) => !!b.syncedLyrics - !!a.syncedLyrics || off(a) - off(b))[0], any = same || r.sort((a, b) => off(a) - off(b))[0];
    if (!any) return null;
    if (same?.syncedLyrics) {
      const lines = []; for (const l of same.syncedLyrics.split('\n')) { const m = /^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/.exec(l); if (m) lines.push({ t: m[1] * 60 + +m[2], text: m[3] || '♪' }); }
      if (lines.length) return { lines };
    }
    return { plain: any.plainLyrics || any.syncedLyrics.replace(/^\[[^\]]*\]\s*/gm, '') };
  });
}

// ---------- what's on screen ----------
let tab = 'lyrics', lines = null, line = -2, panelFor = '', now = -1, touched = 0;
// Puts a picture in a box and fades it in over the last one.
function fade(box, src) {
  const img = el('img'); img.alt = ''; img.src = src; img.onerror = () => { img.onerror = null; img.src = thumb(list[Math.max(0, now)]); };
  img.onload = () => { img.offsetWidth; img.classList.add('in'); setTimeout(() => { while (box.firstChild && box.firstChild !== img) box.firstChild.remove(); }, 1800); };
  box.append(img);
}
async function show(w) {
  const s = w.s, i = now = w.i; panelFor = ''; lines = null;
  $('title').textContent = s.title || ' '; $('artist').textContent = s.artist || ' '; $('len').textContent = s.dur ? time(s.dur) : '';
  $('out').href = 'https://www.youtube.com/watch?v=' + s.id;
  panel();
  // If the cover takes a while to find, use the video's picture for now.
  if (!s.art) setTimeout(() => { if (list[now] === s && !s.art) { fade($('covers'), thumb(s)); fade($('glow'), thumb(s)); } }, 1500);
  await know(s); if (list[now] !== s) return;
  $('title').textContent = s.title; $('artist').textContent = s.artist; document.title = s.title + ' - ' + s.artist;
  fade($('covers'), s.art); fade($('glow'), s.art.replace('600x600bb', '200x200bb'));
  if (tab === 'next') { panelFor = ''; panel(); }
  upNext();
}
function upNext() {
  const i = now;
  for (const x of list.slice(i + 1)) know(x).then(() => { if (tab === 'next') { panelFor = ''; panel(); } });
  if (list[i + 1]) words(list[i + 1]);
}
async function panel() {
  const want = tab + now; if (panelFor === want) return; panelFor = want;
  const box = $('panel'), s = list[now]; if (!s) return;
  if (tab === 'next') {
    lines = null; const d = el('div', 'queue');
    list.forEach((x, i) => {
      const row = el('div', 'q' + (i === now ? ' now' : i < now ? ' done' : '')), img = el('img'), t = el('div'); img.alt = ''; img.src = x.art ? x.art.replace('600x600bb', '120x120bb') : thumb(x);
      t.append(el('b', '', x.title || 'Loading'), el('small', '', x.artist)); row.append(img, t, el('span', '', x.dur ? time(x.dur) : '')); d.append(row);
    });
    if (list.length === 1) d.append(el('p', 'say', 'Nothing lined up after this one yet.'));
    return box.replaceChildren(d);
  }
  box.replaceChildren(el('p', 'say', 'Finding the lyrics'));
  const r = await words(s); if (panelFor !== want) return;
  lines = null; line = -2;
  if (!r) return box.replaceChildren(el('p', 'say', 'No lyrics for this one. Just listen.'));
  const d = el('div', r.lines ? 'words' : 'words plain');
  if (r.lines) { lines = r.lines.map(x => ({ t: x.t, e: el('p', '', x.text) })); d.append(...lines.map(x => x.e)); }
  else d.append(...r.plain.split('\n').map(x => el('p', '', x || ' ')));
  box.replaceChildren(d); box.scrollTop = 0; tick();
}
function follow(at) {
  if (!lines) return;
  let n = -1; while (n + 1 < lines.length && lines[n + 1].t <= at + .25) n++;
  if (n === line) return; const first = line === -2; line = n;
  lines.forEach((x, i) => { x.e.classList.toggle('cur', i === n); x.e.style.setProperty('--d', Math.min(5, Math.abs(i - Math.max(0, n)))); });
  const e = lines[Math.max(0, n)].e, box = $('panel');
  if (Date.now() - touched > 4000) box.scrollTo({ top: e.offsetTop - box.clientHeight * .38 + e.offsetHeight / 2, behavior: first ? 'auto' : 'smooth' });
}
for (const ev of ['wheel', 'touchmove']) $('panel').addEventListener(ev, () => { touched = Date.now(); }, { passive: true });
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('sel', x === b)); panelFor = ''; panel(); });
document.querySelectorAll('#mode button').forEach(b => b.onclick = () => { document.body.classList.toggle('film', b.dataset.m === 'video'); document.querySelectorAll('#mode button').forEach(x => x.classList.toggle('sel', x === b)); });

// ---------- playing ----------
let yt, ready = false, joined = false, paused = false, over = false, nudged = 0;
let volume = 70, quiet = false; try { const v = parseInt(localStorage.getItem('requiem-volume')); if (v >= 0 && v <= 100) volume = v; } catch {}
function load(w) { nudged = Date.now(); yt.loadVideoById({ videoId: w.s.id, startSeconds: w.at }); sound(); }
function sound() { if (ready) { if (quiet) yt.mute(); else yt.unMute(); yt.setVolume(volume); } $('vol').value = quiet ? 0 : volume; $('vol').style.setProperty('--p', (quiet ? 0 : volume) + '%'); $('mute').replaceChildren(icon(quiet || !volume ? 'mute' : 'vol')); $('mute').ariaLabel = quiet ? 'Unmute' : 'Mute'; }
function look() {
  const go = joined && !paused && !over && held === null; document.body.classList.toggle('on', go); document.body.classList.toggle('wait', !joined);
  $('play').replaceChildren(icon(go ? 'pause' : 'play')); $('play').ariaLabel = go ? 'Pause' : 'Back to live';
  $('live').classList.toggle('off', over || held !== null || (joined && !go)); $('live').lastElementChild.textContent = over ? (KEY ? 'Waiting' : 'Ended') : held !== null ? 'Your friend paused' : !joined ? 'Live' : go ? 'In sync' : 'Paused';
}
function finish(text) { over = true; $('note').textContent = text; $('join').disabled = true; $('join').textContent = KEY ? 'Waiting for the next song' : 'Ended'; $('play').hidden = true; try { yt?.stopVideo(); } catch {} look(); }
function toggle() {
  if (over) return;
  if (joined && !paused && held !== null) { $('note').textContent = 'Your friend paused. It carries on when they do.'; return; }
  if (!joined || paused || held !== null) { const w = where(); if (!w) return tick(); joined = true; paused = false; $('note').textContent = ''; if (w.i !== now) show(w); load(w); }
  else { paused = true; yt.pauseVideo(); }
  look();
}
function tick() {
  if (over) return; const w = where();
  if (!w) { // give the next song a moment to come through
    if (KEY) { endAt ||= Date.now(); if (Date.now() - endAt < 4000) return; now = -1; return finish('Your friend\u2019s next song will start here.'); }
    return finish('That was the last song. Press Listen along on Discord again to join back in.');
  }
  endAt = 0;
  if (w.i !== now) { show(w); look(); if (joined && !paused && held === null) load(w); else if (joined && yt.getPlayerState?.() === 1) yt.pauseVideo(); }
  $('at').textContent = time(w.at); $('fill').style.transform = `scaleX(${w.s.dur ? Math.min(1, w.at / w.s.dur) : 0})`;
  if (!joined && ready) $('join').textContent = 'Join in at ' + time(w.at);
  follow(w.at);
  // Stays with your friend: jumps back if it drifts, but not over and over on a slow connection.
  if (joined && held !== null && yt.getPlayerState?.() === 1) yt.pauseVideo();
  if (joined && !paused && held === null && yt.getPlayerState?.() === 1 && Date.now() - nudged > 8000 && Math.abs(yt.getCurrentTime() - w.at) > 2.5) { nudged = Date.now(); yt.seekTo(w.at + .3, true); }
}
$('join').onclick = $('play').onclick = toggle;
$('vol').oninput = e => { volume = +e.target.value; quiet = false; sound(); try { localStorage.setItem('requiem-volume', volume); } catch {} };
$('mute').onclick = e => { e.preventDefault(); quiet = !quiet; sound(); };
$('out').append(icon('out'));
addEventListener('keydown', e => { if (e.key === ' ' && ready && !/BUTTON|INPUT|A/.test(e.target.tagName)) { e.preventDefault(); toggle(); } });
addEventListener('hashchange', () => location.reload());

// ---------- hearing from your friend ----------
// Requiem passes on every skip, pause and jump as a locked note. The key is in the link, so only people with the link can read it.
const KEY = /^[\w-]{22}$/.test(q.get('k') || '') ? q.get('k') : '';
let heard = 0, endAt = 0;
async function hear() {
  if (!KEY || !window.crypto?.subtle) return;
  const sha = s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)), room = [...new Uint8Array(await sha('room' + KEY))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
  const lock = await crypto.subtle.importKey('raw', await sha('lock' + KEY), 'AES-GCM', false, ['decrypt']);
  const open = () => {
    const es = new EventSource('https://ntfy.sh/rq' + room + '/sse?since=latest');
    es.onmessage = async e => {
      try { const b = Uint8Array.from(atob(JSON.parse(e.data).message), c => c.charCodeAt(0)); apply(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, lock, b.slice(12))))); } catch {}
    };
    es.onerror = () => { if (es.readyState === 2) setTimeout(open, 20000); };
  };
  open();
}
function apply(m) {
  if (!(m.n > heard) || !Array.isArray(m.l)) return;
  const fresh = m.l.slice(0, 8).filter(x => /^[\w-]{11}$/.test(x.v) && x.d > 0); if (!fresh.length) return;
  heard = m.n; const before = list[now], was = held !== null;
  const made = fresh.map(x => { const s = list.find(y => y.id === x.v) || { id: x.v, title: '', artist: '', art: '' }; s.dur = x.d;
    if (x.t && !s.named) { s.named = true; s.title = String(x.t); s.artist = String(x.a || ''); if (/^[\w./-]{10,160}$/.test(x.c || '') && !x.c.includes('..')) s.art = `https://is1-ssl.mzstatic.com/image/thumb/${x.c}/600x600bb.jpg`; s.known = s.words = null; }
    return s; });
  list = made; start = m.s / 1000; held = typeof m.p === 'number' ? m.p : null; nudged = 0; endAt = 0;
  const w = where(), revived = over; over = false; $('play').hidden = false; $('join').disabled = !ready; $('note').textContent = '';
  if (w && w.s === before && !revived) {
    now = w.i; if (tab === 'next') { panelFor = ''; panel(); } upNext();
    if (was && held === null && joined && !paused) load(w);
  } else now = -1;
  if (held !== null && joined) try { yt.pauseVideo(); } catch {}
  tick(); look();
}

if (!list.length || !start) { $('empty').hidden = false; $('emptyText').textContent = q.size ? 'This link is missing its song. Press Listen along on Discord again.' : 'Press Listen along on a friend\u2019s Discord status to hear what they\u2019re playing, at the same moment.'; }
else if (!where() && !KEY) { $('empty').hidden = false; $('emptyText').textContent = 'That song has ended. Press Listen along on Discord again to join back in.'; }
else {
  sound(); look(); hear(); const w = where(); if (w) show(w); tick(); setInterval(tick, 250);
  window.onYouTubeIframeAPIReady = () => { yt = new YT.Player('yt', { width: '100%', height: '100%', playerVars: { playsinline: 1, controls: 0, rel: 0, disablekb: 1, iv_load_policy: 3, origin: location.origin }, events: {
    onReady() { ready = true; $('join').disabled = over; sound(); tick(); },
    onStateChange(e) { if (!joined || over) return; if (e.data === 1) try { yt.unloadModule('captions'); } catch {}
      if (e.data === 1 && paused) { paused = false; look(); } if (e.data === 2 && !paused && held === null) { const w = where(); if (w && (!w.s.dur || w.s.dur - w.at > 4)) { paused = true; look(); } } },
    onError() { if (joined) $('note').textContent = 'YouTube won\u2019t play this one here. Open it on YouTube instead.'; } } }); };
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
}
