(() => {
  const $ = i => document.getElementById(i);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const path = location.pathname.replace(/\/$/, '') || '/play';
  const store = {
    get(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  function pid() {
    let id = '';
    try { const raw = localStorage.getItem('wtfc-pid'); if (raw && /^[0-9a-f-]{36}$/i.test(raw)) id = raw; } catch (e) {}
    if (!id) {
      const saved = store.get('wtfc-pid', '');
      if (typeof saved === 'string' && /^[0-9a-f-]{36}$/i.test(saved)) id = saved;
    }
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
  function ddmmyyyy(iso) {
    const [y, m, d] = String(iso || '').slice(0, 10).split('-');
    return d && m && y ? `${d}-${m}-${y}` : '';
  }

  document.querySelectorAll('form[data-play-signup]').forEach(form => {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const out = form.querySelector('[data-sent]');
      const consent = form.elements.consent;
      if (!form.elements.email.value.trim()) { if (out) out.textContent = 'Enter an email address.'; return; }
      if (!consent.checked) { consent.focus(); if (out) out.textContent = 'Please tick the box if you want club emails.'; return; }
      const r = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.elements.email.value.trim(),
          consent: true,
          source: form.dataset.source || 'play-it-prompt',
          linkPlayer: !!(form.elements.linkPlayer && form.elements.linkPlayer.checked),
          playerId: pid(),
          website: form.elements.website ? form.elements.website.value : '',
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (out) out.textContent = data.ok ? (data.message || 'Thanks, your sign-up has been received.') : (data.error || 'The sign-up did not go through.');
      if (data.ok) form.reset();
    });
  });

  async function history() {
    const d = await api('/api/play/history');
    if (!d.ok) { $('histmsg').hidden = false; $('histmsg').textContent = d.error || 'History quiz storage is not ready yet.'; $('histlead').hidden = true; return; }
    const round = d.round || { questions: [] };
    const roundLabel = /^\d{4}-\d{2}-\d{2}$/.test(round.roundId) ? ddmmyyyy(round.roundId) : String(round.roundId || '').replace(/^week-/, '');
    const pointWord = (d.points || 1) === 1 ? 'point' : 'points';
    $('histlead').textContent = `${round.cadence === 'weekly' ? 'This week\'s' : 'Today\'s'} round, ${round.cadence === 'weekly' ? 'week starting ' : ''}${roundLabel}. ${round.placeholderOnly ? 'These are placeholder questions until the club adds verified CMS questions.' : 'Answer the CMS questions.'} ${d.points || 1} ${pointWord} per correct answer.`;
    if (d.saved) {
      $('histentry').hidden = false;
      $('histentry').innerHTML = `<b>Round saved</b><span>${d.saved.score} / ${d.saved.total}</span>`;
      $('histform').hidden = true;
      return;
    }
    $('histform').innerHTML = round.questions.map(q => `<fieldset class="stack"><legend>${esc(q.question)}${q.placeholder ? ' <span class="badge">PLACEHOLDER</span>' : ''}</legend><div class="opts">${(q.options || []).map(o => `<button type="button" data-q="${esc(q.id)}" data-g="${esc(o)}">${esc(o)}</button>`).join('')}</div></fieldset>`).join('') + '<button class="btn p" type="submit">Save answers</button>';
    const answers = {};
    $('histform').onclick = e => {
      const b = e.target.closest('button[data-q]');
      if (!b) return;
      answers[b.dataset.q] = b.dataset.g;
      b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    };
    $('histform').onsubmit = async e => {
      e.preventDefault();
      const res = await api('/api/play/history', { method: 'POST', body: JSON.stringify({ answers }) });
      if (!res.ok) { $('histmsg').hidden = false; $('histmsg').textContent = res.error || 'Could not save the quiz.'; return; }
      $('histentry').hidden = false;
      $('histentry').innerHTML = `<b>${res.score} / ${res.total}</b><ol class="histresults">${(res.detail || []).map(x => `<li>${x.correct ? 'Correct.' : 'Answer: ' + esc(x.answer) + '.'} ${esc(x.explanation || '')}</li>`).join('')}</ol>`;
      $('histform').hidden = true;
    };
  }

  async function passport() {
    const d = await api('/api/play/passport');
    const stamps = d.stamps || [];
    $('passlist').innerHTML = stamps.length ? stamps.map(s => `<div class="saved"><b>${esc(s.matchId)}</b><span>Stamped ${esc(ddmmyyyy(s.stampedAt) || s.dateLabel)}</span></div>`).join('') : '<p class="note">No stamps yet. Scan the Milltown poster at a home league or cup game.</p>';
  }

  async function checkin() {
    const params = new URLSearchParams(location.search);
    const match = params.get('match') || '';
    const code = params.get('code') || '';
    const d = await api('/api/play/checkin?match=' + encodeURIComponent(match) + '&code=' + encodeURIComponent(code));
    if (d.match) $('checklead').textContent = `Warrenpoint Town v ${d.match.opponent} on ${d.match.dateLabel}. Check-in is for fans aged 13 or over.`;
    $('checkform').onsubmit = async e => {
      e.preventDefault();
      if (!$('checkform').elements.age13.checked) {
        $('checkmsg').hidden = false;
        $('checkmsg').textContent = 'Check-in is for fans aged 13 or over. Nothing was saved.';
        return;
      }
      const res = await api('/api/play/checkin', { method: 'POST', body: JSON.stringify({ match, code, age13: true }) });
      if (!res.ok) { $('checkmsg').hidden = false; $('checkmsg').textContent = res.error || 'Could not check in.'; return; }
      $('checkentry').hidden = false;
      $('checkentry').innerHTML = res.already
        ? '<b>Already stamped</b><span>This match is already on your passport. Marketing emails stay optional.</span>'
        : `<b>Stamp collected</b><span>${res.points || 0} loyalty point${(res.points || 0) === 1 ? '' : 's'}. Marketing emails stay optional.</span>`;
    };
  }

  async function rewards() {
    const d = await api('/api/play/rewards');
    if (!d.ok) { $('rewardlist').innerHTML = `<p class="need">${esc(d.error || 'Streak rewards are not available just now.')}</p>`; $('rewardlead').hidden = true; $('rewardterms').hidden = true; return; }
    $('rewardterms').innerHTML = `<h2>Terms</h2><p>${esc(d.terms || '')}</p>`;
    const have = d.rewards || [];
    $('rewardlist').innerHTML = (d.milestones || []).map(m => {
      const got = have.find(r => r.milestone_id === m.id);
      return `<div class="saved"><b>${esc(m.label)}</b><span>${got ? 'Code: ' + esc(got.code) : 'Keep the streak going to earn this small shop discount.'}</span></div>`;
    }).join('') || '<p class="note">No streak rewards are configured yet.</p>';
  }

  if (path === '/play/history') history();
  if (path === '/play/passport') passport();
  if (path === '/play/checkin') checkin();
  if (path === '/play/rewards') rewards();
})();
