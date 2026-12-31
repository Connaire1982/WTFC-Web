// Shared by index.html (player cards) and play.html (Play It): draws shareable JPGs in the browser.
// Nothing here is uploaded: the picture is made on the visitor's own device.
(() => {
const NAVY = '#000D52', DEEP = '#000a3f', SKY = '#3DC2FF', GOLD = '#FFDB7D', GREEN = '#00FF87', PALE = '#DCE6F2';
const W = 1080, H = 1350, SITE = 'warrenpointtownfc.co.uk';
const HEAD = '"Bebas Neue",Impact,sans-serif', BODY = 'Figtree,system-ui,sans-serif';

const cache = {};
const img = (src, cors) => cache[src] ||= new Promise(ok => {
  const i = new Image(); if (cors) i.crossOrigin = 'anonymous';
  i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src;
});
const local = u => /^\/(?!\/)/.test(u || '') ? u : '';
const fonts = () => document.fonts ? Promise.all([document.fonts.load(`60px "Bebas Neue"`), document.fonts.load(`600 30px Figtree`), document.fonts.load(`30px "Rock Salt"`)]).catch(() => {}) : 0;

const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
const blob = c => new Promise(r => c.toBlob(r, 'image/jpeg', .92));
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function text(g, s, x, y, size, max, o = {}) {
  const f = z => `${o.weight || 400} ${z}px ${o.font || HEAD}`;
  g.font = f(size); while (max && size > 14 && g.measureText(s).width > max) g.font = f(--size);
  g.fillStyle = o.color || '#fff'; g.textAlign = o.align || 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, x, y);
  return g.measureText(s).width;
}
const surname = p => p.name.replace(/^([A-Z]) /, '$1. ');
const has = v => v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v));

// The 'Point rating, out of 100. Everything comes from match records, nothing is opinion.
//   Engine     share of the season's minutes played
//   Attack     goals per 90 minutes; Defence: clean sheets per 90 (on the pitch 60 minutes or more)
//   Discipline starts at 99 and drops for yellow and red cards
// Overall = 40% engine + 35% the stronger of attack and defence + 10% the other + 15% discipline, moved on to a 60-99 scale.
// The +4 stops one good game making a star; under 180 minutes a player shows as NEW.
function rating(p, matches) {
  if (p.noCard || ![p.minutes, matches].every(has) || !Number(matches)) return null;
  const v = k => Number(p[k]) || 0, n = v('minutes') / 90, to = x => Math.round(40 + 59 * Math.max(0, Math.min(1, x)));
  const attack = to(v('goals') / (n + 4) / .33), defence = to((v('cleanSheets') + .8) / (n + 4) / .26), engine = to((n / matches) ** .6);
  const discipline = Math.max(40, Math.round(99 - (v('yellows') + 4 * v('reds')) * 14.4 / (n + 3))), keeper = /keeper/i.test(p.position || '');
  const best = keeper ? defence : Math.max(attack, defence), other = keeper ? defence : Math.min(attack, defence);
  const overall = Math.min(99, Math.round(60 + (.4 * engine + .35 * best + .1 * other + .15 * discipline - 50) * .75));
  return { overall: v('minutes') < 180 ? null : overall, attack, defence, engine, discipline, keeper };
}
// Team score: the average of the players picked, with a set score for New players.
const teamScore = (ps, matches) => { const r = ps.map(p => p && rating(p, matches)).filter(Boolean); return r.length ? Math.round(r.reduce((a, x) => a + (x.overall || 80), 0) / r.length) : null; };
const stats = (p, r) => [['Apps', p.apps], r && r.keeper ? ['Clean sheets', p.cleanSheets] : ['Goals', p.goals], ...(r && r.overall ? [r.keeper ? null : ['Attack', r.attack, 1], ['Defence', r.defence, 1], ['Engine', r.engine, 1], ['Discipline', r.discipline, 1]] : [['Minutes', p.minutes]])].filter(s => s && has(s[1]));

async function card(p, season, matches) {
  const r = rating(p, matches);
  const [c, g] = canvas(); const [, crest, photo] = await Promise.all([fonts(), img('/logo.svg'), local(p.photo) ? img(p.photo) : null]);
  // frame
  let q = g.createLinearGradient(0, 0, W, H); q.addColorStop(0, SKY); q.addColorStop(.5, GOLD); q.addColorStop(1, GREEN);
  g.fillStyle = q; g.fillRect(0, 0, W, H);
  g.save(); rr(g, 30, 30, W - 60, H - 60, 44); g.clip(); g.fillStyle = NAVY; g.fillRect(0, 0, W, H);
  // picture panel
  g.fillStyle = PALE; g.fillRect(30, 30, W - 60, 900);
  if (photo) { g.imageSmoothingQuality = 'high'; g.drawImage(photo, 30, 84, 1020, 1020); }
  else if (crest) { g.globalAlpha = .9; g.drawImage(crest, 330, 260, 470, 470); g.globalAlpha = 1; }
  // number slab, cut on the diagonal
  g.fillStyle = NAVY; g.beginPath(); g.moveTo(30, 30); g.lineTo(290, 30); g.lineTo(200, 330); g.lineTo(30, 330); g.fill();
  g.fillStyle = SKY; g.beginPath(); g.moveTo(290, 30); g.lineTo(306, 30); g.lineTo(212, 344); g.lineTo(30, 344); g.lineTo(30, 330); g.lineTo(200, 330); g.fill();
  if (has(p.number)) text(g, String(p.number), 136, 246, 190, 150, { align: 'center' });
  if (crest) g.drawImage(crest, 862, 66, 150, 150);
  if (r) { // rating badge
    const x = 937, y = 330; g.fillStyle = NAVY; g.beginPath(); g.arc(x, y, 92, 0, 7); g.fill(); g.lineWidth = 9; g.strokeStyle = GOLD; g.stroke();
    text(g, r.overall ? String(r.overall) : 'New', x, y + 34, r.overall ? 116 : 78, 150, { align: 'center', color: GOLD }); text(g, 'Rating', x, y + 66, 24, 0, { align: 'center', font: BODY, weight: 600 });
  }
  // name plate
  g.fillStyle = NAVY; g.beginPath(); g.moveTo(30, 890); g.lineTo(W - 30, 800); g.lineTo(W - 30, H); g.lineTo(30, H); g.fill();
  g.strokeStyle = SKY; g.lineWidth = 14; g.beginPath(); g.moveTo(20, 891); g.lineTo(W - 20, 799); g.stroke();
  const full = (p.fullName || '').trim(), sp = full.indexOf(' ');
  const first = full ? full.slice(0, sp) : '', last = full ? full.slice(sp + 1) : p.name;
  if (first) text(g, first, 80, 944, 52, 500, { color: SKY });
  const lw = text(g, last, 78, 1076, 150, p.captain ? 760 : 920);
  if (p.captain) { const cx = 78 + lw + 58; g.fillStyle = GOLD; g.beginPath(); g.arc(cx, 1024, 38, 0, 7); g.fill(); text(g, 'C', cx, 1043, 54, 0, { color: NAVY, align: 'center' }); }
  text(g, [p.position, 'First team', season].filter(Boolean).join('  ·  '), 80, 1128, 32, 920, { font: BODY, weight: 600, color: GOLD });
  // stats
  const st = stats(p, r);
  if (st.length) { const gap = 16, w = (920 - gap * (st.length - 1)) / st.length;
    st.forEach(([l, v, sub], i) => { const x = 80 + i * (w + gap); g.fillStyle = '#ffffff17'; rr(g, x, 1156, w, 112, 16); g.fill();
      text(g, Number(v).toLocaleString('en-GB'), x + w / 2, 1222, 68, w - 20, { align: 'center', color: sub ? GOLD : '#fff' }); text(g, l, x + w / 2, 1254, 24, w - 12, { align: 'center', font: BODY, weight: 600, color: SKY }); });
  } else text(g, "Back the 'Point, bring the noise!", 80, 1225, 40, 900, { font: '"Rock Salt",cursive', color: GREEN });
  g.restore();
  text(g, `#BackThePoint  ·  ${SITE}`, W / 2, 1306, 26, 0, { align: 'center', font: BODY, weight: 600, color: '#cfe3f3' });
  return blob(c);
}

// Formations: rows from goalkeeper up. Every row is spread evenly across the pitch.
const FORMATIONS = { '4-4-2': [4, 4, 2], '4-3-3': [4, 3, 3], '4-2-3-1': [4, 2, 3, 1], '3-5-2': [3, 5, 2], '5-3-2': [5, 3, 2], '3-4-3': [3, 4, 3], '4-1-4-1': [4, 1, 4, 1], '4-5-1': [4, 5, 1] };
function slots(name) {
  const rows = [1, ...(FORMATIONS[name] || FORMATIONS['4-4-2'])], n = rows.length, out = [];
  const area = r => r === 0 ? 'GK' : r === 1 ? 'DEF' : r === n - 1 ? 'ATT' : 'MID';
  rows.forEach((k, r) => { for (let i = 0; i < k; i++) out.push({ pos: area(r), x: k === 1 ? .5 : k === 2 ? (i ? .68 : .32) : .1 + .8 * i / (k - 1), y: .9 - .8 * r / (n - 1) }); });
  return out;
}

// Which part of the pitch a player belongs to. No position set: any outfield place.
const area = p => { const s = p.position || ''; return /keep/i.test(s) ? 'GK' : /def|back/i.test(s) ? 'DEF' : /mid/i.test(s) ? 'MID' : /att|forw|strik|wing/i.test(s) ? 'ATT' : null; };
const fits = (p, pos) => area(p) ? area(p) === pos : pos !== 'GK';
// Fits the picked players into a formation, keeping their places where possible. Returns the new list and anyone left out.
function arrange(ps, formation) {
  const sl = slots(formation), out = Array(11).fill(null), left = [];
  for (const free of [false, true]) {
    const wait = [];
    ps.forEach((p, i) => { if (!p || !area(p) !== free) return; if (!out[i] && fits(p, sl[i].pos)) out[i] = p; else wait.push(p); });
    wait.forEach(p => { const i = sl.findIndex((s, k) => !out[k] && fits(p, s.pos)); if (i < 0) left.push(p); else out[i] = p; });
  }
  return { picks: out, left };
}

async function team({ formation, picks, captain, manager, teamName, fixture, matches, sponsor, gaffer }) {
  const score = teamScore(picks, matches);
  const [c, g] = canvas();
  const ps = picks.map(p => p && local(p.photo) ? img(p.photo) : null);
  const gafferSrc = gaffer && local(gaffer.photo) ? gaffer.photo : '/img/play/gary-boyle-720.webp';
  const [, crest, opp, gafferPic, ...ph] = await Promise.all([fonts(), img('/logo.svg'), fixture && fixture.logo ? img(fixture.logo, true) : null, img(gafferSrc), ...ps]);
  const grad = g.createLinearGradient(0, H, W, 0);
  grad.addColorStop(0, NAVY); grad.addColorStop(.55, SKY); grad.addColorStop(1, GREEN);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  g.fillStyle = '#000D52cc'; g.fillRect(0, 0, W, H);
  if (gafferPic) g.drawImage(gafferPic, W - 280, 8, 250, 232);
  if (crest) g.drawImage(crest, 40, 34, 150, 150);
  const wide = 820 - (opp ? 160 : 0) - (score ? 160 : 0);
  text(g, teamName ? teamName : manager ? `${manager}'s starting XI` : 'My starting XI', 214, 104, 78, Math.min(wide, 560));
  if (gaffer && gaffer.credit) text(g, gaffer.credit, 40, 1336, 18, 500, { font: BODY, weight: 600, color: '#cfe3f3' });
  text(g, fixture ? `${fixture.home ? 'v' : 'away to'} ${fixture.opp}  ·  ${fixture.when}` : 'Warrenpoint Town', 216, 146, 30, wide, { font: BODY, weight: 600, color: SKY });
  text(g, `Formation ${formation}${teamName && manager ? `  ·  Picked by ${manager}` : ''}`, 216, 182, 26, wide, { font: BODY, weight: 600, color: GOLD });
  if (opp) { g.fillStyle = '#fff'; g.beginPath(); g.arc(964, 109, 70, 0, 7); g.fill(); const k = 96 / Math.max(opp.width, opp.height); g.drawImage(opp, 964 - opp.width * k / 2, 109 - opp.height * k / 2, opp.width * k, opp.height * k); }
  if (score) { const x = opp ? 812 : 964; g.fillStyle = NAVY; g.beginPath(); g.arc(x, 109, 70, 0, 7); g.fill(); g.lineWidth = 7; g.strokeStyle = GOLD; g.stroke();
    text(g, String(score), x, 130, 86, 120, { align: 'center', color: GOLD }); text(g, 'Team score', x, 152, 15, 0, { align: 'center', font: BODY, weight: 600 }); }
  // pitch
  const X = 40, Y = 214, PW = W - 80, PH = 1050;
  g.save(); rr(g, X, Y, PW, PH, 26); g.clip();
  for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? '#0c7a45' : '#0a6d3d'; g.fillRect(X, Y + i * PH / 10, PW, PH / 10 + 1); }
  g.strokeStyle = '#ffffff80'; g.lineWidth = 4; g.strokeRect(X + 20, Y + 20, PW - 40, PH - 40);
  g.beginPath(); g.moveTo(X + 20, Y + PH / 2); g.lineTo(X + PW - 20, Y + PH / 2); g.stroke(); g.beginPath(); g.arc(W / 2, Y + PH / 2, 110, 0, 7); g.stroke();
  g.strokeRect(W / 2 - 240, Y + 20, 480, 150); g.strokeRect(W / 2 - 240, Y + PH - 170, 480, 150); g.strokeRect(W / 2 - 110, Y + 20, 220, 60); g.strokeRect(W / 2 - 110, Y + PH - 80, 220, 60);
  g.restore();
  const R = 66;
  slots(formation).forEach((s, i) => { const p = picks[i]; if (!p) return; const x = X + s.x * PW, y = Y + 14 + s.y * (PH - 60);
    g.save(); g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = PALE; g.fill(); g.clip();
    if (ph[i]) g.drawImage(ph[i], x - R, y - R + 2, R * 2, R * 2); else if (crest) g.drawImage(crest, x - 44, y - 44, 88, 88);
    g.restore(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke();
    const label = `${has(p.number) ? p.number + '  ' : ''}${surname(p)}`; g.font = `400 36px ${HEAD}`; const max = 178, w = Math.min(max, g.measureText(label).width + 28);
    g.fillStyle = NAVY; rr(g, x - w / 2, y + R - 10, w, 46, 10); g.fill(); text(g, label, x, y + R + 26, 36, w - 16, { align: 'center' });
    const r = rating(p, matches);
    if (r) { g.fillStyle = NAVY; g.beginPath(); g.arc(x - 54, y - 44, 29, 0, 7); g.fill(); g.lineWidth = 3; g.strokeStyle = GOLD; g.stroke(); text(g, r.overall ? String(r.overall) : 'New', x - 54, y - 31, r.overall ? 38 : 27, 50, { align: 'center', color: GOLD }); }
    if (captain === p.name) { g.fillStyle = GOLD; g.beginPath(); g.arc(x + 52, y - 46, 23, 0, 7); g.fill(); text(g, 'C', x + 52, y - 34, 34, 0, { align: 'center', color: NAVY }); }
  });
  text(g, `#BackThePoint  ·  Pick yours at ${SITE}/play`, 40, 1314, 27, 650, { font: BODY, weight: 600, color: '#fff' });
  text(g, "Fan's pick, not the official team", W - 40, 1314, 22, 330, { align: 'right', font: BODY, weight: 600, color: '#9fb0dc' });
  if (sponsor && local(sponsor.logo)) {
    const logo = await img(sponsor.logo);
    if (logo) {
      const h = 54, w = Math.min(180, logo.width * h / logo.height);
      g.fillStyle = '#ffffff'; rr(g, W - 40 - w, 1244, w, h, 10); g.fill();
      g.drawImage(logo, W - 40 - w + 8, 1250, w - 16, h - 12);
    }
  }
  return blob(c);
}

async function puzzleCard({ title, result, streak, dateLabel, sponsor }) {
  const [c, g] = canvas();
  const [, crest, logo] = await Promise.all([fonts(), img('/logo.svg'), sponsor && local(sponsor.logo) ? img(sponsor.logo) : null]);
  g.fillStyle = DEEP; g.fillRect(0, 0, W, H);
  g.fillStyle = NAVY; rr(g, 40, 40, W - 80, H - 80, 36); g.fill();
  if (crest) g.drawImage(crest, 80, 80, 140, 140);
  text(g, 'Daily Point puzzle', 250, 140, 64, 720);
  text(g, dateLabel || '', 252, 186, 30, 700, { font: BODY, weight: 600, color: SKY });
  text(g, title || 'Warrenpoint Town', 80, 340, 48, 920, { color: GOLD });
  text(g, result || '', 80, 460, 72, 920);
  text(g, `Streak ${streak || 0} day${Number(streak) === 1 ? '' : 's'}`, 80, 560, 56, 920, { color: SKY });
  text(g, 'Free to play. Come back tomorrow for a new puzzle.', 80, 680, 32, 920, { font: BODY, weight: 600, color: '#cfe3f3' });
  if (logo) {
    const h = 90, w = Math.min(280, logo.width * h / logo.height);
    g.fillStyle = '#fff'; rr(g, 80, 760, w + 24, h + 24, 16); g.fill();
    g.drawImage(logo, 92, 772, w, h);
    if (sponsor.name) text(g, sponsor.name, 80, 900, 28, 900, { font: BODY, weight: 600, color: GOLD });
  }
  text(g, `#BackThePoint  ·  ${SITE}/play`, W / 2, 1240, 28, 0, { align: 'center', font: BODY, weight: 600, color: '#cfe3f3' });
  return blob(c);
}

async function shieldCard({ nickname, rank, points, played, puzzle, predictor, manager, scopeLabel, dateLabel, sponsor }) {
  const [c, g] = canvas();
  const [, crest, logo] = await Promise.all([fonts(), img('/logo.svg'), sponsor && local(sponsor.logo) ? img(sponsor.logo) : null]);
  g.fillStyle = DEEP; g.fillRect(0, 0, W, H);
  g.fillStyle = NAVY; rr(g, 40, 40, W - 80, H - 80, 36); g.fill();
  if (crest) g.drawImage(crest, 80, 80, 140, 140);
  text(g, "Supporters' Shield", 250, 140, 58, 740);
  text(g, scopeLabel || '', 252, 186, 30, 700, { font: BODY, weight: 600, color: SKY });
  text(g, nickname || 'Warrenpoint Town fan', 80, 340, 56, 920, { color: GOLD });
  text(g, rank ? `Rank ${rank}` : 'Unranked', 80, 430, 72, 920);
  text(g, `${points || 0} points`, 80, 520, 56, 920, { color: SKY });
  text(g, `Played ${played || 0}`, 80, 590, 36, 920, { font: BODY, weight: 600, color: '#cfe3f3' });
  text(g, `Puzzle ${puzzle || 0}   Predictor ${predictor || 0}   Manager ${manager || 0}`, 80, 660, 32, 920, { font: BODY, weight: 600, color: '#cfe3f3' });
  text(g, 'Free to play. Tables show nicknames only.', 80, 740, 30, 920, { font: BODY, weight: 600, color: '#cfe3f3' });
  if (dateLabel) text(g, dateLabel, 80, 790, 28, 920, { font: BODY, weight: 600, color: SKY });
  if (logo) {
    const h = 90, w = Math.min(280, logo.width * h / logo.height);
    g.fillStyle = '#fff'; rr(g, 80, 840, w + 24, h + 24, 16); g.fill();
    g.drawImage(logo, 92, 852, w, h);
    if (sponsor.name) text(g, sponsor.name, 80, 980, 28, 900, { font: BODY, weight: 600, color: GOLD });
  } else if (sponsor && sponsor.name) {
    text(g, sponsor.name, 80, 880, 28, 900, { font: BODY, weight: 600, color: GOLD });
  }
  text(g, `#BackThePoint  ·  ${SITE}/play/tables`, W / 2, 1240, 28, 0, { align: 'center', font: BODY, weight: 600, color: '#cfe3f3' });
  return blob(c);
}

// Phones get the share sheet; browsers without it download the JPG.
const canShare = () => { try { return !!navigator.canShare && navigator.canShare({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }); } catch (e) { return false; } };
const save = (b, name) => { const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); };
const share = async (b, name, words) => { try { await navigator.share({ files: [new File([b], name, { type: 'image/jpeg' })], text: words }); } catch (e) { if (e.name !== 'AbortError') save(b, name); } };
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function posterCard(o = {}) {
  await fonts();
  const story = !!o.story;
  const c = document.createElement('canvas');
  c.width = 1080; c.height = story ? 1920 : 1350;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, c.height, c.width, 0);
  grad.addColorStop(0, NAVY); grad.addColorStop(.5, SKY); grad.addColorStop(1, GREEN);
  g.fillStyle = grad; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000D52cc'; g.fillRect(0, 0, c.width, c.height);
  const crest = await img('/img/play/crest-240.webp');
  if (crest) g.drawImage(crest, 64, 48, 120, 120);
  text(g, o.title || 'PLAY IT', 210, 130, 64, 800);
  g.font = '36px "Rock Salt", cursive'; g.fillStyle = GOLD; g.fillText('Play every day, Milltown!', 64, story ? 280 : 230);
  text(g, o.line || '', 64, story ? 420 : 360, 52, 940, { color: GOLD });
  text(g, o.sub || '', 64, story ? 500 : 440, 32, 940, { font: BODY, weight: 600, color: '#e7f6ff' });
  if (o.badges && o.badges.length) text(g, o.badges.join(' · '), 64, story ? 580 : 520, 30, 940, { font: BODY, weight: 600, color: GREEN });
  const sponsor = o.sponsor || {};
  const logo = sponsor.logo ? await img(local(sponsor.logo)) : null;
  const y = story ? 1680 : 1120;
  if (logo) {
    const h = 80, w = Math.min(260, logo.width * h / logo.height);
    g.fillStyle = '#fff'; rr(g, 64, y, w + 20, h + 20, 14); g.fill();
    g.drawImage(logo, 74, y + 10, w, h);
  } else if (sponsor.name) text(g, sponsor.name, 64, y + 40, 28, 900, { font: BODY, weight: 600, color: GOLD });
  text(g, `#BackThePoint  ·  ${SITE}/play`, 540, c.height - 48, 28, 0, { align: 'center', font: BODY, weight: 600, color: '#e7f6ff' });
  return blob(c);
}

window.WTFC = { rating, teamScore, card, team, puzzleCard, shieldCard, posterCard, slots, area, fits, arrange, FORMATIONS, canShare, save, share, slug, surname, local, has };
})();
