/* Inner pages: shop, sponsorship, youth, ladies, milltown, clubhouse, news, match, partners. */
(() => {
const S = window.WTFCSite;
if (!S) return;
const { esc, safe, day, ddmmyyyy, slug, paras, load } = S;
const page = document.body.dataset.page;
const put = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };

function youthAge(team) {
  const raw = String(team.ageGroup || team.age || team.name || '');
  const m = raw.match(/u\s*(\d{1,2})/i) || raw.match(/under[-\s]?(\d{1,2})/i);
  return m ? Number(m[1]) : null;
}
function youthScoreAllowed(team) {
  const age = youthAge(team);
  return age == null ? false : age >= 15;
}
function youthResult(team, fx) {
  if (!fx) return '';
  if (!youthScoreAllowed(team)) return fx.played || fx.score ? 'Played' : '';
  return fx.score || (fx.played ? 'Played' : '');
}

if (page === 'shop') {
  load('shop', d => {
    if (d.intro) put('intro', `<p>${esc(d.intro)}</p>`);
    if (d.collectionNote) put('collect', `<p class="note">${esc(d.collectionNote)}</p>`);
    put('products', (d.products || []).filter(p => p && p.name).map(p => {
      const buy = safe(p.stripeLink);
      const price = p.price ? esc(p.price) : 'Price to be confirmed';
      const cta = buy
        ? `<a class="btn p" href="${esc(buy)}" target="_blank" rel="noopener">Buy now</a>`
        : `<a class="btn g" href="/?topic=Shop#contact">Enquire / Reserve</a>`;
      return `<article class="card">${safe(p.image) ? `<img src="${esc(safe(p.image))}" alt="${esc(p.name)}">` : ''}<h3>${esc(p.name)}</h3><div class="price">${price}</div><p>${esc(p.description || '')}</p>${cta}</article>`;
    }).join(''));
  });
}

if (page === 'sponsorship') {
  load('sponsorship', d => {
    if (d.intro) put('intro', `<p>${esc(d.intro)}</p>`);
    put('packages', (d.packages || []).map(p => `<article class="card ${p.status === 'sold' ? 'sold' : ''}"><h3>${esc(p.name)}</h3><div class="price">${esc(p.price || 'Enquire')}</div><p>${esc(p.detail || '')}</p>${p.status === 'sold' ? '<p><span class="flag">Sold for 2026/27</span></p><a class="btn p" href="/?topic=Sponsorship#contact">Enquire for 2027/28</a>' : '<a class="btn p" href="/?topic=Sponsorship#contact">Enquire</a>'}</article>`).join(''));
  });
}

if (page === 'youth' || page === 'ladies') {
  load(page, d => {
    if (d.intro) put('intro', `<p>${esc(d.intro)}</p>`);
    if (page === 'youth') put('safe', `<div class="need">${esc(d.safeguarding || 'Youth match scores are shown only for under-15 teams and older. Under-14 and younger teams are listed as played, with no score. Photos must not show identifiable children.')}</div>`);
    const teams = d.teams || [];
    put('teams', teams.length ? teams.map(t => `<article class="card"><h3>${esc(t.name)}</h3><p>${esc(t.ageGroup || '')}</p><p>${esc(t.coach ? 'Coach: ' + t.coach : 'Coach to be confirmed')}</p><p>${esc(t.training || '')}</p></article>`).join('') : '<div class="need">Team details will be published here soon.</div>');
    const fixtures = d.fixtures || [];
    put('fixtures', fixtures.length ? fixtures.map(fx => {
      const team = teams.find(t => t.id === fx.teamId || t.name === fx.team) || { ageGroup: fx.ageGroup, name: fx.team };
      const result = page === 'youth' ? youthResult(team, fx) : (fx.score || (fx.played ? 'Played' : ''));
      return `<article class="fxr"><div class="d">${esc(fx.date ? ddmmyyyy(fx.date) : '')}</div><div class="t">${esc(fx.team || team.name || '')} ${fx.home === false ? 'away to' : 'v'} ${esc(fx.opponent || '')}<small>${esc(fx.competition || '')}</small></div><span class="ha">${esc(result || (fx.kickoff || ''))}</span></article>`;
    }).join('') : '<div class="need">Fixtures will be published here soon.</div>');
  });
}

if (page === 'milltown') {
  load('milltown', d => {
    if (d.intro) put('intro', `<p>${esc(d.intro)}</p>`);
    if (d.sourceNote) put('source', `<p class="note">${esc(d.sourceNote)}</p>`);
    put('plans', (d.plans || []).map(p => `<li><b>${esc(p.title)}</b>${esc(p.detail || '')}</li>`).join(''));
    put('updates', (d.updates || []).map(u => `<li><strong>${esc(u.date ? ddmmyyyy(u.date) : '')} · ${esc(u.title)}</strong><p>${esc(u.body || '')}</p></li>`).join('') || '<li class="need">Progress updates will appear here once the club adds them.</li>');
    const donate = document.getElementById('donate');
    if (donate) {
      const href = safe(d.donationUrl);
      donate.innerHTML = href ? `<a class="btn p" href="${esc(href)}" target="_blank" rel="noopener">${esc(d.donationCta || 'Support the new Milltown')}</a>` : `<a class="btn p" href="/?topic=Milltown%20redevelopment#contact">${esc(d.donationCta || 'Support the new Milltown')}</a>`;
    }
  });
}

if (page === 'clubhouse') {
  load('clubhouse', d => {
    if (d.intro) put('intro', `<p>${esc(d.intro)}</p>`);
    if (d.notes) put('notes', `<p>${esc(d.notes)}</p>`);
    put('photos', (d.photos || []).filter(p => safe(p.image)).map(p => `<figure><img src="${esc(safe(p.image))}" alt="${esc(p.caption || 'Clubhouse')}"><figcaption>${esc(p.caption || '')}</figcaption></figure>`).join('') || '<div class="need">Clubhouse photos will be added here soon.</div>');
  });
  const form = document.getElementById('hire');
  if (form) form.addEventListener('submit', () => {
    const msg = form.elements.message;
    if (msg && !msg.value.trim()) {
      msg.value = `Clubhouse hire request\nDate: ${form.elements.date.value}\nOccasion: ${form.elements.occasion.value}\nGuests: ${form.elements.guests.value}\n\n${form.elements.details.value || ''}`;
    }
  }, true);
}

if (page === 'news') {
  const slugPart = decodeURIComponent(location.pathname.replace(/^\/news\//, ''));
  load('news', d => {
    const a = (d.articles || []).find(x => (x.slug || slug(x.title)) === slugPart);
    if (!a) { put('article', '<div class="need">This article could not be found. <a href="/#news">Back to news</a></div>'); return; }
    document.title = a.title + ' | Warrenpoint Town FC';
    put('article', `${safe(a.image) ? `<img class="heroimg" src="${esc(safe(a.image))}" alt="">` : ''}<p class="k">${esc([a.category, a.date ? ddmmyyyy(a.date) : ''].filter(Boolean).join(' · '))}</p><h1 style="font-size:clamp(40px,6vw,72px)">${esc(a.title)}</h1>${paras(a.body || a.summary || '')}<p><a class="btn g" href="/#news">All news</a> <button class="btn p" type="button" id="share">Share</button></p>`);
    document.getElementById('share')?.addEventListener('click', async () => {
      const data = { title: a.title, text: a.summary || a.title, url: location.href };
      try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(location.href); } } catch (e) {}
    });
  });
}

if (page === 'partner') {
  const slugPart = decodeURIComponent(location.pathname.replace(/^\/partners\/?/, ''));
  load('partners', d => {
    if (!slugPart || slugPart === 'partners') {
      put('article', `<div class="cards">${(d.stories || []).map(s => `<article class="card"><h3>${esc(s.name)}</h3><p>${esc(s.summary || '')}</p><a class="btn g" href="/partners/${esc(s.slug || slug(s.name))}">Read more</a></article>`).join('')}</div>`);
      return;
    }
    const s = (d.stories || []).find(x => (x.slug || slug(x.name)) === slugPart);
    if (!s) { put('article', '<div class="need">This partner story could not be found.</div>'); return; }
    document.title = s.name + ' | Warrenpoint Town FC';
    put('article', `${safe(s.logo) ? `<img src="${esc(safe(s.logo))}" alt="${esc(s.name)}" style="height:90px;object-fit:contain">` : ''}<h1 style="font-size:clamp(40px,6vw,72px)">${esc(s.name)}</h1><p class="k">${esc(s.title || '')}</p>${paras(s.body || s.summary || '')}${safe(s.link) ? `<p><a class="btn p" href="${esc(safe(s.link))}" target="_blank" rel="noopener">Visit ${esc(s.name)}</a></p>` : '<p class="note">A website link will appear here once the club confirms it.</p>'}`);
  });
}

if (page === 'match') {
  const id = decodeURIComponent(location.pathname.replace(/^\/match\//, ''));
  Promise.all([
    fetch('/api/football').then(r => r.ok ? r.json() : { fixtures: [], team: 5355 }),
    fetch('/content/matches.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : { matches: [] }),
    fetch('/content/fixtures.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : { matches: [], leagueNames: {} }),
    fetch('/content/squad.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : { players: [] })
  ]).then(([fb, cms, extras, squad]) => {
    const fx = (fb.fixtures || []).find(f => {
      const home = f.home.id === fb.team;
      const opp = home ? f.away.name : f.home.name;
      return `${f.date}-${slug(opp)}` === id || id.startsWith(f.date);
    });
    if (!fx) { put('match', '<div class="need">This match could not be found. <a href="/#fixtures">Back to fixtures</a></div>'); return; }
    const home = fx.home.id === fb.team;
    const opp = home ? fx.away.name : fx.home.name;
    const extra = (extras.matches || []).find(m => m.date === fx.date) || {};
    const detail = (cms.matches || []).find(m => m.id === id || (m.date === fx.date && opp.toLowerCase().includes(String(m.opponent || '').toLowerCase().split(' ')[0]))) || {};
    const league = (extras.leagueNames && extras.leagueNames[fx.league]) || fx.league;
    const title = extra.title || `${home ? 'v' : 'Away to'} ${opp}`;
    const finished = ['FT', 'AET', 'PEN'].includes(fx.status);
    const score = finished || ['1H','2H','HT','ET','LIVE'].includes(fx.status) ? `${fx.gh ?? '–'}–${fx.ga ?? '–'}` : 'Kick-off ' + (fx.time || 'TBC');
    document.title = `${title} | Warrenpoint Town FC`;
    const players = (squad.players || []).filter(p => p && p.name && !p.noCard);
    put('match', `<p class="k">${esc(ddmmyyyy(fx.date))} ${esc(fx.time || '')} · ${esc(league)}</p>
      <h1 style="font-size:clamp(40px,6vw,72px)">${esc(title)}</h1>
      <div class="matchscore"><div><img src="${esc(fx.home.logo || '/logo.svg')}" alt="">${esc(fx.home.name)}</div><b>${esc(finished || ['1H','2H','HT','ET','LIVE'].includes(fx.status) ? `${fx.gh ?? '–'}–${fx.ga ?? '–'}` : (fx.time || 'TBC'))}</b><div><img src="${esc(fx.away.logo || '')}" alt="">${esc(fx.away.name)}</div></div>
      <p class="note">${esc(fx.venue || (home ? 'Milltown' : 'Away'))}${detail.attendance ? ' · Attendance ' + esc(detail.attendance) : ''}${detail.matchSponsor || extra.matchSponsor ? ' · Match sponsor: ' + esc(detail.matchSponsor || extra.matchSponsor) : ''}</p>
      <div class="matchgrid">
        <div>
          <h2>Scorers</h2>
          <p>${(detail.scorers || []).length ? esc((detail.scorers || []).map(s => s && typeof s === 'object' ? `${s.player || s.name || ''}${s.minute != null && s.minute !== '' ? ' ' + s.minute + "'" : ''}` : s).join(', ')) : 'Scorers will be added after the match.'}</p>
          <h2>Line-up</h2>
          <p>${(detail.lineup || []).length ? esc(detail.lineup.join(', ')) : 'The line-up will be added when it is confirmed.'}</p>
          ${(detail.bench || []).length ? `<p class="note">Bench: ${esc(detail.bench.join(', '))}</p>` : ''}
          <h2>Highlights</h2>
          ${safe(detail.veoUrl) ? `<p><a class="btn p" href="${esc(safe(detail.veoUrl))}" target="_blank" rel="noopener">Watch highlights</a></p>` : '<div class="need">Highlights will be added after the match.</div>'}
        </div>
        <aside>
          <p><a class="btn p" href="/api/calendar.ics?date=${esc(fx.date)}&opp=${encodeURIComponent(opp)}">Add to calendar</a></p>
          <p><a class="btn g" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(home ? '88 Upper Dromore Road Warrenpoint BT34 3PN' : (fx.venue || opp))}" target="_blank" rel="noopener">Directions</a></p>
          ${home ? (extra.presale && safe(extra.stripeLink) ? `<p><a class="btn p" href="${esc(safe(extra.stripeLink))}" target="_blank" rel="noopener">Buy in advance</a></p>` : '<p class="note">Pay at the turnstile.</p>') : ''}
          <div id="polls"></div>
        </aside>
      </div>`);
    renderPolls(id, finished, players, home);
  }).catch(() => put('match', '<div class="need">Match details could not be loaded.</div>'));
}

function playId() {
  try {
    let id = localStorage.getItem('wtfc-pid') || '';
    try { const parsed = JSON.parse(id); if (typeof parsed === 'string') id = parsed; } catch (e) {}
    if (!/^[0-9a-f-]{36}$/i.test(id || '')) { id = crypto.randomUUID(); localStorage.setItem('wtfc-pid', JSON.stringify(id)); }
    return id;
  } catch (e) { return ''; }
}
function playHeaders() {
  return { 'Content-Type': 'application/json', 'X-Play-Id': playId() };
}

async function renderPolls(match, finished, players, home) {
  const box = document.getElementById('polls');
  if (!box) return;
  box.innerHTML = `<p class="note"><a href="/play/predict">Predictor league</a> · <a href="/play">Play It games</a></p><div id="pollbody"></div>`;
  const body = document.getElementById('pollbody');
  if (!finished) {
    let remote = {};
    try { remote = await fetch('/api/play/predict?match=' + encodeURIComponent(match), { headers: playHeaders(), credentials: 'same-origin' }).then(r => r.json()); } catch (e) { remote = { ok: false }; }
    if (!remote.ok) {
      body.innerHTML = `<div class="need">${esc(remote.error || 'Score predictions are not available just now. The rest of this match page still works.')}</div>`;
      return;
    }
    if (remote.match && remote.match.friendly) {
      body.innerHTML = `<h2>Score predictor</h2><p class="note">Friendly: no points.</p>`;
      return;
    }
    const lockLine = remote.match ? (remote.match.locked ? 'Locked' : `Locks at ${remote.match.time || '15:00'} on ${remote.match.dateLabel}`) : '';
    const lockTarget = remote.match ? `${remote.match.date}T${remote.match.time || '15:00'}:00` : '';
    if (remote.match && remote.match.locked) {
      body.innerHTML = `<h2>Score predictor</h2><p class="note">${remote.mine ? 'Your prediction: ' + esc(remote.mine.home_goals + '–' + remote.mine.away_goals) + '. Locked' : 'Predictions locked at kick-off.'}</p>`;
      return;
    }
    body.innerHTML = `<h2>Score predictor</h2><p class="clock" id="matchlock"></p><form class="poll" id="pred"><label>Warrenpoint Town<input name="home" type="number" min="0" max="19" required value="${remote.mine ? remote.mine.home_goals : ''}"></label><label>Opponents<input name="away" type="number" min="0" max="19" required value="${remote.mine ? remote.mine.away_goals : ''}"></label><button class="btn p" type="submit">Save prediction</button><p class="note" id="predout">${remote.mine ? 'Your prediction: ' + esc(remote.mine.home_goals + '–' + remote.mine.away_goals) + '. ' + esc(lockLine) : 'Predict the score before kick-off. One entry per player id.'}</p></form>`;
    if (window.WTFCCount && lockTarget) WTFCCount.watch(document.getElementById('matchlock'), lockTarget, {
      zero: 'Locked',
      label: (clock, state) => state === 'last' ? `Last chance! · ${clock}` : state === 'soon' ? `Closing soon · ${clock}` : `Locks in ${clock}`,
      onZero: () => { const form = document.getElementById('pred'); if (form) form.hidden = true; const note = document.getElementById('predout'); if (note) note.textContent = 'Locked'; },
    });
    document.getElementById('pred').addEventListener('submit', async e => {
      e.preventDefault();
      const homeG = +e.target.home.value, awayG = +e.target.away.value;
      let res = {};
      try { res = await fetch('/api/play/predict', { method: 'POST', headers: playHeaders(), credentials: 'same-origin', body: JSON.stringify({ match, home: homeG, away: awayG }) }).then(r => r.json()); } catch (err) { res = { ok: false, error: 'Could not reach Play It. Check your connection and try again.' }; }
      document.getElementById('predout').textContent = res.ok ? 'Saved. Your prediction: ' + homeG + '–' + awayG + '. ' + lockLine : (res.error || 'Could not save that prediction.');
    });
    return;
  }
  let remote = {};
  try { remote = await fetch('/api/play/motm?match=' + encodeURIComponent(match), { headers: playHeaders(), credentials: 'same-origin' }).then(r => r.json()); } catch (e) { remote = { ok: false }; }
  if (!remote.ok) {
    body.innerHTML = `<div class="need">${esc(remote.error || 'Man of the Match voting is not available just now. The rest of this match page still works.')}</div>`;
    return;
  }
  const votes = remote.votes || {};
  const winner = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  if (!remote.open) {
    body.innerHTML = `<h2>Man of the Match</h2><p class="note">${esc(remote.reason || 'Voting is closed.')}${winner ? ' Leader: ' + esc(winner[0]) + '.' : ''}${remote.mine ? ' Your vote: ' + esc(remote.mine) + '.' : ''}</p>${winner ? '<button class="btn p" type="button" id="motmcard">Make a winner card</button>' : ''}`;
  } else {
    body.innerHTML = `<h2>Man of the Match</h2><div class="poll">${players.map(p => `<button class="btn g" type="button" data-p="${esc(p.name)}"${remote.mine ? ' disabled' : ''}>${esc(p.fullName || p.name)}${votes[p.name] ? ' · ' + votes[p.name] : ''}</button>`).join('')}</div><p class="note" id="motmout">${remote.mine ? 'Saved. Your vote: ' + esc(remote.mine) : 'Vote for Man of the Match. One vote per player id.'}${winner ? ' Current leader: ' + esc(winner[0]) + '.' : ''}</p>${winner ? '<button class="btn p" type="button" id="motmcard">Make a winner card</button>' : ''}`;
    box.querySelectorAll('button[data-p]').forEach(btn => btn.addEventListener('click', async () => {
      let next = {};
      try { next = await fetch('/api/play/motm?match=' + encodeURIComponent(match), { method: 'POST', headers: playHeaders(), credentials: 'same-origin', body: JSON.stringify({ player: btn.dataset.p }) }).then(r => r.json()); } catch (e) { next = { ok: false, error: 'Could not reach Play It. Check your connection and try again.' }; }
      document.getElementById('motmout').textContent = next.ok ? 'Saved. Your vote: ' + (next.mine || btn.dataset.p) : (next.error || 'Could not save that vote.');
      if (next.ok) box.querySelectorAll('button[data-p]').forEach(b => { b.disabled = true; });
    }));
  }
  document.getElementById('motmcard')?.addEventListener('click', async () => {
    const p = players.find(x => x.name === (winner && winner[0])) || players[0];
    if (!p || !window.WTFC) return;
    const blob = await WTFC.card(p, '2026/27', 24);
    WTFC.save(blob, `wtfc-motm-${WTFC.slug(p.fullName || p.name)}.jpg`);
  });
}

if (page === 'academy' || document.getElementById('playform-form')) {
  load('academy', d => {
    if (d.intro) put('intro', `<p>${esc(d.intro)}</p>`);
    const sel = document.getElementById('group');
    if (sel) {
      const want = (new URLSearchParams(location.search).get('play') || '').toLowerCase();
      sel.innerHTML = (d.routes || []).map(r => {
        const on = want && ((r.group || '').toLowerCase() === want || (r.topic || '').toLowerCase() === want);
        return `<option value="${esc(r.topic)}" data-group="${esc(r.group)}"${on ? ' selected' : ''}>${esc(r.group)}</option>`;
      }).join('');
    }
  });
  const form = document.getElementById('playform-form');
  if (form) form.addEventListener('submit', () => {
    const topic = form.elements.topic;
    const group = form.elements.group;
    if (topic && group) topic.value = group.value;
    const msg = form.elements.message;
    if (msg) msg.value = `Want to play: ${group.options[group.selectedIndex].dataset.group}\nName: ${form.elements.name.value}\nAge group: ${form.elements.age.value}\n\n${form.elements.details.value || ''}`;
  }, true);
}

document.querySelectorAll('form[data-contact]').forEach(form => {
  if (!form.elements.role) return;
  form.addEventListener('submit', () => {
    const msg = form.elements.message;
    if (msg && !/^Role:/.test(msg.value)) msg.value = `Role: ${form.elements.role.value}\n\n${msg.value}`;
  }, true);
});
})();
