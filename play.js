(() => {
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WORD = { GK: 'goalkeeper', DEF: 'defender', MID: 'midfielder', ATT: 'attacker' };
const path = location.pathname.replace(/\/$/, '') || '/play';
const view = path === '/play/puzzle' ? 'puzzle' : path === '/play/predict' ? 'predict' : path === '/play/manager' ? 'manager' : path === '/play/xi' ? 'xi' : path === '/play/tables' ? 'tables' : 'hub';
['hub', 'puzzle', 'predict', 'manager', 'xi', 'tables'].forEach(id => { const el = $(id); if (el) el.hidden = id !== view; });

const store = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
function pid() {
  let id = store.get('wtfc-pid', '');
  if (typeof id !== 'string') id = '';
  try { const raw = localStorage.getItem('wtfc-pid'); if (raw && /^[0-9a-f-]{36}$/i.test(raw)) id = raw; } catch (e) {}
  if (!/^[0-9a-f-]{36}$/i.test(id)) { id = crypto.randomUUID(); store.set('wtfc-pid', id); }
  return id;
}
function headers() { return { 'Content-Type': 'application/json', 'X-Play-Id': pid() }; }
async function api(url, opt) {
  const r = await fetch(url, Object.assign({ headers: headers(), credentials: 'same-origin' }, opt || {}));
  let d = {};
  try { d = await r.json(); } catch (e) { d = { ok: false }; }
  d.status = r.status;
  return d;
}
function realName(s, squad) {
  const t = String(s || '').trim().toLowerCase();
  if (/\b(mr|mrs|miss|ms|sir)\b/.test(t)) return true;
  return (squad || []).some(p => {
    const full = String(p.fullName || '').toLowerCase();
    const name = String(p.name || '').toLowerCase();
    const parts = full.split(/\s+/).filter(Boolean);
    return (full && t === full) || (name && t === name) || (parts.length > 1 && parts.every(part => t.includes(part)));
  });
}
function nickOk(id, squad) {
  const v = $(id).value.trim();
  const bad = !v ? '' : (window.WTFCrude && WTFCrude(v)) || realName(v, squad) ? 'Please choose a nickname, not a real name, and keep it clean.' : '';
  const box = $(id + 'b'); if (box) { box.hidden = !bad; box.textContent = bad; }
  return !bad;
}
function showSponsor(id, s) {
  const el = $(id); if (!el) return;
  if (!s || (!s.logo && !s.name)) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ''}<div><b>${esc(s.name || 'Season sponsor')}</b><small class="note">Season sponsor</small></div>`;
}
function matchCard(el, m, empty) {
  if (!el) return;
  if (!m) { el.innerHTML = `<div><b>${empty || 'No match scheduled yet'}</b><small>You can still play.</small></div>`; return; }
  el.innerHTML = `${m.logo ? `<img src="${esc(m.logo)}" alt="" onerror="this.remove()">` : ''}<div><b>${m.home ? 'v' : 'Away to'} ${esc(m.opponent)}</b><small>${esc(m.dateLabel)} ${esc(m.time || '')} · ${esc(m.league || '')}</small></div>`;
}
function table(rows) {
  if (!rows || !rows.length) return '<p class="note">No scored predictions yet.</p>';
  return `<table class="board"><thead><tr><th>#</th><th>Nickname</th><th>Points</th><th>Played</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.rank}</td><td>${esc(r.nickname)}</td><td>${r.points}</td><td>${r.played}</td></tr>`).join('')}</tbody></table>`;
}
function leagueTable(rows, shield) {
  if (!rows || !rows.length) return '<p class="note">No scored games in this table yet.</p>';
  return `<table class="board"><thead><tr><th>#</th><th>Nickname</th><th>Played</th><th>Points</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.you ? 'you' : ''}"><td>${r.rank}</td><td><span class="who">${esc(r.nickname)}${r.you ? ' · You' : ''}</span>${shield ? `<span class="sub">Puzzle ${r.puzzle || 0} · Predictor ${r.predictor || 0} · Manager ${r.manager || 0}</span>` : ''}</td><td>${r.played}</td><td>${r.points}</td></tr>`).join('')}</tbody></table>`;
}

let squad = [], matches = 0, fixture = null, status = null;
const by = n => squad.find(p => p.name === n);
const pic = p => window.WTFC ? WTFC.local(p.photo) : '';

async function boot() {
  pid();
  try { status = await api('/api/play/status'); } catch (e) { status = { ok: false }; }
  try {
    const d = await fetch('/content/squad.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject());
    matches = d.matches || 0; squad = (d.players || []).filter(p => p && p.name).sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
  } catch (e) { squad = []; }
  if (view === 'hub') hub();
  if (view === 'puzzle') puzzle();
  if (view === 'predict') predict();
  if (view === 'manager') manager();
  if (view === 'xi') xi();
  if (view === 'tables') tables();
}

function hub() {
  matchCard($('hubgame'), status && status.next);
  if (status && status.nextHome) $('hubhome').innerHTML = `Next home match: <a href="/match/${esc(status.nextHome.id)}">${esc(status.nextHome.opponent)} on ${esc(status.nextHome.dateLabel)}</a>.`;
  if (status && status.store && status.store !== 'd1') { $('hubstore').hidden = false; $('hubstore').textContent = 'Leaderboards and saved predictions will appear once Play It storage is ready. The team picker and daily puzzle still work on this device.'; }
  const nick = store.get('wtfc-nick', '');
  if (nick) $('nick').value = nick;
  $('nickgo').onclick = async () => {
    if (!nickOk('nick', squad)) return;
    const d = await api('/api/play/session', { method: 'POST', body: JSON.stringify({ nickname: $('nick').value.trim() }) });
    if (!d.ok) { $('nickb').hidden = false; $('nickb').textContent = d.error || 'Could not save that nickname.'; return; }
    store.set('wtfc-nick', d.nickname); $('nick').value = d.nickname;
  };
  $('nicknew').onclick = async () => {
    const d = await api('/api/play/session');
    if (d.ok) { store.set('wtfc-nick', d.nickname); $('nick').value = d.nickname; }
  };
}

async function puzzle() {
  const d = await api('/api/play/puzzle');
  $('puzzdate').textContent = d.todayLabel ? `Puzzle for ${d.todayLabel}` : "Today's puzzle";
  showSponsor('puzzspon', d.sponsors);
  if (d.unavailable || d.store === 'local') { $('puzzmsg').hidden = false; $('puzzmsg').textContent = d.error || 'Your streak is saved on this device until Play It storage is ready.'; }
  const p = d.puzzle;
  if (!p) { $('puzzbox').innerHTML = '<div class="need">Today\'s puzzle could not be loaded. Please refresh.</div>'; return; }
  const local = store.get('wtfc-puzzle', {});
  const done = d.saved || local[p.date];
  $('streak').textContent = `Streak: ${d.streak || local.streak || 0} day${(d.streak || local.streak || 0) === 1 ? '' : 's'}`;
  const finish = (correct, answer, streak) => {
    local[p.date] = { correct, answer }; local.streak = streak; store.set('wtfc-puzzle', local);
    $('streak').textContent = `Streak: ${streak} day${streak === 1 ? '' : 's'}`;
    $('puzzshare').hidden = false;
    $('puzzmsg').hidden = false;
    $('puzzmsg').textContent = correct ? 'Correct. Come back tomorrow for a new puzzle.' : `Not this time. The answer was ${answer}.`;
    window.__puzzleShare = { title: p.title, result: correct ? 'Solved' : 'Played', streak, dateLabel: d.todayLabel, text: `Daily Point puzzle ${d.todayLabel}: ${correct ? 'solved' : 'played'}. Streak ${streak}. Free to play at warrenpointtownfc.co.uk/play/puzzle #BackThePoint`, sponsor: d.sponsors };
  };
  if (done) finish(!!done.solved || !!done.correct, done.answer || '', d.streak || local.streak || 1);
  if (p.type === 'guess' || p.type === 'history') {
    $('puzzbox').innerHTML = `${p.clues ? `<ol>${p.clues.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}<p>${esc(p.prompt)}</p><div class="opts">${(p.options || []).map(o => `<button type="button" data-g="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  } else {
    $('puzzbox').innerHTML = `<p>${esc(p.prompt)}</p><p>${esc(p.left.name)}: ${esc(p.left.value)}</p><div class="opts"><button type="button" data-g="${esc(p.left.name)}">${esc(p.left.name)} has more</button><button type="button" data-g="${esc(p.right.name)}">${esc(p.right.name)} has more</button></div>`;
  }
  if (!done) $('puzzbox').onclick = async e => {
    const b = e.target.closest('button[data-g]'); if (!b) return;
    const res = await api('/api/play/puzzle', { method: 'POST', body: JSON.stringify({ guess: b.dataset.g }) });
    if (res.ok) finish(res.correct, res.answer, res.streak);
    else {
      const localAns = store.get('wtfc-puzzle-ans-' + p.date, null);
      finish(false, localAns || 'saved on this device', (local.streak || 0) + 1);
      $('puzzmsg').textContent = res.error || 'Saved on this device. The answer will show when storage is ready.';
    }
  };
  $('puzztext').onclick = async () => { const s = window.__puzzleShare; if (!s) return; try { if (navigator.share) await navigator.share({ text: s.text }); else await navigator.clipboard.writeText(s.text); } catch (e) {} };
  $('puzzcard').onclick = async () => {
    const s = window.__puzzleShare; if (!s || !window.WTFC) return;
    const b = await WTFC.puzzleCard(s); window.__puzzleBlob = b; $('ppic').src = URL.createObjectURL(b); $('pout').showModal();
  };
  $('pshare').onclick = () => window.__puzzleBlob && WTFC.share(window.__puzzleBlob, 'daily-point-puzzle.jpg', window.__puzzleShare.text);
  $('psave').onclick = () => window.__puzzleBlob && WTFC.save(window.__puzzleBlob, 'daily-point-puzzle.jpg');
}

async function predict() {
  const d = await api('/api/play/predict');
  showSponsor('predspon', d.sponsors);
  matchCard($('predgame'), d.match, 'No upcoming match to predict');
  if (d.nextHome) $('predhome').innerHTML = `Next home match: <a href="/match/${esc(d.nextHome.id)}">${esc(d.nextHome.opponent)} on ${esc(d.nextHome.dateLabel)}</a>.`;
  if (d.match) $('predmatch').href = '/match/' + d.match.id;
  if (!d.ok) { $('predmsg').hidden = false; $('predmsg').textContent = d.error || 'Predictions need Play It storage. Please try again later.'; $('predform').hidden = true; }
  if (d.match && d.match.locked) { $('predform').hidden = true; $('predmsg').hidden = false; $('predmsg').textContent = 'Predictions locked at kick-off.'; }
  if (d.mine) { $('predform').home.value = d.mine.home_goals; $('predform').away.value = d.mine.away_goals; }
  $('predform').onsubmit = async e => {
    e.preventDefault();
    const res = await api('/api/play/predict', { method: 'POST', body: JSON.stringify({ match: d.match && d.match.id, home: +e.target.home.value, away: +e.target.away.value }) });
    $('predmsg').hidden = false; $('predmsg').textContent = res.ok ? `Saved: Warrenpoint Town ${res.home}–${res.away}` : (res.error || 'Could not save that prediction.');
  };
  const month = await api('/api/play/predict?board=month');
  const season = await api('/api/play/predict?board=season');
  $('monthboard').innerHTML = month.ok ? table(month.board) : `<p class="note">${esc(month.error || 'Leaderboard unavailable.')}</p>`;
  $('seasonboard').innerHTML = season.ok ? table(season.board) : `<p class="note">${esc(season.error || 'Leaderboard unavailable.')}</p>`;
}

function manager() {
  let st = { f: '4-4-2', p: Array(11).fill(null) };
  let match = null, sponsor = null, made = null, at = 0;
  const draw = () => {
    $('mforms').innerHTML = Object.keys(WTFC.FORMATIONS).map(f => `<button type="button" data-f="${f}" aria-pressed="${f === st.f}">${f}</button>`).join('');
    $('mpitch').innerHTML = WTFC.slots(st.f).map((s, i) => { const p = st.p[i] && by(st.p[i]);
      return `<button type="button" class="slot${p ? ' on' + (pic(p) ? '' : ' nop') : ''}" data-i="${i}" style="left:${s.x * 100}%;top:${s.y * 100}%" aria-label="${p ? esc(p.name) : 'Add a ' + WORD[s.pos]}"><i${p ? ` style="background-image:url('${esc(pic(p) || '/logo.svg')}')"` : ''}>${p ? '' : '+'}</i><span>${p ? esc(WTFC.surname(p)) : s.pos}</span></button>`; }).join('');
    const n = st.p.filter(Boolean).length; $('mcount').textContent = n < 11 ? `${n} of 11 picked` : 'Your XI is ready.';
    $('mansave').disabled = n < 11 || (match && match.locked);
  };
  const open = i => {
    at = i; const pos = WTFC.slots(st.f)[i].pos;
    $('mph').textContent = pos === 'ATT' ? 'Pick an attacker' : `Pick a ${WORD[pos]}`;
    $('mlist').innerHTML = squad.filter(p => WTFC.fits(p, pos) && !st.p.includes(p.name)).map(p => `<button type="button" data-n="${esc(p.name)}"><img class="${pic(p) ? '' : 'c'}" src="${esc(pic(p) || '/logo.svg')}" alt=""><b>${esc(p.number ?? '')}</b><span>${esc(WTFC.surname(p))}</span></button>`).join('');
    $('mpick').showModal();
  };
  $('mforms').onclick = e => { const f = e.target.dataset.f; if (!f) return; st.f = f; const r = WTFC.arrange(st.p.map(n => n && by(n)), st.f); st.p = r.picks.map(p => p && p.name); draw(); };
  $('mpitch').onclick = e => { const b = e.target.closest('.slot'); if (b && squad.length) open(+b.dataset.i); };
  $('mlist').onclick = e => { const b = e.target.closest('button'); if (!b) return; st.p[at] = b.dataset.n; $('mpick').close(); draw(); };
  api('/api/play/manager').then(d => {
    match = d.match; sponsor = d.sponsors; showSponsor('manspon', sponsor); matchCard($('mangame'), match);
    if (!d.ok) { $('manmsg').hidden = false; $('manmsg').textContent = d.error || 'The manager challenge needs Play It storage.'; }
    if (d.mine) { st = { f: d.mine.formation || '4-4-2', p: d.mine.picks.concat(Array(11).fill(null)).slice(0, 11) }; }
    if (d.match && d.match.finished) {
      $('manmsg').hidden = false;
      $('manmsg').textContent = d.mine && d.mine.hits != null ? `You picked ${d.mine.hits} of the starting XI.` : (d.lineup && d.lineup.length ? 'The official line-up is in. Save a pick before kick-off next time.' : 'The official line-up is not available yet.');
    } else if (d.match && d.match.locked) { $('manmsg').hidden = false; $('manmsg').textContent = 'Picks locked at kick-off.'; }
    $('mancopy').onclick = () => { if (d.last) { st = { f: d.last.formation || '4-4-2', p: d.last.picks.concat(Array(11).fill(null)).slice(0, 11) }; draw(); } };
    draw();
  });
  $('mansave').onclick = async () => {
    const res = await api('/api/play/manager', { method: 'POST', body: JSON.stringify({ match: match && match.id, formation: st.f, picks: st.p }) });
    $('manmsg').hidden = false; $('manmsg').textContent = res.ok ? 'Your XI is saved.' : (res.error || 'Could not save that XI.');
  };
  $('mancard').onclick = async () => {
    if (st.p.filter(Boolean).length < 11) return;
    made = await WTFC.team({ formation: st.f, picks: st.p.map(by), captain: null, manager: store.get('wtfc-nick', ''), teamName: 'Manager challenge', fixture: match ? { opp: match.opponent, home: match.home, logo: match.logo, when: `${match.dateLabel} ${match.time}` } : null, matches, sponsor });
    $('mpic').src = URL.createObjectURL(made); $('mout').showModal();
  };
  $('mshare').onclick = () => made && WTFC.share(made, 'manager-challenge-xi.jpg', 'My Warrenpoint Town manager challenge XI. Free to play at warrenpointtownfc.co.uk/play/manager #BackThePoint');
  $('msave').onclick = () => made && WTFC.save(made, 'manager-challenge-xi.jpg');
  draw();
}

async function tables() {
  const params = new URLSearchParams(location.search);
  let game = ['shield', 'puzzle', 'predictor', 'manager'].includes(params.get('game')) ? params.get('game') : 'shield';
  let scope = params.get('scope') === 'season' ? 'season' : 'month';
  const titles = { shield: "Supporters' Shield", puzzle: 'Puzzle table', predictor: 'Predictor table', manager: 'Manager table' };
  const drawTabs = () => {
    document.querySelectorAll('#tabletabs [data-game]').forEach(b => b.setAttribute('aria-pressed', b.dataset.game === game ? 'true' : 'false'));
    document.querySelectorAll('#tablescope [data-scope]').forEach(b => b.setAttribute('aria-pressed', b.dataset.scope === scope ? 'true' : 'false'));
    document.querySelector('#tables h1').textContent = titles[game];
    document.title = `${titles[game]} | Warrenpoint Town FC`;
  };
  const load = async () => {
    drawTabs();
    $('tablemsg').hidden = true;
    $('shieldspon').hidden = game !== 'shield';
    const d = await api(`/api/play/tables?game=${encodeURIComponent(game)}&scope=${encodeURIComponent(scope)}`);
    if (!d.ok) {
      $('tableboard').innerHTML = '';
      $('tableme').hidden = true;
      $('shieldcard').hidden = true;
      $('tablemsg').hidden = false;
      $('tablemsg').textContent = d.error || 'League tables need Play It storage. Please try again later.';
      return;
    }
    if (game === 'shield') showSponsor('shieldspon', d.sponsor);
    else { $('shieldspon').hidden = true; $('shieldspon').innerHTML = ''; }
    $('tablewhen').textContent = `${d.window && d.window.label ? d.window.label : ''} · updated ${d.todayLabel || ''}`.replace(/^ · /, '');
    $('tableboard').innerHTML = leagueTable(d.board, game === 'shield');
    $('tablerule').textContent = d.tieBreak || '';
    $('tablexi').textContent = d.xiNote || '';
    if (d.me) {
      $('tableme').hidden = false;
      $('tableme').innerHTML = `<b>Your position: ${d.me.rank}</b><span>${esc(d.me.nickname)} · ${d.me.points} points · played ${d.me.played}</span>${game === 'shield' ? `<span class="note">Puzzle ${d.me.puzzle || 0} · Predictor ${d.me.predictor || 0} · Manager ${d.me.manager || 0}</span>` : ''}`;
    } else {
      $('tableme').hidden = false;
      $('tableme').innerHTML = '<b>Your position</b><span>Play a scored game on this device to appear in the table.</span>';
    }
    const canShare = game === 'shield' && d.me;
    $('shieldcard').hidden = !canShare;
    window.__shieldShare = canShare ? {
      nickname: d.me.nickname, rank: d.me.rank, points: d.me.points, played: d.me.played,
      puzzle: d.me.puzzle, predictor: d.me.predictor, manager: d.me.manager,
      scopeLabel: d.window && d.window.label, dateLabel: d.todayLabel, sponsor: d.sponsor,
      text: `I'm ${d.me.rank} in the Warrenpoint Town Supporters' Shield (${d.window && d.window.label}): ${d.me.points} points. Free to play at warrenpointtownfc.co.uk/play/tables #BackThePoint`,
    } : null;
    const next = `/play/tables?game=${encodeURIComponent(game)}&scope=${encodeURIComponent(scope)}`;
    if (location.pathname + location.search !== next) history.replaceState(null, '', next);
  };
  $('tabletabs').onclick = e => { const b = e.target.closest('[data-game]'); if (!b) return; game = b.dataset.game; load(); };
  $('tablescope').onclick = e => { const b = e.target.closest('[data-scope]'); if (!b) return; scope = b.dataset.scope; load(); };
  $('shieldcard').onclick = async () => {
    const s = window.__shieldShare; if (!s || !window.WTFC || !WTFC.shieldCard) return;
    const b = await WTFC.shieldCard(s); window.__shieldBlob = b; $('spic').src = URL.createObjectURL(b); $('spic').alt = `Shield position ${s.rank} for ${s.nickname}`; $('sout').showModal();
  };
  $('sshare').onclick = () => window.__shieldBlob && WTFC.share(window.__shieldBlob, 'supporters-shield.jpg', window.__shieldShare.text);
  $('ssave').onclick = () => window.__shieldBlob && WTFC.save(window.__shieldBlob, 'supporters-shield.jpg');
  await load();
}

function xi() {
  let at = 0, made = null, st = { f: '4-4-2', p: Array(11).fill(null), c: null, w: '', t: '' };
  try { const s = JSON.parse(localStorage.getItem('wtfc-xi')); if (s && WTFC.FORMATIONS[s.f] && Array.isArray(s.p) && s.p.length === 11) st = { f: s.f, p: s.p, c: s.c || null, w: String(s.w || '').slice(0, 24), t: String(s.t || '').slice(0, 28) }; } catch (e) {}
  const keep = () => { try { localStorage.setItem('wtfc-xi', JSON.stringify(st)); } catch (e) {} };
  function settle() {
    const r = WTFC.arrange(st.p.map(n => n && by(n)), st.f); st.p = r.picks.map(p => p && p.name); if (!st.p.includes(st.c)) st.c = null;
    $('msg').hidden = !r.left.length; $('msg').textContent = r.left.length ? `No place in this formation for ${r.left.map(p => WTFC.surname(p)).join(', ')}.` : '';
  }
  function draw() {
    $('forms').innerHTML = Object.keys(WTFC.FORMATIONS).map(f => `<button type="button" data-f="${f}" aria-pressed="${f === st.f}">${f}</button>`).join('');
    $('pitch').innerHTML = WTFC.slots(st.f).map((s, i) => { const p = st.p[i] && by(st.p[i]);
      return `<button type="button" class="slot${p ? ' on' + (pic(p) ? '' : ' nop') : ''}" data-i="${i}" style="left:${s.x * 100}%;top:${s.y * 100}%" aria-label="${p ? esc(p.fullName || p.name) + (WTFC.rating(p, matches) ? ', rated ' + (WTFC.rating(p, matches).overall || 'New') : '') + ', change' : 'Add a ' + WORD[s.pos]}"><i${p ? ` style="background-image:url('${esc(pic(p) || '/logo.svg')}')"` : ''}>${p ? '' : '+'}${p && WTFC.rating(p, matches) ? `<u>${WTFC.rating(p, matches).overall || 'New'}</u>` : ''}${p && st.c === p.name ? '<em>C</em>' : ''}</i><span>${p ? esc(WTFC.surname(p)) : s.pos}</span></button>`; }).join('');
    $('score').textContent = WTFC.teamScore(st.p.map(x => x && by(x)), matches) ?? '–';
    const n = st.p.filter(Boolean).length; $('go').disabled = n < 11; $('count').textContent = n < 11 ? `${n} of 11 picked` : st.c ? 'Your team is ready.' : 'Your team is ready. Tap a player to make him captain.';
  }
  function open(i) {
    at = i; const cur = st.p[i], pos = WTFC.slots(st.f)[i].pos;
    $('ph').textContent = cur ? `Change ${cur}` : pos === 'ATT' ? 'Pick an attacker' : `Pick a ${WORD[pos]}`;
    $('opts').innerHTML = cur ? `<button class="btn p" data-o="c">${st.c === cur ? 'Remove as captain' : 'Make captain'}</button><button class="btn g" data-o="r">Take out</button>` : '';
    $('list').innerHTML = squad.filter(p => p.name !== cur && WTFC.fits(p, pos)).map(p => { const k = st.p.indexOf(p.name), swap = cur && k >= 0 && WTFC.fits(by(cur), WTFC.slots(st.f)[k].pos);
      return `<button type="button" data-n="${esc(p.name)}"><img class="${pic(p) ? '' : 'c'}" src="${esc(pic(p) || '/logo.svg')}" alt=""><b>${esc(p.number ?? '')}</b><span>${esc(WTFC.surname(p))}</span><span style="display:flex;gap:10px;align-items:center"><small>${k < 0 ? '' : swap ? 'Swap places' : 'Move here'}</small><small class="r">${WTFC.rating(p, matches) ? WTFC.rating(p, matches).overall || 'New' : ''}</small></span></button>`; }).join('');
    $('pick').showModal(); $('pick').scrollTop = 0;
  }
  $('forms').addEventListener('click', e => { const f = e.target.dataset.f; if (f) { st.f = f; settle(); keep(); draw(); } });
  $('pitch').addEventListener('click', e => { const b = e.target.closest('.slot'); if (b && squad.length) open(+b.dataset.i); });
  $('list').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const n = b.dataset.n, k = st.p.indexOf(n), cur = st.p[at];
    const swap = k >= 0 && cur && WTFC.fits(by(cur), WTFC.slots(st.f)[k].pos);
    if (k >= 0) st.p[k] = swap ? cur : null; if (cur && !swap && st.c === cur) st.c = null; st.p[at] = n; $('msg').hidden = true; keep(); $('pick').close(); draw(); });
  $('opts').addEventListener('click', e => { const o = e.target.dataset.o, cur = st.p[at]; if (!o) return; if (o === 'c') st.c = st.c === cur ? null : cur; else { st.p[at] = null; if (st.c === cur) st.c = null; } keep(); $('pick').close(); draw(); });
  const okName = (id, what) => { const v = $(id).value; const bad = (window.WTFCrude && WTFCrude(v)) || realName(v, squad); $(id + 'b').hidden = !bad; $(id + 'b').textContent = bad ? `Please choose a different ${what}.` : ''; return !bad; };
  $('tn').value = st.t; $('tn').addEventListener('input', e => { st.t = okName('tn', 'team name') ? e.target.value.trim() : ''; keep(); });
  $('who').value = st.w; $('who').addEventListener('input', e => { st.w = okName('who', 'nickname') ? e.target.value.trim() : ''; keep(); });
  $('clear').addEventListener('click', () => { st.p = Array(11).fill(null); st.c = null; $('msg').hidden = true; keep(); draw(); });
  let asked = false; try { asked = localStorage.getItem('wtfc-joined') === '1'; } catch (e) {}
  const jerr = m => { $('jerr').hidden = !m; $('jerr').textContent = m || ''; };
  async function make() {
    const g = $('go'); g.disabled = true; g.textContent = 'Making it…';
    try { const b = await WTFC.team({ formation: st.f, picks: st.p.map(by), captain: st.c, manager: st.w, teamName: st.t, fixture, matches });
      made = { b, n: 'my-warrenpoint-town-xi.jpg', t: `${st.t ? st.t + ': my' : 'My'} Warrenpoint Town XI${fixture ? (fixture.home ? ' v ' : ' away to ') + fixture.opp : ''}. Pick yours at warrenpointtownfc.co.uk/play #BackThePoint` };
      $('pic').src = URL.createObjectURL(b); $('oh').textContent = st.t || 'Your starting XI'; $('pic').alt = `Your ${st.f} team: ${st.p.join(', ')}`; $('share').hidden = !WTFC.canShare(); $('out').showModal();
    } finally { g.disabled = false; g.textContent = 'Make my picture'; }
  }
  $('go').addEventListener('click', () => {
    if (!okName('who', 'nickname')) return $('who').focus(); if (!okName('tn', 'team name')) return $('tn').focus();
    if (asked) return make(); jerr(); $('join').showModal();
  });
  $('jf').addEventListener('input', () => jerr());
  $('jno').addEventListener('click', () => { asked = true; $('join').close(); make(); });
  $('jf').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target.elements, b = $('jgo');
    if (!f.email.value.trim() || !f.email.checkValidity()) { jerr('Please check your email address.'); f.email.focus(); return; }
    if (!f.consent.checked) { jerr('Please tick the box to sign up, or choose "No thanks".'); f.consent.focus(); return; }
    jerr(); b.disabled = true; b.textContent = 'Signing up…'; let ok = false;
    try { const r = await fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: f.email.value.trim(), name: st.w, consent: true, website: f.website.value }) }); ok = r.ok && (await r.json()).ok === true; } catch (x) {}
    b.disabled = false; b.textContent = 'Sign up and make my picture';
    if (!ok) { jerr("Sorry, the sign-up didn't work. Try again, or choose \"No thanks\" to get your picture."); return; }
    asked = true; try { localStorage.setItem('wtfc-joined', '1'); } catch (x) {}
    $('join').close(); make();
  });
  $('share').addEventListener('click', () => made && WTFC.share(made.b, made.n, made.t));
  $('save').addEventListener('click', () => made && WTFC.save(made.b, made.n));
  st.p = st.p.map(n => by(n) ? n : null); if (!by(st.c)) st.c = null; settle(); keep(); draw();
  if (!squad.length) $('count').textContent = "The squad list didn't load. Please refresh the page.";
  if (status && status.next) {
    fixture = { opp: status.next.opponent, home: status.next.home, logo: status.next.logo, when: `${status.next.dateLabel}, ${status.next.time}` };
    matchCard($('game'), status.next);
  } else matchCard($('game'), null);
}

document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.classList.contains('x')) d.close(); }));
boot();
})();
