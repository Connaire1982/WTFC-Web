/* Homepage: fixtures, news, squad, CMS sections, polls. */
(() => {
const S = window.WTFCSite;
const { esc, safe, day, ddmmyyyy, stamp, slug, paras, load } = S;
const today = new Date(); today.setHours(0,0,0,0);
const fmt = dt => dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

let fixtures = [
 {d:'2026-12-26', t:'15:00', opp:'Newry City', ha:'H', comp:'BOYLE Sports Championship', ven:'Milltown', ko:'15:00', title:'Boxing Day derby'}
];
let extras = { leagueNames: { Championship: 'BOYLE Sports Championship' }, tableName: 'BOYLE Sports Championship', matches: [] };
let articles = [];
let showAll = false;
let haFilter = 'all';
let cur = 'up';

const leagueName = raw => extras.leagueNames[raw] || extras.leagueNames[String(raw)] || raw;
const extraFor = f => (extras.matches || []).find(m => m.date === f.d && (!m.opponent || f.opp.toLowerCase().includes(String(m.opponent).toLowerCase()) || String(m.opponent).toLowerCase().includes(f.opp.toLowerCase())));
const matchId = f => `${f.d}-${slug(f.opp)}`;
const maps = f => {
  const q = f.ha === 'H' ? '88 Upper Dromore Road Warrenpoint BT34 3PN' : (f.ven && f.ven !== 'Away' ? f.ven + ' ' + f.opp : f.opp + ' football ground');
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
};

function fixtureRow(f, which) {
  const dt = day(f.d);
  const [a,b] = f.ha === 'H' ? ['Warrenpoint Town', f.opp] : [f.opp, 'Warrenpoint Town'];
  const ca = f.hl ? `<img class="crest" src="${esc(f.ha==='H'?f.ul:f.ol)}" alt="">` : '';
  const cb = f.hl ? `<img class="crest" src="${esc(f.ha==='H'?f.ol:f.ul)}" alt="">` : '';
  const x = extraFor(f) || {};
  const title = x.title || f.title;
  const league = leagueName(f.comp);
  const comp = title && title !== league ? `${title} · ${league}` : (title || league);
  const sponsor = f.ha === 'H' && x.matchSponsor ? ` · Match sponsor: ${x.matchSponsor}` : '';
  const tickets = which === 'up' ? (x.presale && safe(x.stripeLink) ? `<a class="mini" href="${esc(safe(x.stripeLink))}" target="_blank" rel="noopener">Buy in advance</a>` : `<span class="mini">${f.ha==='H' ? 'Pay at the turnstile' : 'Away'}</span>`) : '';
  const cal = f.d ? `<a class="mini" href="/api/calendar.ics?date=${esc(f.d)}&opp=${encodeURIComponent(f.opp)}">Add to calendar</a>` : '';
  const dir = which === 'up' ? `<a class="mini" href="${esc(maps(f))}" target="_blank" rel="noopener">Directions</a>` : '';
  const result = which === 'up' ? (f.ha === 'H' ? 'Home' : 'Away') : (f.sc || 'Score to add');
  return `<article class="fxr"><div class="d">${f.d ? esc(ddmmyyyy(f.d)) : 'Earlier'}<small>${f.d && dt ? esc(dt.toLocaleDateString('en-GB',{weekday:'long'})) : 'this season'}</small></div><div class="t"><a href="/match/${esc(matchId(f))}">${ca}${esc(a)} v ${cb}${esc(b)}</a><small>${esc(comp)} · ${esc(f.ven)}${which==='up' ? ' · ' + esc(f.ko || f.t || 'KO TBC') : ''}${esc(sponsor)}</small></div><div class="acts"><span class="ha ${f.ha==='H'?'h':''}">${esc(result)}</span>${tickets}${cal}${dir}</div></article>`;
}

function show(which) {
  cur = which;
  document.getElementById('t-up').setAttribute('aria-selected', which === 'up');
  document.getElementById('t-res').setAttribute('aria-selected', which !== 'up');
  let rows = fixtures.filter(f => which === 'up' ? (!f.d || day(f.d) >= today) && !f.played : (f.d && day(f.d) < today) || f.played);
  if (haFilter !== 'all') rows = rows.filter(f => f.ha === haFilter);
  if (which !== 'up') rows = rows.slice().reverse();
  const mobile = window.matchMedia('(max-width: 720px)').matches;
  const limit = which === 'up' && mobile && !showAll ? 5 : rows.length;
  const visible = rows.slice(0, limit);
  const fx = document.getElementById('fx');
  fx.innerHTML = visible.length ? visible.map(f => fixtureRow(f, which)).join('') : '<p>No matches to show.</p>';
  const more = document.getElementById('fxmore');
  if (more) {
    more.hidden = !(which === 'up' && mobile && rows.length > 5);
    more.textContent = showAll ? 'Show fewer fixtures' : 'Show all fixtures';
  }
}

function renderNews() {
  const list = articles.slice(0, 6);
  document.getElementById('newslist').innerHTML = list.map(n => {
    const href = '/news/' + encodeURIComponent(n.slug || slug(n.title));
    return `<article><a class="card" href="${esc(href)}">${n.image ? `<img class="pic" src="${esc(n.image)}" alt="" loading="lazy">` : ''}<div class="body"><span class="k">${esc([n.category, n.date ? ddmmyyyy(n.date) : ''].filter(Boolean).join(' · '))}</span><h3>${esc(n.title)}</h3><p>${esc(n.summary || '')}</p></div><span class="more">Read more</span></a></article>`;
  }).join('');
}

function renderSponsors(list) {
  const box = document.getElementById('spons');
  if (!box) return;
  box.innerHTML = (list || []).filter(s => s && s.name).map(s => {
    const logo = safe(s.logo);
    const inner = `${logo ? `<img src="${esc(logo)}" alt="${esc(s.name)}" loading="lazy">` : `<span>${esc(s.name)}</span>`}${s.note ? `<small>${esc(s.note)}</small>` : ''}`;
    const cls = s.main ? 'glh' : (s.group === 'league' ? 'league tile' : 'tile');
    const body = safe(s.link) ? `<a class="${cls}" href="${esc(safe(s.link))}" target="_blank" rel="noopener">${inner}</a>` : `<div class="${cls}">${inner}</div>`;
    return body;
  }).join('');
}

function initials(name) {
  return String(name || '').split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
}

function renderSquad(players) {
  document.getElementById('sq').innerHTML = (players || []).filter(p => p && p.name).sort((x,y) => (x.number ?? 999) - (y.number ?? 999)).map(p => {
    const photo = safe(p.photo);
    const pic = photo ? `<img src="${esc(photo)}" alt="" loading="lazy">` : `<div class="ph" aria-hidden="true"><span>${esc(initials(p.fullName || p.name))}</span></div>`;
    const pos = p.position ? `<small>${esc(p.position)}</small>` : `<small>Position to be confirmed</small>`;
    return `<div>${pic}<b>${esc(p.number ?? '')}</b><span>${esc(p.name)}${p.captain ? ' (C)' : ''}${pos}</span>${p.noCard ? '' : `<button type="button" data-n="${esc(p.name)}" aria-label="Open player card for ${esc(p.fullName || p.name)}"></button>`}</div>`;
  }).join('');
}

let next = fixtures.find(f => f.d && day(f.d) >= today);
const cnt = document.getElementById('count');
function tick() {
  if (!cnt) return;
  if (!next) { cnt.style.display = 'none'; return; }
  const [h,m] = (next.t || '15:00').split(':').map(Number);
  const t = day(next.d); t.setHours(h, m);
  let s = Math.max(0, (t - new Date()) / 1000);
  const parts = [[Math.floor(s/86400),'days'],[Math.floor(s%86400/3600),'hours'],[Math.floor(s%3600/60),'mins'],[Math.floor(s%60),'secs']];
  cnt.innerHTML = parts.map(([v,l]) => `<div>${v}<small>${l}</small></div>`).join('');
}
tick(); setInterval(tick, 1000);

function applyNext() {
  if (!next) return;
  const x = extraFor(next) || {};
  const us = `<div><img class="badge" src="/logo.svg" alt="">Warrenpoint Town</div>`;
  const themLogo = next.ol ? `<img class="badge" src="${esc(next.ol)}" alt="" style="object-fit:contain;background:#fff">` : `<div class="badge" style="background:#e8eef5;color:#000D52">${esc((next.opp || '').slice(0,2).toUpperCase())}</div>`;
  const them = `<div>${themLogo}${esc(next.opp)}</div>`;
  document.getElementById('nxvs').innerHTML = next.ha === 'H' ? us + '<b>v</b>' + them : them + '<b>v</b>' + us;
  document.getElementById('nxh').textContent = x.title || next.title || leagueName(next.comp);
  document.getElementById('nxmeta').textContent = `${fmt(day(next.d))} · ${next.ven} · ${next.t || next.ko || 'KO TBC'} kick-off`;
  const more = document.getElementById('nxmore');
  if (more) more.href = '/match/' + matchId(next);
  tick();
}

document.getElementById('t-up').addEventListener('click', () => show('up'));
document.getElementById('t-res').addEventListener('click', () => show('res'));
document.querySelectorAll('[data-ha]').forEach(btn => btn.addEventListener('click', () => {
  haFilter = btn.dataset.ha;
  document.querySelectorAll('[data-ha]').forEach(b => b.setAttribute('aria-selected', b === btn));
  show(cur);
}));
document.getElementById('fxmore')?.addEventListener('click', () => { showAll = !showAll; show(cur); });
window.addEventListener('resize', () => show(cur));
show('up');
applyNext();

load('news', d => {
  const a = (d.articles || []).filter(x => x && x.title);
  if (!a.length) return;
  articles = a.sort((x,y) => String(y.date || '').localeCompare(String(x.date || '')));
  renderNews();
});
load('fixtures', d => { extras = Object.assign(extras, d || {}); show(cur); applyNext(); });
load('squad', d => { renderSquad(d.players); squad = d.players || []; matches = d.matches || 0; });
load('officials', d => {
  document.getElementById('off').innerHTML = (d.officials || []).filter(o => o && o.role).map(o => {
    const c = [o.name && esc(o.name), o.email && `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>`, o.phone && `<a href="tel:${esc(String(o.phone).replace(/[^+\d]/g,''))}">${esc(o.phone)}</a>`].filter(Boolean);
    return `<li><strong>${esc(o.role)}</strong><small>${c.length ? c.join('<br>') : '<span class="flag">Still needed</span> Name and contact to be confirmed'}</small></li>`;
  }).join('');
});
load('policies', d => {
  document.getElementById('pol').innerHTML = (d.policies || []).filter(p => p && p.title).map(p => safe(p.file)
    ? `<li><a href="${esc(safe(p.file))}" target="_blank" rel="noopener">${esc(p.title)}</a><small>PDF</small></li>`
    : `<li>${esc(p.title)}<small><span class="flag">PDF still needed</span></small></li>`).join('');
});
load('honours', d => {
  document.getElementById('hon').innerHTML = (d.honours || []).filter(x => x && x.title).map(x => {
    const years = x.yearsVerified === false || !x.years ? (x.note || 'Year to be confirmed') : x.years;
    return `<li><span class="n">${esc(x.count ?? '')}</span><span><strong>${esc(x.title)}</strong><small>${esc(years)}${x.yearsVerified === false ? ' · <span class="flag">Year to verify</span>' : ''}</small></span></li>`;
  }).join('');
});
load('sponsors', d => renderSponsors(d.sponsors));
load('partners', d => {
  const box = document.getElementById('spots');
  if (!box) return;
  box.innerHTML = (d.stories || []).filter(s => s && s.name).map(s => `<article class="card">${safe(s.logo) ? `<img src="${esc(safe(s.logo))}" alt="${esc(s.name)}" style="height:72px;object-fit:contain">` : ''}<h3>${esc(s.name)}</h3><p>${esc(s.summary || s.title || '')}</p><a class="btn g" href="/partners/${esc(s.slug || slug(s.name))}">Read the spotlight</a></article>`).join('');
});
load('photos', d => {
  const box = document.getElementById('photogrid');
  if (!box) return;
  box.innerHTML = (d.photos || []).filter(p => safe(p.image)).map(p => `<figure><img src="${esc(safe(p.image))}" alt="${esc(p.caption || 'Warrenpoint Town FC')}" loading="lazy"><figcaption>${esc(p.caption || '')}</figcaption></figure>`).join('');
});

let squad = [], matches = 0, made = null;
const pc = document.getElementById('pc');
const season = `${today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1}/${String((today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1) + 1).slice(2)}`;
document.getElementById('sq').addEventListener('click', async e => {
  const b = e.target.closest('button[data-n]');
  const p = b && squad.find(x => x.name === b.dataset.n);
  if (!p || !window.WTFC) return;
  const im = document.getElementById('pci'), s = document.getElementById('pcs'), d = document.getElementById('pcd');
  made = null; im.removeAttribute('src'); im.alt = `Player card for ${p.fullName || p.name}`;
  s.hidden = !WTFC.canShare(); s.disabled = d.disabled = true; pc.showModal();
  const bl = await WTFC.card(p, season, matches);
  if (!pc.open) return;
  made = { b: bl, n: `wtfc-${WTFC.slug(p.fullName || p.name)}.jpg`, t: `${p.fullName || p.name}, Warrenpoint Town FC #BackThePoint` };
  im.src = URL.createObjectURL(bl); s.disabled = d.disabled = false;
});
document.getElementById('pcs').addEventListener('click', () => made && WTFC.share(made.b, made.n, made.t));
document.getElementById('pcd').addEventListener('click', () => made && WTFC.save(made.b, made.n));
pc.addEventListener('click', e => { if (e.target === pc || e.target.classList.contains('x')) pc.close(); });

fetch('/api/football').then(r => r.ok ? r.json() : Promise.reject(r.status)).then(data => {
  if (!data.fixtures || !data.fixtures.length) return;
  fixtures = data.fixtures.map(x => {
    const home = x.home.id === data.team;
    const o = home ? x.away : x.home, u = home ? x.home : x.away;
    const fin = ['FT','AET','PEN'].includes(x.status);
    const gu = home ? x.gh : x.ga, go = home ? x.ga : x.gh;
    const live = ['1H','2H','HT','ET','LIVE'].includes(x.status);
    return {
      d: x.date, t: x.time, opp: o.name, ha: home ? 'H' : 'A',
      comp: leagueName(x.league), ven: x.venue || (home ? 'Milltown' : 'Away'),
      hl: 1, ul: u.logo, ol: o.logo, ko: x.time, played: fin,
      sc: fin ? `${gu}–${go} ${gu>go?'win':gu<go?'loss':'draw'}` : (x.status === 'PST' ? 'Postponed' : (live ? `Live ${gu}–${go}` : ''))
    };
  });
  fixtures.sort((a,b) => (a.d + (a.t || '')).localeCompare(b.d + (b.t || '')));
  show(cur);
  document.getElementById('fxnote').textContent = 'Fixtures, results and crests update automatically through the day. Custom titles such as the Boxing Day derby and the BOYLE Sports Championship name are kept.';
  next = fixtures.find(f => f.d && day(f.d) >= today && !f.played);
  applyNext();
  if (data.table && data.table.length) {
    document.getElementById('tblh').textContent = extras.tableName || leagueName(data.tableName) || 'League table';
    document.getElementById('tbl').innerHTML = data.table.map(r => `<tr class="${r.id===data.team?'us':''}"><td>${esc(r.rank)}</td><td><img src="${esc(r.logo)}" alt="">${esc(r.name)}</td><td>${esc(r.p)}</td><td>${esc(r.w)}</td><td>${esc(r.d)}</td><td>${esc(r.l)}</td><td>${esc(r.gd)}</td><td><strong>${esc(r.pts)}</strong></td></tr>`).join('');
    document.getElementById('tblwrap').hidden = false;
  }
}).catch(() => {});

load('news', () => {});
if (!articles.length) {
  articles = [
    { slug: 'back-the-point-for-the-boxing-day-derby', title: "Back the 'Point for the Boxing Day derby", category: 'Matchday', date: '2026-12-21', summary: 'Newry City come to Milltown on Saturday 26 December.', image: '/img/captain.jpg' }
  ];
  renderNews();
}
})();
