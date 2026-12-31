/* Shared site behaviour: banner, nav, live score, contact topics, newsletter. */
(() => {
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe = u => /^(https?:\/\/|\/(?!\/))/i.test(u || '') ? u : '';
const day = s => { if (!s) return null; const [y,m,d] = String(s).slice(0,10).split('-').map(Number); return new Date(y, m-1, d); };
const ddmmyyyy = s => { const dt = day(s); if (!dt) return ''; const p = n => String(n).padStart(2,'0'); return `${p(dt.getDate())}-${p(dt.getMonth()+1)}-${dt.getFullYear()}`; };
const stamp = (d, t) => `${ddmmyyyy(d)}${t ? ' ' + t : ''}`;
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const paras = s => String(s || '').split(/\n\s*\n/).map(p => `<p>${esc(p.trim()).replace(/\n/g,'<br>')}</p>`).join('');
const londonTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
let footballFeed;
const football = () => footballFeed || (footballFeed = fetch('/api/football').then(r => r.ok ? r.json() : Promise.reject(r.status)));
const load = (name, fn) => fetch(`/content/${name}.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(fn).catch(e => console.warn('content/' + name, e));

const TOPIC_MAP = {
  volunteer: 'Volunteering', volunteering: 'Volunteering',
  sponsorship: 'Sponsorship', sponsor: 'Sponsorship',
  clubhouse: 'Clubhouse hire', hire: 'Clubhouse hire',
  tickets: 'Tickets and matchdays', shop: 'Shop',
  membership: 'Membership / season ticket',
  youth: 'Youth football', ladies: 'Ladies football',
  walking: 'Walking football', milltown: 'Milltown redevelopment',
  play: 'Playing for the club'
};

function applyTopic() {
  const sel = document.getElementById('c-topic');
  if (!sel) return;
  const q = new URLSearchParams(location.search);
  const raw = (q.get('topic') || '').trim();
  const mapped = TOPIC_MAP[raw.toLowerCase()] || raw;
  if (mapped && [...sel.options].some(o => o.value === mapped || o.textContent === mapped)) {
    sel.value = mapped;
  }
  if (location.hash === '#contact' || q.get('topic')) scrollToHash('contact');
}

function scrollToHash(id) {
  const box = document.getElementById(id);
  if (!box) return;
  const go = () => box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  go();
  requestAnimationFrame(go);
  setTimeout(go, 400);
  setTimeout(go, 1200);
  setTimeout(go, 2400);
}

function wireNav() {
  const nav = document.getElementById('nav'), menu = document.getElementById('menu');
  if (!nav || !menu) return;
  menu.addEventListener('click', () => { const o = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', o); });
  nav.addEventListener('click', e => { if (e.target.tagName === 'A') { nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); } });
}

function wireContact(form) {
  if (!form) return;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const out = form.querySelector('[data-sent]') || document.getElementById('sent');
    const btn = form.querySelector('button[type=submit]');
    if (!form.checkValidity()) { form.reportValidity(); return; }
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    if (out) out.style.display = 'none';
    let ok = false;
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      ok = r.ok && (await r.json()).ok === true;
    } catch (err) {}
    if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || 'Send message'; }
    if (out) {
      out.style.display = 'block';
      out.textContent = ok ? `Thanks, ${form.elements.name.value}. Your message has been sent to the club.` : "Sorry, your message didn't send. Please try again later, or message the club on our social media channels.";
    }
    if (ok) form.reset();
  });
}

function wireNewsletter(form) {
  if (!form) return;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const out = form.querySelector('[data-sent]');
    const email = form.elements.email, consent = form.elements.consent;
    if (!email.value.trim() || !email.checkValidity()) { email.reportValidity(); return; }
    if (!consent.checked) { consent.focus(); if (out) { out.style.display = 'block'; out.textContent = 'Please tick the box to sign up.'; } return; }
    let ok = false;
    try {
      const r = await fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.value.trim(), name: (form.elements.name && form.elements.name.value) || '', consent: true, source: form.dataset.source || 'homepage', website: form.elements.website ? form.elements.website.value : '' }) });
      const data = await r.json().catch(() => ({}));
      ok = r.ok && data.ok === true;
      if (out) {
        out.style.display = 'block';
        out.textContent = ok ? (data.message || 'Check your email and confirm the sign-up. You are not on the list until you click the link.') : "The sign-up didn't go through. Please try again later.";
      }
      if (ok) form.reset();
      return;
    } catch (err) {}
    if (out) {
      out.style.display = 'block';
      out.textContent = "The sign-up didn't go through. Please try again later.";
    }
    if (ok) form.reset();
  });
}

async function liveBanner() {
  const bar = document.getElementById('livebar');
  if (!bar) return;
  try {
    const data = await football();
    const liveCodes = ['1H','2H','HT','ET','BT','P','LIVE','INT'];
    const today = new Date(); today.setHours(0,0,0,0);
    const live = (data.fixtures || []).find(x => liveCodes.includes(x.status));
    const matchday = (data.fixtures || []).find(x => {
      const dt = day(x.date); return dt && dt.getTime() === today.getTime();
    });
    const fx = live || matchday;
    if (!fx) return;
    const home = fx.home.id === data.team;
    const us = home ? fx.gh : fx.ga, them = home ? fx.ga : fx.gh;
    const opp = home ? fx.away.name : fx.home.name;
    const score = (us != null && them != null) ? `${us}–${them}` : 'Kick-off today';
    const label = live ? 'Live' : 'Matchday';
    bar.classList.add('on');
    bar.innerHTML = `<a href="/match/${esc(fx.date)}-${esc(slug(opp))}">${label}: Warrenpoint Town ${esc(score)} ${esc(opp)}</a>`;
  } catch (e) {}
}

// A game is over once it has a final status, or two hours after kick-off if the result is late. London clocks.
const OVER = ['FT','AET','PEN','PST','CANC','ABD','AWD','WO'];
function gameOver(f, now) {
  const clock = londonTime.format(now).replace(' ', 'T');
  return OVER.includes(f.status) || Date.parse(clock + 'Z') - Date.parse(`${f.date}T${f.time || '15:00'}Z`) >= 2 * 3600e3;
}
const opponent = (f, team) => f.home.id === team ? f.away.name : f.home.name;
const matchLink = (f, team) => `/match/${f.date}-${slug(opponent(f, team))}`;

// The club's own message stays up through its last day. With no last day, a message that links to a
// match comes down when that match is over, and any other message stays until it is changed.
function ownBanner(d, data, now) {
  const text = String(d.banner || '').trim(), link = String(d.bannerLink || '').trim();
  if (!text) return null;
  const today = londonTime.format(now).slice(0, 10);
  if (d.bannerUntil) return String(d.bannerUntil).slice(0, 10) >= today ? { text, link } : null;
  const match = link.match(/\/match\/(\d{4}-\d{2}-\d{2})-/);
  if (match) {
    const game = ((data && data.fixtures) || []).find(f => f.date === match[1]);
    if (match[1] < today || (game && gameOver(game, now))) return null;
  }
  return { text, link };
}

function matchBanner(data, extras, now) {
  const f = ((data && data.fixtures) || []).filter(x => !gameOver(x, now)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  if (!f) return null;
  const home = f.home.id === data.team, opp = opponent(f, data.team);
  const extra = ((extras && extras.matches) || []).find(m => m.date === f.date && (!m.opponent || opp.toLowerCase().includes(String(m.opponent).toLowerCase())));
  const when = `${ddmmyyyy(f.date)}${f.time && f.status !== 'TBD' ? `, ${f.time} kick-off` : ''}`;
  return { text: `${(extra && extra.title) || 'Next match'}: ${opp} ${home ? 'at Milltown' : 'away'} on ${when}.${home ? " Get there early and back the 'Point." : ''}`, link: matchLink(f, data.team) };
}

async function applyBanner(d) {
  const b = document.getElementById('banner');
  if (!b) return;
  let show = null;
  if (d.bannerOn) {
    const now = new Date();
    const data = await football().catch(() => null);
    show = ownBanner(d, data, now);
    if (!show && data) {
      const extras = await fetch('/content/fixtures.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
      show = matchBanner(data, extras, now);
    }
  }
  b.hidden = !show;
  if (!show) return;
  const href = safe(show.link);
  b.innerHTML = href ? `<a href="${esc(href)}">${esc(show.text)}</a>` : esc(show.text);
}

function applySite(d) {
  applyBanner(d);
  const md = document.getElementById('matchday');
  if (md && d.matchday) md.innerHTML = paras(d.matchday);
  const access = document.getElementById('access');
  if (access) {
    if (d.accessibility && String(d.accessibility).trim()) access.innerHTML = paras(d.accessibility);
    else access.innerHTML = '<div class="need"><strong>Accessibility details still needed.</strong> The accessible entrance, wheelchair viewing spaces, accessible toilets and a visit contact will be published here once the club confirms them.</div>';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  wireNav();
  applyTopic();
  if (location.hash && location.hash !== '#contact') scrollToHash(location.hash.slice(1));
  window.addEventListener('load', () => {
    if (location.hash === '#contact' || new URLSearchParams(location.search).get('topic')) scrollToHash('contact');
    else if (location.hash) scrollToHash(location.hash.slice(1));
  });
  document.querySelectorAll('form[data-contact]').forEach(wireContact);
  document.querySelectorAll('form[data-newsletter]').forEach(wireNewsletter);
  const yr = document.getElementById('yr');
  if (yr) yr.textContent = new Date().getFullYear();
  load('site', applySite);
  liveBanner();
});

window.WTFCSite = { esc, safe, day, ddmmyyyy, stamp, slug, paras, load, football, gameOver, TOPIC_MAP };
})();
