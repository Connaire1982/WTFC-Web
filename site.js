/* Shared site behaviour: banner, nav, live score, contact topics, newsletter. */
(() => {
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe = u => /^(https?:\/\/|\/(?!\/))/i.test(u || '') ? u : '';
const day = s => { if (!s) return null; const [y,m,d] = String(s).slice(0,10).split('-').map(Number); return new Date(y, m-1, d); };
const ddmmyyyy = s => { const dt = day(s); if (!dt) return ''; const p = n => String(n).padStart(2,'0'); return `${p(dt.getDate())}-${p(dt.getMonth()+1)}-${dt.getFullYear()}`; };
const stamp = (d, t) => `${ddmmyyyy(d)}${t ? ' ' + t : ''}`;
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const paras = s => String(s || '').split(/\n\s*\n/).map(p => `<p>${esc(p.trim()).replace(/\n/g,'<br>')}</p>`).join('');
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
      const r = await fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.value.trim(), name: (form.elements.name && form.elements.name.value) || '', consent: true, website: form.elements.website ? form.elements.website.value : '' }) });
      ok = r.ok && (await r.json()).ok === true;
    } catch (err) {}
    if (out) {
      out.style.display = 'block';
      out.textContent = ok ? "Thanks. You're on the list for club news, tickets and offers." : "The sign-up didn't go through. Please try again later.";
    }
    if (ok) form.reset();
  });
}

async function liveBanner() {
  const bar = document.getElementById('livebar');
  if (!bar) return;
  try {
    const data = await fetch('/api/football').then(r => r.ok ? r.json() : Promise.reject());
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

function applySite(d) {
  const b = document.getElementById('banner');
  if (b) {
    const on = d.bannerOn && d.banner;
    b.hidden = !on;
    if (on) {
      const href = safe(d.bannerLink);
      b.innerHTML = href ? `<a href="${esc(href)}">${esc(d.banner)}</a>` : esc(d.banner);
    }
  }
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

window.WTFCSite = { esc, safe, day, ddmmyyyy, stamp, slug, paras, load, TOPIC_MAP };
})();
