// Cloudflare Pages advanced-mode worker.
// Serves the static site, plus /api/football: Warrenpoint Town fixtures, results,
// crests and league table. API-Football blocks Cloudflare's shared outbound IPs, so a
// GitHub Action (.github/workflows/football.yml) refreshes data/football.json in the
// repo every 30 minutes and this worker serves that file, cached for 5 minutes.
// If GitHub can't be reached it falls back to the copy deployed with the site.

const SOURCE = 'https://raw.githubusercontent.com/Connaire1982/WTFC-Web/main/data/football.json';
const CACHE_SECONDS = 300;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/football') return env.ASSETS.fetch(request);
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` };
    try {
      const r = await fetch(SOURCE, { cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true } });
      if (!r.ok) throw new Error('GitHub ' + r.status);
      return new Response(await r.text(), { headers });
    } catch (e) {
      const r = await env.ASSETS.fetch(new Request(url.origin + '/data/football.json'));
      return new Response(r.body, { status: r.status, headers });
    }
  },
};
