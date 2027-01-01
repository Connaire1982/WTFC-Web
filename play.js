(() => {
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function podiumName(rank, nickname, you) {
  const parts = String(nickname || '').trim().split(/\s+/).filter(Boolean);
  const last = parts.pop() || '';
  const prev = parts.pop() || '';
  const head = parts.join(' ');
  const tail = [prev, last].filter(Boolean).join(' ');
  const long = String(nickname || '').length > 22 ? ' long' : '';
  return `<span class="podiumname${long}">${rank}. ${head ? `${esc(head)} ` : ''}<span class="tail">${esc(tail)}${you ? ' · You' : ''}</span></span>`;
}
const WORD = { GK: 'goalkeeper', DEF: 'defender', MID: 'midfielder', ATT: 'attacker' };
const path = location.pathname.replace(/\/$/, '') || '/play';
if (path === '/play/xi') { location.replace('/play/manager'); }
const view = path === '/play/puzzle' ? 'puzzle' : path === '/play/predict' ? 'predict' : path === '/play/manager' || path === '/play/xi' ? 'manager' : path === '/play/scorer' ? 'scorer' : path === '/play/fantasy' ? 'fantasy' : path === '/play/bingo' ? 'bingo' : path === '/play/tables' ? 'tables' : path === '/play/history' ? 'history' : path === '/play/passport' ? 'passport' : path === '/play/checkin' ? 'checkin' : path === '/play/rewards' ? 'rewards' : path === '/play/prizes' ? 'prizes' : 'hub';
['hub', 'puzzle', 'predict', 'manager', 'scorer', 'fantasy', 'bingo', 'tables', 'history', 'passport', 'checkin', 'rewards', 'prizes'].forEach(id => { const el = $(id); if (el) el.hidden = id !== view; });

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
    scorerGoalPoints: 3, scorerFirstBonus: 2, shieldScorerScale: 2,
    fantasyAppear: 1, fantasyAssist: 3, fantasyCleanSheet: 4, fantasyMotm: 3, shieldFantasyScale: 1,
    bingoEventPoints: 2, bingoAllBonus: 3, shieldBingoScale: 1,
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
function scorerLine(p) {
  p = pts(p);
  return `${p.scorerGoalPoints} if he scores, plus ${p.scorerFirstBonus} if he scores the first Warrenpoint goal. Counts ×${p.shieldScorerScale} in the Shield.`;
}
function fantasyLine(p) {
  p = pts(p);
  return `${p.fantasyAppear} for an appearance, assists ${p.fantasyAssist}, clean sheets ${p.fantasyCleanSheet} for keepers and defenders, Man of the Match ${p.fantasyMotm}. Captain scores double.`;
}
function bingoLine(p) {
  p = pts(p);
  return `${p.bingoEventPoints} for each event that happens, plus ${p.bingoAllBonus} if all 3 happen.`;
}
function howHtml(p) {
  p = pts(p);
  return `<p>Top the Shield for bragging rights at Milltown. Games are free. Tables show nicknames only.</p>
  <ul>
   <li>Daily puzzle: ${esc(puzzleLine(p))}</li>
   <li>Predictor: ${esc(predictLine(p))}</li>
   <li>Manager challenge: ${esc(managerLine(p))}</li>
   <li>Pick the scorer: ${esc(scorerLine(p))}</li>
   <li>Fantasy Point: ${esc(fantasyLine(p))}</li>
   <li>Matchday bingo: ${esc(bingoLine(p))}</li>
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
  return `<table class="board"><thead><tr><th>#</th><th>Nickname</th><th>Played</th><th>Points</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.you ? 'you' : ''}"><td>${r.rank}</td><td><span class="who">${esc(r.nickname)}${r.you ? ' · You' : ''}</span>${shield ? `<span class="sub">${r.puzzle || 0}/${r.predictor || 0}/${r.manager || 0}/${r.scorer || 0}/${r.fantasy || 0}/${r.bingo || 0}</span>` : ''}</td><td>${r.played}</td><td>${r.points}</td></tr>`).join('')}</tbody></table>`;
}

let squad = [], matches = 0, status = null;
const by = n => squad.find(p => p.name === n);
const pic = p => window.WTFC ? WTFC.local(p.photo) : '';

async function boot() {
  pid();
  try { status = await api('/api/play/status'); } catch (e) { status = { ok: false }; }
  const gaffer = status && status.manager;
  if (gaffer) {
    const photo = gaffer.photo || '/img/play/gary-boyle-720.webp';
    ['managercardpic', 'gafferpic'].forEach(id => { const img = $(id); if (img) { img.src = photo; img.alt = `Warrenpoint Town manager ${gaffer.name || 'Gary Boyle'}`; img.onerror = () => { img.onerror = null; img.src = gaffer.fallback || '/img/play/gary-boyle-900.webp'; }; } });
    if ($('managerhook')) $('managerhook').textContent = `${gaffer.hook || 'Think like the gaffer'}. Pick ${gaffer.name || 'the manager'}'s XI.`;
    if ($('gafferhook')) $('gafferhook').textContent = `${gaffer.hook || 'Think like the gaffer'}. Pick ${gaffer.name || 'the manager'}'s XI. Bragging rights only.`;
  }
  try {
    const d = await fetch('/content/squad.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject());
    matches = d.matches || 0; squad = (d.players || []).filter(p => p && p.name).sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
  } catch (e) { squad = []; }
  if (view === 'hub') hub();
  if (view === 'puzzle') puzzle();
  if (view === 'predict') predict();
  if (view === 'manager') manager();
  if (view === 'scorer') scorer();
  if (view === 'fantasy') fantasy();
  if (view === 'bingo') bingo();
  if (view === 'tables') tables();
}

function lockLabel(clock, state) {
  if (state === 'last') return `Last chance! · ${clock}`;
  if (state === 'soon') return `Closing soon · ${clock}`;
  return `Open: locks in ${clock}`;
}
function watchLock(el, target, opts) {
  if (!el || !window.WTFCCount || !target) return;
  WTFCCount.watch(el, target, opts);
}
function gameLockLine(match, zeroText, onZero) {
  const host = document.querySelector('section:not([hidden])');
  if (!host || !match) return;
  let el = document.getElementById('livelock');
  if (!el) {
    el = document.createElement('p');
    el.id = 'livelock';
    el.className = 'pointsline clock';
    host.prepend(el);
  }
  if (match.locked) { el.textContent = zeroText || 'Locked'; if (onZero) onZero(); return; }
  watchLock(el, `${match.date}T${match.time || '15:00'}:00`, {
    zero: zeroText || 'Locked',
    label: (clock, state) => state === 'last' ? `Last chance! · ${clock}` : state === 'soon' ? `Closing soon · ${clock}` : `Locks in ${clock}`,
    onZero: () => { el.textContent = zeroText || 'Locked'; if (onZero) onZero(); },
  });
}
function confetti() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.className = 'confetti'; c.width = innerWidth; c.height = innerHeight;
  document.body.append(c); const g = c.getContext('2d');
  const bits = Array.from({ length: 70 }, () => ({ x: Math.random() * c.width, y: -20, v: 2 + Math.random() * 4, c: ['#3DC2FF', '#FFDB7D', '#00FF87', '#fff'][Math.floor(Math.random() * 4)] }));
  let n = 0;
  const tick = () => {
    g.clearRect(0, 0, c.width, c.height);
    bits.forEach(b => { b.y += b.v; g.fillStyle = b.c; g.fillRect(b.x, b.y, 6, 10); });
    if (++n < 50) requestAnimationFrame(tick); else c.remove();
  };
  tick();
}
async function showGameCard(opts) {
  if (!window.WTFC || !WTFC.posterCard) return;
  const feed = await WTFC.posterCard({ ...opts, story: false });
  window.__gameBlob = feed; window.__gameShare = opts;
  $('gpic').src = URL.createObjectURL(feed); $('goh').textContent = opts.title || 'Share card'; $('gout').showModal();
  track('share_card', opts.game || 'play');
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
  const hubd = await api('/api/play/hub');
  if ($('fansweek')) $('fansweek').textContent = hubd.ok ? String(hubd.fansWeek || 0) : '—';
  if ($('streakflame')) $('streakflame').textContent = hubd.streak ? `${hubd.streak}` : '0';
  const badges = hubd.badges || [];
  if ($('hubbadges')) $('hubbadges').innerHTML = badges.length ? badges.map(b => `<span class="badge">${esc(b)}</span>`).join('') : '<span class="note">Play this week to earn badges. Bragging rights only.</span>';
  if ($('walletbox')) {
    const wallet = hubd.wallet || {};
    const earned = wallet.badges || [];
    $('walletbox').innerHTML = `<b>My points and badges</b><p class="walletpts">You have ${wallet.points || 0} loyalty point${(wallet.points || 0) === 1 ? '' : 's'}.</p><p class="note">Points come from every Play It game. This wallet is separate from the Supporters' Shield.</p><div class="walletbadges">${earned.length ? earned.map(b => `<span class="badge">${esc(b.name || b)}</span>`).join('') : '<p class="note">Play a game to start collecting badges.</p>'}</div>`;
  }
  const games = hubd.games || {};
  const kick = hubd.kickoff || (hubd.next ? `${hubd.next.date}T${hubd.next.time || '15:00'}:00` : '');
  const puzzleEnd = hubd.puzzleEnds || '';
  if ($('puzzleft')) watchLock($('puzzleft'), puzzleEnd, { zero: 'New puzzle live' });
  if ($('kickleft')) {
    if (hubd.next && hubd.next.locked) $('kickleft').textContent = 'Locked';
    else watchLock($('kickleft'), kick, { zero: 'Locked' });
  }
  const names = { puzzle: 'Daily Point puzzle', predict: 'Predictor league', manager: 'Manager challenge', scorer: 'Pick the scorer', fantasy: 'Fantasy Point', bingo: 'Matchday bingo' };
  const lockAt = key => key === 'puzzle' ? puzzleEnd : kick;
  const paintHub = () => {
    document.querySelectorAll('[data-chip]').forEach(el => {
      const key = el.dataset.chip;
      const g = games[key];
      const card = el.closest('.gcard');
      if (g && g.done) {
        el.textContent = g.label || 'Done';
        el.classList.remove('is-soon', 'is-last');
        if (card) { card.classList.add('done'); if (!card.querySelector('.tick')) card.insertAdjacentHTML('afterbegin', '<span class="tick" aria-hidden="true">✓</span>'); }
        return;
      }
      if (card) card.classList.remove('done');
      const target = lockAt(key);
      if (!target || (key !== 'puzzle' && hubd.next && hubd.next.locked)) { el.textContent = key === 'puzzle' ? 'New' : 'Locked'; return; }
      watchLock(el, target, {
        zero: key === 'puzzle' ? 'New puzzle live' : 'Locked',
        label: (clock, state) => key === 'puzzle'
          ? (state === 'last' ? `Last chance! · ${clock}` : state === 'soon' ? `Closing soon · ${clock}` : `New · ${clock}`)
          : lockLabel(clock, state),
      });
    });
    const open = ['puzzle', 'predict', 'manager', 'scorer', 'fantasy', 'bingo'].filter(key => !(games[key] && games[key].done) && lockAt(key));
    open.sort((a, b) => WTFCCount.parseTarget(lockAt(a)) - WTFCCount.parseTarget(lockAt(b)));
    const cards = document.querySelector('.cards');
    if (cards) {
      const done = ['puzzle', 'predict', 'manager', 'scorer', 'fantasy', 'bingo'].filter(key => games[key] && games[key].done);
      [...open, ...done].forEach(key => { const card = cards.querySelector(`[data-game="${key}"]`); if (card) cards.append(card); });
    }
    const nextLock = open.length ? Math.min(...open.map(key => WTFCCount.parseTarget(lockAt(key)))) : 0;
    const left = open.filter(key => WTFCCount.parseTarget(lockAt(key)) === nextLock);
    if ($('needplay')) {
      $('needplay').hidden = !left.length;
      if (left.length) $('needplay').innerHTML = `<b>You still need to play</b><p>${left.map(key => esc(names[key])).join(', ')}</p><p class="clock" id="needclock"></p>`;
      if (left.length) watchLock($('needclock'), lockAt(left[0]), { zero: left[0] === 'puzzle' ? 'New puzzle live' : 'Locked', label: (clock, state) => state === 'last' ? `Last chance! · ${clock}` : state === 'soon' ? `Closing soon · ${clock}` : `Locks in ${clock}` });
    }
  };
  paintHub();
  const doneN = ['puzzle', 'predict', 'manager', 'scorer', 'fantasy', 'bingo'].filter(k => games[k] && games[k].done).length;
  if ($('fullhouse')) {
    $('fullhouse').innerHTML = `<div class="ring" style="--p:${doneN / 6}"><b>${doneN}/6</b></div><div><b>${hubd.fullHouse ? 'Full House' : 'Play all 6 this week'}</b><span class="note">${hubd.fullHouse ? 'Full House badge earned. Bragging rights only.' : 'Tick off every game this week for the Full House badge.'}</span></div>`;
  }
  const top = hubd.podium || [];
  const me = hubd.me ? `<p class="note">Your position: ${hubd.me.rank} · ${esc(hubd.me.nickname)} · ${hubd.me.points} point${hubd.me.points === 1 ? '' : 's'}</p>` : '<p class="note">Play a scored game to appear in the Shield.</p>';
  const order = [top[1], top[0], top[2]].filter(Boolean);
  if ($('hubshield')) $('hubshield').innerHTML = `${order.length ? `<ol class="podium">${order.map(r => `<li class="p${r.rank}">${podiumName(r.rank, r.nickname, r.you)}<b>${r.points}</b></li>`).join('')}</ol>` : '<p class="note">No Shield points yet this month.</p>'}${me}`;
}

async function puzzle() {
  const d = await api('/api/play/puzzle');
  if (window.WTFCCount) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const n = new Date(day + 'T12:00:00Z'); n.setUTCDate(n.getUTCDate() + 1);
    const end = n.toISOString().slice(0, 10);
    gameLockLine({ date: end, time: '00:00', locked: false }, 'New puzzle live', () => { if (!d.saved) $('puzzdate').textContent = 'New puzzle live'; });
  }
  $('puzzdate').textContent = d.todayLabel ? `Puzzle for ${d.todayLabel}` : "Today's puzzle";
  $('puzzpts').textContent = puzzleLine(d.points || (status && status.points));
  showSponsor('puzzspon', d.sponsors);
  if (d.challenge && d.challenge.name) showSponsor('puzzspon', { name: d.challenge.name + (d.challenge.beatEnabled ? ' · Beat the sponsor' : ''), logo: d.challenge.logo });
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
    toast('Saved'); if (res.correct) confetti();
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
  gameLockLine(d.match, 'Locked', () => { $('predform').hidden = true; fail($('predmsg'), 'Locked'); });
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
    toast('Saved'); confetti();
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
    gameLockLine(d.match, 'Locked', () => { locked = true; $('mansave').disabled = true; fail($('manmsg'), 'Locked'); });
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
    toast('Saved'); confetti();
    $('manmsg').hidden = true;
    showManEntry(res.match || match, res.picks || st.p);
  };
  $('mancard').onclick = async () => {
    if (st.p.filter(Boolean).length < 11) return;
    made = await WTFC.team({ formation: st.f, picks: st.p.map(by), captain: st.c, manager: store.get('wtfc-nick', ''), teamName: 'Manager challenge', fixture: match ? { opp: match.opponent, home: match.home, logo: match.logo, when: `${match.dateLabel} ${match.time}` } : null, matches, sponsor, gaffer: status && status.manager });
    $('mpic').src = URL.createObjectURL(made); $('mout').showModal(); track('share_card', 'manager');
  };
  $('mshare').onclick = () => { track('share_click', 'manager'); made && WTFC.share(made, 'manager-challenge-xi.jpg', 'My Warrenpoint Town manager challenge XI. Free to play at warrenpointtownfc.co.uk/play/manager #BackThePoint'); };
  $('msave').onclick = () => made && WTFC.save(made, 'manager-challenge-xi.jpg');
  draw();
}

async function scorer() {
  const d = await api('/api/play/scorer');
  $('scorerpts').textContent = scorerLine(d.points || (status && status.points));
  showSponsor('scorerspon', d.sponsors);
  matchCard($('scorergame'), d.match, 'No upcoming league or cup match');
  gameLockLine(d.match, 'Locked', () => { $('scoreropts').querySelectorAll('button').forEach(b => { b.disabled = true; }); fail($('scorermsg'), d.mine ? 'Locked' : 'Picks locked at kick-off.'); });
  if (!d.ok) { fail($('scorermsg'), d.error || 'Pick the scorer needs Play It storage.'); return; }
  if (d.match && d.match.friendly) { fail($('scorermsg'), 'Friendly: no points.'); $('scoreropts').innerHTML = ''; return; }
  const show = mine => {
    if (!mine) return;
    $('scorerentry').hidden = false;
    $('scorerentry').innerHTML = `<b>Your scorer: ${esc(mine.player_name || mine.player)}</b><span>${esc(lockText(d.match))}${mine.points != null ? ` · ${mine.points} point${mine.points === 1 ? '' : 's'}` : ''}</span>`;
    $('scorercard').hidden = false;
  };
  if (d.mine) show(d.mine);
  $('scoreropts').innerHTML = (d.players || []).map(n => `<button type="button" data-p="${esc(n)}" aria-pressed="${d.mine && d.mine.player_name === n ? 'true' : 'false'}" ${d.match && d.match.locked ? 'disabled' : ''}>${esc(n)}</button>`).join('');
  if (d.match && d.match.locked) fail($('scorermsg'), d.mine ? 'Locked' : 'Picks locked at kick-off.');
  $('scoreropts').onclick = async e => {
    const b = e.target.closest('button[data-p]'); if (!b || (d.match && d.match.locked)) return;
    const res = await api('/api/play/scorer', { method: 'POST', body: JSON.stringify({ match: d.match && d.match.id, player: b.dataset.p }) });
    if (!res.ok) { fail($('scorermsg'), res.error || 'Could not save that pick.'); return; }
    toast('Saved'); confetti(); $('scorermsg').hidden = true; show({ player: res.player });
  };
  $('scorercard').onclick = () => showGameCard({ game: 'scorer', title: 'Pick the scorer', line: ($('scorerentry').innerText || '').split('\n')[0], sub: d.match ? `${d.match.dateLabel} · ${d.match.opponent}` : '', sponsor: d.sponsors });
}

async function fantasy() {
  const d = await api('/api/play/fantasy');
  $('fantasypts').textContent = fantasyLine(d.points || (status && status.points));
  showSponsor('fantasyspon', d.sponsors);
  matchCard($('fantasygame'), d.match, 'No upcoming league or cup match');
  gameLockLine(d.match, 'Locked', () => { $('fantasysave').disabled = true; fail($('fantasymsg'), 'Fantasy changes locked at kick-off.'); });
  if (!d.ok) { fail($('fantasymsg'), d.error || 'Fantasy Point needs Play It storage.'); return; }
  let picked = (d.mine && d.mine.players) || [];
  const locked = d.match && d.match.locked;
  const draw = () => {
    const cost = picked.reduce((s, n) => s + ((d.prices || []).find(p => p.name === n) || {}).price || 0, 0);
    $('fantasybudget').textContent = `Budget ${cost}/${d.budget}. Free transfers left before kick-off: ${Math.max(0, (d.freeTransfers || 0) - (d.transfersUsed || 0))}. Season points: ${d.seasonPoints || 0}.`;
    $('fantasyopts').innerHTML = (d.prices || []).map(p => `<button type="button" data-p="${esc(p.name)}" aria-pressed="${picked.includes(p.name) ? 'true' : 'false'}" ${locked ? 'disabled' : ''}>${esc(p.name)} · ${esc(p.position || 'Any')} · ${p.price}</button>`).join('');
    $('fantasycap').innerHTML = picked.map(n => `<option value="${esc(n)}" ${d.mine && d.mine.captain === n ? 'selected' : ''}>${esc(n)}</option>`).join('');
    $('fantasysave').disabled = locked || picked.length !== 5;
  };
  if (d.mine) {
    $('fantasyentry').hidden = false;
    $('fantasyentry').innerHTML = `<b>Your squad is saved</b><span>${d.mine.players.map(esc).join(', ')}. Captain ${esc(d.mine.captain)}. ${esc(lockText(d.match))}</span>`;
    $('fantasycard').hidden = false;
  }
  if (locked) fail($('fantasymsg'), 'Fantasy changes locked at kick-off.');
  $('fantasygaps').textContent = 'If API-Football has no assist or card detail for a NIFL match, those points are left out and appearance, goals and clean sheets still count.';
  draw();
  $('fantasyopts').onclick = e => {
    const b = e.target.closest('button[data-p]'); if (!b || locked) return;
    const n = b.dataset.p;
    if (picked.includes(n)) picked = picked.filter(x => x !== n);
    else if (picked.length < 5) picked = picked.concat(n);
    draw();
  };
  $('fantasysave').onclick = async () => {
    const res = await api('/api/play/fantasy', { method: 'POST', body: JSON.stringify({ players: picked, captain: $('fantasycap').value }) });
    if (!res.ok) { fail($('fantasymsg'), res.error || 'Could not save that squad.'); return; }
    toast('Saved'); confetti();
    $('fantasyentry').hidden = false;
    $('fantasyentry').innerHTML = `<b>Your squad is saved</b><span>${res.players.map(esc).join(', ')}. Captain ${esc(res.captain)}. ${esc(lockText(res.match || d.match))}</span>`;
    $('fantasycard').hidden = false; $('fantasymsg').hidden = true;
  };
  $('fantasycard').onclick = () => showGameCard({ game: 'fantasy', title: 'Fantasy Point', line: 'Your squad is saved', sub: picked.join(', '), sponsor: d.sponsors });
}

async function bingo() {
  const d = await api('/api/play/bingo');
  $('bingopts').textContent = bingoLine(d.points || (status && status.points));
  showSponsor('bingospon', d.sponsors);
  matchCard($('bingogame'), d.match, 'No upcoming league or cup match');
  gameLockLine(d.match, 'Locked', () => { $('bingosave').disabled = true; fail($('bingomsg'), d.mine ? 'Locked' : 'Picks locked at kick-off.'); });
  if (!d.ok) { fail($('bingomsg'), d.error || 'Matchday bingo needs Play It storage.'); return; }
  if (d.match && d.match.friendly) { fail($('bingomsg'), 'Friendly: no points.'); return; }
  let picked = (d.mine && d.mine.events) || [];
  const locked = d.match && d.match.locked;
  const draw = () => {
    $('bingoopts').innerHTML = (d.events || []).map(ev => `<button type="button" data-p="${esc(ev.id)}" aria-pressed="${picked.includes(ev.id) ? 'true' : 'false'}" ${locked ? 'disabled' : ''}>${esc(ev.label)}</button>`).join('');
    $('bingosave').disabled = locked || picked.length !== 3;
  };
  if (d.mine) {
    $('bingoentry').hidden = false;
    const labels = (d.events || []).filter(ev => d.mine.events.includes(ev.id)).map(ev => ev.label);
    $('bingoentry').innerHTML = `<b>Your bingo card is saved</b><span>${labels.map(esc).join(' · ')}. ${esc(lockText(d.match))}${d.mine.points != null ? ` · ${d.mine.points} point${d.mine.points === 1 ? '' : 's'}` : ''}</span>`;
    $('bingocard').hidden = false;
  }
  if (locked) fail($('bingomsg'), d.mine ? 'Locked' : 'Picks locked at kick-off.');
  draw();
  $('bingoopts').onclick = e => {
    const b = e.target.closest('button[data-p]'); if (!b || locked) return;
    const id = b.dataset.p;
    if (picked.includes(id)) picked = picked.filter(x => x !== id);
    else if (picked.length < 3) picked = picked.concat(id);
    draw();
  };
  $('bingosave').onclick = async () => {
    const res = await api('/api/play/bingo', { method: 'POST', body: JSON.stringify({ match: d.match && d.match.id, events: picked }) });
    if (!res.ok) { fail($('bingomsg'), res.error || 'Could not save that bingo card.'); return; }
    toast('Saved'); confetti();
    $('bingoentry').hidden = false;
    $('bingoentry').innerHTML = `<b>Your bingo card is saved</b><span>${esc(lockText(res.match || d.match))}</span>`;
    $('bingocard').hidden = false; $('bingomsg').hidden = true;
  };
  $('bingocard').onclick = () => showGameCard({ game: 'bingo', title: 'Matchday bingo', line: 'Your bingo card is saved', sub: d.match ? d.match.opponent : '', sponsor: d.sponsors });
}

async function tables() {
  const params = new URLSearchParams(location.search);
  let game = ['shield', 'puzzle', 'predictor', 'manager', 'scorer', 'fantasy', 'bingo'].includes(params.get('game')) ? params.get('game') : 'shield';
  let scope = params.get('scope') === 'season' ? 'season' : 'month';
  const titles = { shield: "Supporters' Shield", puzzle: 'Puzzle table', predictor: 'Predictor table', manager: 'Manager table', scorer: 'Scorer table', fantasy: 'Fantasy table', bingo: 'Bingo table' };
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
    $('tablewhen').textContent = `${d.window && d.window.label ? d.window.label : ''} · updated ${d.todayLabel || ''}${game === 'shield' ? ' · breakdown is puzzle/predictor/manager/scorer/fantasy/bingo' : ''}`.replace(/^ · /, '');
    $('tableboard').innerHTML = leagueTable(d.board, game === 'shield');
    $('tablerule').textContent = d.tieBreak || '';
    if (d.me) {
      $('tableme').hidden = false;
      $('tableme').innerHTML = `<b>Your position: ${d.me.rank}</b><span>${esc(d.me.nickname)} · ${d.me.points} point${d.me.points === 1 ? '' : 's'} · played ${d.me.played}</span>${game === 'shield' ? `<span class="note">${d.me.puzzle || 0}/${d.me.predictor || 0}/${d.me.manager || 0}/${d.me.scorer || 0}/${d.me.fantasy || 0}/${d.me.bingo || 0} puzzle/predictor/manager/scorer/fantasy/bingo</span>` : ''}`;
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
      text: `I'm ${d.me.rank} in the Warrenpoint Town Supporters' Shield (${d.window && d.window.label}): ${d.me.points} point${d.me.points === 1 ? '' : 's'}. Free to play at warrenpointtownfc.co.uk/play/tables #BackThePoint`,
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
if ($('gshare')) $('gshare').onclick = () => { const s = window.__gameShare || {}; track('share_click', s.game || 'play'); window.__gameBlob && WTFC.share(window.__gameBlob, 'play-card.jpg', s.title || 'Warrenpoint Town Play It'); };
if ($('gsave')) $('gsave').onclick = () => window.__gameBlob && WTFC.save(window.__gameBlob, 'play-card.jpg');
if ($('gstory')) $('gstory').onclick = async () => {
  const s = window.__gameShare; if (!s || !window.WTFC || !WTFC.posterCard) return;
  const b = await WTFC.posterCard({ ...s, story: true }); window.__gameBlob = b; $('gpic').src = URL.createObjectURL(b);
};

document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.classList.contains('x')) d.close(); }));
boot();
})();
