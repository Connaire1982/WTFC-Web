// Cloudflare Pages advanced-mode worker.
// Serves the static site, plus files that change without a redeploy, read live from the
// GitHub repo (cached for 5 minutes) with the deployed copy as a fallback:
//   /api/football -> data/football.json  (refreshed every 30 min by .github/workflows/football.yml,
//                    because API-Football blocks Cloudflare's shared outbound IPs)
//   /content/*    -> content/*           (edited by the club in Pages CMS, see .pages.yml)
//   /img/*        -> img/*               (photos uploaded through Pages CMS)
//   /docs/*       -> docs/*              (policy PDFs uploaded through Pages CMS)

const REPO = 'https://raw.githubusercontent.com/Connaire1982/WTFC-Web/main';
const CACHE_SECONDS = 300;
const TYPES = { json: 'application/json', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', pdf: 'application/pdf' };

function repoPath(pathname) {
  if (pathname === '/api/football') return '/data/football.json';
  if (pathname.startsWith('/content/') || pathname.startsWith('/img/') || pathname.startsWith('/docs/')) return pathname;
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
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
