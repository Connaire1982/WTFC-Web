(() => {
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WORD = { GK: 'goalkeeper', DEF: 'defender', MID: 'midfielder', ATT: 'attacker' };
const path = location.pathname.replace(/\/$/, '') || '/play';
if (path === '/play/xi') { location.replace('/play/manager'); }
const view = path === '/play/puzzle' ? 'puzzle' : path === '/play/predict' ? 'predict' : path === '/play/manager' || path === '/play/xi' ? 'manager' : path === '/play/tables' ? 'tables' : 'hub';
['hub', 'puzzle', 'predict', 'manager', 'tables'].forEach(id => { const el = $(id); if (el) el.hidden = id !== view; });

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
  try {
    const r = await fetch(url, Object.assign({ headers: headers(), credentials: 'same-origin' }, opt || {}));
    let d = {};
    try { d = await r.json(); } catch (e) { d = { ok: false }; }
    d.status = r.status;
    if (!d.ok && !d.error) d.error = r.status === 429 ? 'Please wait a moment and try again.' : 'Could not save that just now. Please try again.';
    return d;
  } catch (e) {
    return { ok: false, error: 'Could not reach Play It. Check your connection and try again.' };
  }
}
function track(kind, game) {
  api('/api/play/event', { method: 'POST', body: JSON.stringify({ kind, game }) }).catch(() => {});
}
function toast(msg, bad) {
  const el = $('toast'); if (!el) return;
  el.hidden = false; el.textContent = msg; el.classList.toggle('bad', !!bad);
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3200);
}
function fail(el, msg) {
  if (el) { el.hidden = false; el.textContent = msg; }
  toast(msg, true);
}
function pts(p) {
  return Object.assign({
    puzzleSolvePoints: 1, puzzleStreakEvery: 7, puzzleStreakBonus: 1,
    predictorExactPoints: 5, predictorResultPoints: 3, managerPointsPerHit: 1,
    shieldPuzzleScale: 1, shieldPredictorScale: 2, shieldManagerScale: 1,
    seasonStart: '2026-07-01', seasonEnd: '2027-06-30',
  }, p || {});
}
function ddmmyyyy(iso) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-');
  return d && m && y ? `${d}-${m}-${y}` : '';
}
function puzzleLine(p) {
  p = pts(p);
  return `${p.puzzleSolvePoints} point${p.puzzleSolvePoints === 1 ? '' : 's'} for a solve, plus ${p.puzzleStreakBonus} bonus every ${p.puzzleStreakEvery}-day streak.`;
}
function predictLine(p) {
  p = pts(p);
  return `${p.predictorExactPoints} for an exact score, ${p.predictorResultPoints} for the correct result. Counts ×${p.shieldPredictorScale} in the Shield. League and cup games only.`;
}
function managerLine(p) {
  p = pts(p);
  return `${p.managerPointsPerHit} point${p.managerPointsPerHit === 1 ? '' : 's'} per correct starter. League and cup games only.`;
}
function howHtml(p) {
  p = pts(p);
  return `<p>Top the Shield for bragging rights at Milltown. Games are free. Tables show nicknames only.</p>
  <ul>
   <li>Daily puzzle: ${esc(puzzleLine(p))}</li>
   <li>Predictor: ${esc(predictLine(p))}</li>
   <li>Manager challenge: ${esc(managerLine(p))}</li>
   <li>Friendlies do not count. League and cup games do.</li>
   <li>Each game has a monthly table and a season table. The season runs from ${esc(ddmmyyyy(p.seasonStart))} to ${esc(ddmmyyyy(p.seasonEnd))}.</li>
   <li>Ties: most points, then most played, then nickname A to Z.</li>
   <li>How to top the Shield: play every game each week. The season Shield leader at ${esc(ddmmyyyy(p.seasonEnd))} is the Supporters' Shield winner, for glory only.</li>
  </ul>`;
}
function lockText(match) {
  if (!match) return '';
  return match.locked ? 'Locked' : `Locks at ${match.time || '15:00'} on ${match.dateLabel}`;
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
  el.innerHTML = `${m.logo ? `<img src="${esc(m.logo)}" alt="" onerror="this.remove()">` : ''}<div><b>${m.home ? 'v' : 'Away to'} ${esc(m.opponent)}</b><small>${esc(m.dateLabel)} ${esc(m.time || '')} · ${esc(m.league || '')}${m.friendly ? ' · Friendly: no points' : ''}</small></div>`;
}
function table(rows) {
  if (!rows || !rows.length) return '<p class="note">No scored predictions yet.</p>';
  return `<table class="board"><thead><tr><th>#</th><th>Nickname</th><th>Points</th><th>Played</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.rank}</td><td>${esc(r.nickname)}</td><td>${r.points}</td><td>${r.played}</td></tr>`).join('')}</tbody></table>`;
}
function leagueTable(rows, shield) {
  if (!rows || !rows.length) return '<p class="note">No scored games in this table yet.</p>';
  return `<table class="board"><thead><tr><th>#</th><th>Nickname</th><th>Played</th><th>Points</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.you ? 'you' : ''}"><td>${r.rank}</td><td><span class="who">${esc(r.nickname)}${r.you ? ' · You' : ''}</span>${shield ? `<span class="sub">${r.puzzle || 0}/${r.predictor || 0}/${r.manager || 0}</span>` : ''}</td><td>${r.played}</td><td>${r.points}</td></tr>`).join('')}</tbody></table>`;
}

let squad = [], matches = 0, status = null;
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
  if (view === 'tables') tables();
}

async function hub() {
  matchCard($('hubgame'), status && status.next);
  if (status && status.nextHome) $('hubhome').innerHTML = `Next home match: <a href="/match/${esc(status.nextHome.id)}">${esc(status.nextHome.opponent)} on ${esc(status.nextHome.dateLabel)}</a>.`;
  if (status && status.store && status.store !== 'd1') { $('hubstore').hidden = false; $('hubstore').textContent = 'Leaderboards and saved predictions will appear once Play It storage is ready. The daily puzzle still works on this device.'; }
  const nick = store.get('wtfc-nick', '');
  if (nick) $('nick').value = nick;
  $('nickgo').onclick = async () => {
    if (!nickOk('nick', squad)) return;
    const d = await api('/api/play/session', { method: 'POST', body: JSON.stringify({ nickname: $('nick').value.trim() }) });
    if (!d.ok) { $('nickb').hidden = false; $('nickb').textContent = d.error || 'Could not save that nickname.'; return; }
    store.set('wtfc-nick', d.nickname); $('nick').value = d.nickname; toast('Saved');
  };
  $('nicknew').onclick = async () => {
    const d = await api('/api/play/session');
    if (d.ok) { store.set('wtfc-nick', d.nickname); $('nick').value = d.nickname; }
  };
  const board = await api('/api/play/tables?game=shield&scope=month');
  if (!board.ok) { $('hubshield').innerHTML = `<p class="note">${esc(board.error || 'The Shield table will appear once Play It storage is ready.')}</p>`; return; }
  const top = (board.board || []).slice(0, 3);
  const me = board.me ? `<p class="note">Your position: ${board.me.rank} · ${esc(board.me.nickname)} · ${board.me.points} points</p>` : '<p class="note">Play a scored game to appear in the Shield.</p>';
  $('hubshield').innerHTML = `${top.length ? `<ol>${top.map(r => `<li><span>${r.rank}. ${esc(r.nickname)}${r.you ? ' · You' : ''}</span><b>${r.points}</b></li>`).join('')}</ol>` : '<p class="note">No Shield points yet this month.</p>'}${me}`;
}

async function puzzle() {
  const d = await api('/api/play/puzzle');
  $('puzzdate').textContent = d.todayLabel ? `Puzzle for ${d.todayLabel}` : "Today's puzzle";
  $('puzzpts').textContent = puzzleLine(d.points || (status && status.points));
  showSponsor('puzzspon', d.sponsors);
  const p = d.puzzle;
  if (!p) { $('puzzbox').innerHTML = '<div class="need">Today\'s puzzle could not be loaded. Please refresh.</div>'; return; }
  const showDone = (saved, streak) => {
    const correct = !!saved.solved || !!saved.correct;
    $('puzzentry').hidden = false;
    $('puzzentry').innerHTML = `<b>Today's puzzle done</b><span>${correct ? 'Correct.' : `Not this time. The answer was ${esc(saved.answer || '')}.`} Streak ${streak || 0}.</span>`;
    $('streak').textContent = `Streak: ${streak || 0} day${(streak || 0) === 1 ? '' : 's'}`;
    $('puzzshare').hidden = false;
    $('puzzbox').hidden = true;
    window.__puzzleShare = { title: p.title, result: correct ? 'Solved' : 'Played', streak, dateLabel: d.todayLabel, text: `Daily Point puzzle ${d.todayLabel}: ${correct ? 'solved' : 'played'}. Streak ${streak}. Free to play at warrenpointtownfc.co.uk/play/puzzle #BackThePoint`, sponsor: d.sponsors };
  };
  $('streak').textContent = `Streak: ${d.streak || 0} day${(d.streak || 0) === 1 ? '' : 's'}`;
  if (d.saved) showDone(d.saved, d.saved.streak || d.streak);
  if (p.type === 'guess' || p.type === 'history') {
    $('puzzbox').innerHTML = `${p.clues ? `<ol>${p.clues.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}<p>${esc(p.prompt)}</p><div class="opts">${(p.options || []).map(o => `<button type="button" data-g="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  } else {
    $('puzzbox').innerHTML = `<p>${esc(p.prompt)}</p><p>${esc(p.left.name)}: ${esc(p.left.value)}</p><div class="opts"><button type="button" data-g="${esc(p.left.name)}">${esc(p.left.name)} has more</button><button type="button" data-g="${esc(p.right.name)}">${esc(p.right.name)} has more</button></div>`;
  }
  if (!d.saved) $('puzzbox').onclick = async e => {
    const b = e.target.closest('button[data-g]'); if (!b) return;
    const res = await api('/api/play/puzzle', { method: 'POST', body: JSON.stringify({ guess: b.dataset.g }) });
    if (!res.ok) { fail($('puzzmsg'), res.error || 'Could not save that puzzle entry.'); return; }
    toast('Saved');
    showDone({ solved: res.correct, correct: res.correct, answer: res.answer }, res.streak);
  };
  if (d.unavailable || d.store === 'local') fail($('puzzmsg'), d.error || 'Play It storage is not ready yet. This puzzle entry cannot be saved to the table.');
  $('puzztext').onclick = async () => { const s = window.__puzzleShare; if (!s) return; try { if (navigator.share) await navigator.share({ text: s.text }); else await navigator.clipboard.writeText(s.text); } catch (e) {} };
  $('puzzcard').onclick = async () => {
    const s = window.__puzzleShare; if (!s || !window.WTFC) return;
    const b = await WTFC.puzzleCard(s); window.__puzzleBlob = b; $('ppic').src = URL.createObjectURL(b); $('pout').showModal(); track('share_card', 'puzzle');
  };
  $('pshare').onclick = () => { track('share_click', 'puzzle'); window.__puzzleBlob && WTFC.share(window.__puzzleBlob, 'daily-point-puzzle.jpg', window.__puzzleShare.text); };
  $('psave').onclick = () => window.__puzzleBlob && WTFC.save(window.__puzzleBlob, 'daily-point-puzzle.jpg');
}

function showPredEntry(match, mine) {
  const box = $('predentry');
  if (!mine) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = `<b>Your prediction: ${mine.home_goals ?? mine.home}–${mine.away_goals ?? mine.away}</b><span>${esc(lockText(match))}</span>`;
}

async function predict() {
  const d = await api('/api/play/predict');
  $('predpts').textContent = predictLine(d.points || (status && status.points));
  showSponsor('predspon', d.sponsors);
  matchCard($('predgame'), d.match, 'No upcoming league or cup match to predict');
  if (d.nextHome) $('predhome').innerHTML = `Next home match: <a href="/match/${esc(d.nextHome.id)}">${esc(d.nextHome.opponent)} on ${esc(d.nextHome.dateLabel)}</a>.`;
  if (d.match) $('predmatch').href = '/match/' + d.match.id;
  if (!d.ok) { fail($('predmsg'), d.error || 'Predictions need Play It storage. Please try again later.'); $('predform').hidden = true; }
  if (d.match && d.match.friendly) { $('predform').hidden = true; fail($('predmsg'), 'Friendly: no points.'); }
  if (d.match && d.match.locked) { $('predform').hidden = true; }
  if (d.mine) { $('predform').home.value = d.mine.home_goals; $('predform').away.value = d.mine.away_goals; showPredEntry(d.match, d.mine); }
  $('predform').onsubmit = async e => {
    e.preventDefault();
    const res = await api('/api/play/predict', { method: 'POST', body: JSON.stringify({ match: d.match && d.match.id, home: +e.target.home.value, away: +e.target.away.value }) });
    if (!res.ok) { fail($('predmsg'), res.error || 'Could not save that prediction.'); return; }
    toast('Saved');
    $('predmsg').hidden = true;
    showPredEntry(res.match || d.match, { home: res.home, away: res.away });
  };
  const month = await api('/api/play/predict?board=month');
  const season = await api('/api/play/predict?board=season');
  $('monthboard').innerHTML = month.ok ? table(month.board) : `<p class="note">${esc(month.error || 'Leaderboard unavailable.')}</p>`;
  $('seasonboard').innerHTML = season.ok ? table(season.board) : `<p class="note">${esc(season.error || 'Leaderboard unavailable.')}</p>`;
}

function savedXi() {
  try {
    const s = JSON.parse(localStorage.getItem('wtfc-xi'));
    if (s && window.WTFC && WTFC.FORMATIONS[s.f] && Array.isArray(s.p) && s.p.length === 11) return { f: s.f, p: s.p, c: s.c || null };
  } catch (e) {}
  return null;
}

function showManEntry(match, picks) {
  const box = $('manentry');
  if (!picks || !picks.length) { box.hidden = true; box.innerHTML = ''; return; }
  const vs = match ? `${match.home ? 'v' : 'away to'} ${match.opponent}` : 'the next match';
  box.hidden = false;
  box.innerHTML = `<b>Your XI for ${esc(vs)} is saved</b><span>${picks.map(n => esc(n)).join(', ')}</span><span>${esc(lockText(match))}</span>`;
  box.style.gap = '6px';
}

function manager() {
  let st = { f: '4-4-2', p: Array(11).fill(null), c: null };
  let match = null, sponsor = null, made = null, at = 0, locked = false;
  const settle = () => {
    if (!window.WTFC) return;
    const r = WTFC.arrange(st.p.map(n => n && by(n)), st.f);
    st.p = r.picks.map(p => p && p.name); if (!st.p.includes(st.c)) st.c = null;
  };
  const draw = () => {
    $('mforms').innerHTML = Object.keys(WTFC.FORMATIONS).map(f => `<button type="button" data-f="${f}" aria-pressed="${f === st.f}" ${locked ? 'disabled' : ''}>${f}</button>`).join('');
    $('mpitch').innerHTML = WTFC.slots(st.f).map((s, i) => { const p = st.p[i] && by(st.p[i]);
      return `<button type="button" class="slot${p ? ' on' + (pic(p) ? '' : ' nop') : ''}" data-i="${i}" style="left:${s.x * 100}%;top:${s.y * 100}%" aria-label="${p ? esc(p.fullName || p.name) + ', change' : 'Add a ' + WORD[s.pos]}" ${locked ? 'disabled' : ''}><i${p ? ` style="background-image:url('${esc(pic(p) || '/logo.svg')}')"` : ''}>${p ? '' : '+'}${p && WTFC.rating(p, matches) ? `<u>${WTFC.rating(p, matches).overall || 'New'}</u>` : ''}${p && st.c === p.name ? '<em>C</em>' : ''}</i><span>${p ? esc(WTFC.surname(p)) : s.pos}</span></button>`; }).join('');
    const n = st.p.filter(Boolean).length; $('mcount').textContent = n < 11 ? `${n} of 11 picked` : st.c ? 'Your XI is ready.' : 'Your XI is ready. Tap a player to make him captain.';
    $('mansave').disabled = n < 11 || locked;
  };
  const open = i => {
    if (locked) return;
    at = i; const cur = st.p[i], pos = WTFC.slots(st.f)[i].pos;
    $('mph').textContent = cur ? `Change ${cur}` : pos === 'ATT' ? 'Pick an attacker' : `Pick a ${WORD[pos]}`;
    $('mopts').innerHTML = cur ? `<button class="btn p" data-o="c">${st.c === cur ? 'Remove as captain' : 'Make captain'}</button><button class="btn g" data-o="r">Take out</button>` : '';
    $('mlist').innerHTML = squad.filter(p => p.name !== cur && WTFC.fits(p, pos)).map(p => {
      const k = st.p.indexOf(p.name), swap = cur && k >= 0 && WTFC.fits(by(cur), WTFC.slots(st.f)[k].pos);
      return `<button type="button" data-n="${esc(p.name)}"><img class="${pic(p) ? '' : 'c'}" src="${esc(pic(p) || '/logo.svg')}" alt=""><b>${esc(p.number ?? '')}</b><span>${esc(WTFC.surname(p))}</span><span style="display:flex;gap:10px;align-items:center"><small>${k < 0 ? '' : swap ? 'Swap places' : 'Move here'}</small><small class="r">${WTFC.rating(p, matches) ? WTFC.rating(p, matches).overall || 'New' : ''}</small></span></button>`;
    }).join('');
    $('mpick').showModal();
  };
  $('mforms').onclick = e => { const f = e.target.dataset.f; if (!f || locked) return; st.f = f; settle(); draw(); };
  $('mpitch').onclick = e => { const b = e.target.closest('.slot'); if (b && squad.length) open(+b.dataset.i); };
  $('mlist').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const n = b.dataset.n, k = st.p.indexOf(n), cur = st.p[at];
    const swap = k >= 0 && cur && WTFC.fits(by(cur), WTFC.slots(st.f)[k].pos);
    if (k >= 0) st.p[k] = swap ? cur : null; if (cur && !swap && st.c === cur) st.c = null; st.p[at] = n; $('mpick').close(); draw();
  };
  $('mopts').onclick = e => { const o = e.target.dataset.o, cur = st.p[at]; if (!o) return; if (o === 'c') st.c = st.c === cur ? null : cur; else { st.p[at] = null; if (st.c === cur) st.c = null; } $('mpick').close(); draw(); };
  api('/api/play/manager').then(d => {
    match = d.match; sponsor = d.sponsors; showSponsor('manspon', sponsor); matchCard($('mangame'), match, 'No upcoming league or cup match');
    $('manpts').textContent = managerLine(d.points || (status && status.points));
    if (!d.ok) fail($('manmsg'), d.error || 'The manager challenge needs Play It storage.');
    if (d.match && d.match.friendly) { locked = true; fail($('manmsg'), 'Friendly: no points.'); }
    if (d.mine) { st = { f: d.mine.formation || '4-4-2', p: d.mine.picks.concat(Array(11).fill(null)).slice(0, 11), c: null }; showManEntry(d.match, d.mine.picks); }
    else {
      const pre = savedXi();
      if (pre) { st = { f: pre.f, p: pre.p.map(n => by(n) ? n : null), c: pre.c }; settle(); }
    }
    if (d.match && d.match.finished) {
      locked = true;
      $('manmsg').hidden = false;
      $('manmsg').textContent = d.mine && d.mine.hits != null ? `You picked ${d.mine.hits} of the starting XI.` : (d.lineup && d.lineup.length ? 'The official line-up is in. Save a pick before kick-off next time.' : 'The official line-up is not available yet.');
    } else if (d.match && d.match.locked) { locked = true; $('manmsg').hidden = false; $('manmsg').textContent = 'Picks locked at kick-off.'; }
    $('mancopy').onclick = () => { if (locked || !d.last) return; st = { f: d.last.formation || '4-4-2', p: d.last.picks.concat(Array(11).fill(null)).slice(0, 11), c: null }; settle(); draw(); };
    draw();
  });
  $('mansave').onclick = async () => {
    const res = await api('/api/play/manager', { method: 'POST', body: JSON.stringify({ match: match && match.id, formation: st.f, picks: st.p }) });
    if (!res.ok) { fail($('manmsg'), res.error || 'Could not save that XI.'); return; }
    toast('Saved');
    $('manmsg').hidden = true;
    showManEntry(res.match || match, res.picks || st.p);
  };
  $('mancard').onclick = async () => {
    if (st.p.filter(Boolean).length < 11) return;
    made = await WTFC.team({ formation: st.f, picks: st.p.map(by), captain: st.c, manager: store.get('wtfc-nick', ''), teamName: 'Manager challenge', fixture: match ? { opp: match.opponent, home: match.home, logo: match.logo, when: `${match.dateLabel} ${match.time}` } : null, matches, sponsor });
    $('mpic').src = URL.createObjectURL(made); $('mout').showModal(); track('share_card', 'manager');
  };
  $('mshare').onclick = () => { track('share_click', 'manager'); made && WTFC.share(made, 'manager-challenge-xi.jpg', 'My Warrenpoint Town manager challenge XI. Free to play at warrenpointtownfc.co.uk/play/manager #BackThePoint'); };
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
    $('howbody').innerHTML = howHtml(d.points || (status && status.points));
    if (!d.ok) {
      $('tableboard').innerHTML = '';
      $('tableme').hidden = true;
      $('shieldcard').hidden = true;
      fail($('tablemsg'), d.error || 'League tables need Play It storage. Please try again later.');
      return;
    }
    if (game === 'shield') showSponsor('shieldspon', d.sponsor);
    else { $('shieldspon').hidden = true; $('shieldspon').innerHTML = ''; }
    $('tablewhen').textContent = `${d.window && d.window.label ? d.window.label : ''} · updated ${d.todayLabel || ''}${game === 'shield' ? ' · breakdown is puzzle/predictor/manager' : ''}`.replace(/^ · /, '');
    $('tableboard').innerHTML = leagueTable(d.board, game === 'shield');
    $('tablerule').textContent = d.tieBreak || '';
    if (d.me) {
      $('tableme').hidden = false;
      $('tableme').innerHTML = `<b>Your position: ${d.me.rank}</b><span>${esc(d.me.nickname)} · ${d.me.points} points · played ${d.me.played}</span>${game === 'shield' ? `<span class="note">${d.me.puzzle || 0}/${d.me.predictor || 0}/${d.me.manager || 0} puzzle/predictor/manager</span>` : ''}`;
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
    const b = await WTFC.shieldCard(s); window.__shieldBlob = b; $('spic').src = URL.createObjectURL(b); $('spic').alt = `Shield position ${s.rank} for ${s.nickname}`; $('sout').showModal(); track('share_card', 'shield');
  };
  $('sshare').onclick = () => { track('share_click', 'shield'); window.__shieldBlob && WTFC.share(window.__shieldBlob, 'supporters-shield.jpg', window.__shieldShare.text); };
  $('ssave').onclick = () => window.__shieldBlob && WTFC.save(window.__shieldBlob, 'supporters-shield.jpg');
  await load();
}

document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.classList.contains('x')) d.close(); }));
boot();
})();
