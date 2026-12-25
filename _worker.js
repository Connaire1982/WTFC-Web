// Cloudflare Pages advanced-mode worker.
// Serves the static site, plus files that change without a redeploy, read live from the
// GitHub repo (cached for 5 minutes) with the deployed copy as a fallback:
//   /api/football -> data/football.json  (refreshed every 30 min by .github/workflows/football.yml,
//                    because API-Football blocks Cloudflare's shared outbound IPs)
//   /content/*    -> content/*           (edited by the club in Pages CMS, see .pages.yml)
//   /img/*        -> img/*               (photos uploaded through Pages CMS)
//   /docs/*       -> docs/*              (policy PDFs uploaded through Pages CMS)
//
// POST /api/contact checks the contact form and hands it to the wtfc-mailer Worker (mailer/worker.js)
// through the MAILER service binding. Without that binding it answers 503 and the page points
// people to social media.

const TOPICS = ['Tickets and matchdays', 'Playing for the club', 'Volunteering', 'Sponsorship', 'Clubhouse hire', 'Something else'];

const REPO = 'https://raw.githubusercontent.com/Connaire1982/WTFC-Web/main';
const CACHE_SECONDS = 300;
const TYPES = { json: 'application/json', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', pdf: 'application/pdf' };

function repoPath(pathname) {
  if (pathname === '/api/football') return '/data/football.json';
  if (pathname.startsWith('/content/') || pathname.startsWith('/img/') || pathname.startsWith('/docs/')) return pathname;
  return null;
}

const reply = (status, ok) => new Response(JSON.stringify({ ok }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

async function contact(request, env, url) {
  if (request.method !== 'POST') return reply(405, false);
  if (request.headers.get('Origin') !== url.origin) return reply(403, false);
  if (!env.MAILER) return reply(503, false);
  let d;
  try {
    const raw = await request.text();
    if (raw.length > 20000) return reply(413, false);
    d = JSON.parse(raw);
  } catch (e) { return reply(400, false); }
  if (!d || typeof d !== 'object') return reply(400, false);
  if (d.website) return reply(200, true); // hidden field only bots fill in
  const name = line(d.name, 100), email = line(d.email, 200);
  const topic = TOPICS.includes(d.topic) ? d.topic : 'Something else';
  const message = String(d.message ?? '').trim().slice(0, 5000);
  if (!name || !message || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)) return reply(400, false);
  try {
    const r = await env.MAILER.fetch('https://mailer/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        replyTo: email,
        subject: `Website: ${topic} - ${name}`,
        text: `Name: ${name}\nEmail: ${email}\nAbout: ${topic}\n\n${message}\n\n--\nSent from the contact form on ${url.hostname}. Reply to this email to answer ${name}.`,
      }),
    });
    return reply(r.ok ? 200 : 502, r.ok);
  } catch (e) {
    console.error('contact email failed', String(e));
    return reply(502, false);
  }
}

// POST /api/signup stores a Play It email sign-up in the wtfc-fans D1 database (FANS binding).
// The consent wording is recorded with each sign-up, so keep it identical to the tick box in play.html.
const CONSENT = "Yes, Warrenpoint Town FC can email me club news, tickets and offers. I'm 13 or over.";
async function signup(request, env, url) {
  if (request.method !== 'POST') return reply(405, false);
  if (request.headers.get('Origin') !== url.origin) return reply(403, false);
  if (!env.FANS) return reply(503, false);
  let d;
  try {
    const raw = await request.text();
    if (raw.length > 2000) return reply(413, false);
    d = JSON.parse(raw);
  } catch (e) { return reply(400, false); }
  if (!d || typeof d !== 'object') return reply(400, false);
  if (d.website) return reply(200, true); // hidden field only bots fill in
  const email = line(d.email, 200).toLowerCase(), name = line(d.name, 24);
  if (d.consent !== true || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)) return reply(400, false);
  const now = new Date(), old = new Date(now); old.setFullYear(old.getFullYear() - 2);
  try {
    await env.FANS.batch([
      env.FANS.prepare('INSERT INTO signups (email, name, consent_text, source, consented_at, last_seen_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5) ON CONFLICT(email) DO UPDATE SET last_seen_at = ?5').bind(email, name, CONSENT, 'play-it', now.toISOString()),
      env.FANS.prepare('DELETE FROM signups WHERE last_seen_at < ?1').bind(old.toISOString()), // two-year limit promised in privacy.html
    ]);
    return reply(200, true);
  } catch (e) {
    console.error('signup failed', String(e));
    return reply(502, false);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/contact') return contact(request, env, url);
    if (url.pathname === '/api/signup') return signup(request, env, url);
    const path = repoPath(url.pathname);
    if (!path || path.includes('..')) return env.ASSETS.fetch(request);
    const ext = path.split('.').pop().toLowerCase();
    if (!TYPES[ext]) return new Response('Not found', { status: 404 });
    const headers = { 'Content-Type': TYPES[ext], 'Cache-Control': `public, max-age=${CACHE_SECONDS}`, 'X-Content-Type-Options': 'nosniff' };
    try {
      const r = await fetch(REPO + path, { cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true } });
      if (!r.ok) throw new Error('GitHub ' + r.status);
      return new Response(r.body, { headers });
    } catch (e) {
      const r = await env.ASSETS.fetch(new Request(url.origin + path));
      return new Response(r.body, { status: r.status, headers });
    }
  },
};
