# Warrenpoint Town FC website

Source for warrenpointtownfc.co.uk, hosted free on Cloudflare Pages (project `warrenpointtownfc`, https://warrenpointtownfc.pages.dev).

- `index.html` – the homepage. Shared styles live in `site.css`; shared behaviour in `site.js` and `home.js`.
- Inner pages: `/sponsorship`, `/shop`, `/youth`, `/ladies`, `/milltown`, `/clubhouse`, `/membership`, `/news/<slug>`, `/match/<id>`, `/partners/<slug>`, plus a branded `404.html`.
- `club-login.html` – the Club login page (`/club-login`), linked from the footer. Its button opens the club's SharePoint folder, where Microsoft handles sign-in. Use the plain folder address, never a sharing link, because this repo and site are public.
- `play.html` / `play.js` – Play It (`/play`): a free games hub with the daily Point puzzle, predictor league, weekly manager challenge, and the original team picker at `/play/xi`. No accounts. A random player id stays on the device; leaderboards use nicknames. Optional email sign-up still goes to `/api/signup` and is stored in the Cloudflare D1 database `wtfc-fans` (`FANS` binding, table `signups`). Game tables are added by `migrations/0001_play_games.sql` on the same `FANS` binding. Apply that file to a separate development database first. If the new tables are missing, `/play` and match pages keep working and show a friendly message. Never put sign-ups in this public repo. The same sign-up is offered on the homepage.
- `content/play.json` – Play It sponsor slots, Man of the Match window, and club-history puzzle questions. Unverified history stays out of the live rotation.
- Local Play It check: create a local Wrangler D1 binding named `FANS`, apply `migrations/0001_play_games.sql` to that local database, then run `npx wrangler pages dev .`. Keep preview on a separate development D1 database. Do not apply the migration to production until the preview has been reviewed.
- `words.js` – language filter for the name and team name in Play It.
- `ratings.html` – public explanation of the player ratings (`/ratings`). If `rating()` in `cards.js` changes, change this page too.
- `privacy.html` – privacy notice for that sign-up (`/privacy`). If the consent wording changes, change it in `play.html`, the homepage newsletter and `_worker.js` together.
- `cards.js` – draws the player cards and team pictures in the visitor's browser. Also works out the player ratings (see `rating()` for the formula) and the team score (`teamScore()`), and puts #BackThePoint on every picture. Player stats come from the squad list; blank stats are hidden.
- `stats/lineups-2026-27.txt` – every competitive first-team line-up, copied from COMET. Add a line per match and run `python3 scripts/player_stats.py` to refresh the figures in `content/squad.json`.
- `content/` – everything the club edits in Pages CMS (https://app.pagescms.org). `.pages.yml` defines the forms. Saved changes show on the site within about 5 minutes, with no redeploy.
- `docs/` – policy PDFs uploaded through Pages CMS.
- `data/football.json` – saved copy of the fixtures, results and table, refreshed by a GitHub job twice a day (GitHub can start it hours late). Don't edit by hand. On production, from 1 hour 45 minutes after kick-off, `_worker.js` asks API-Football itself with the Pages secret `API_FOOTBALL_KEY`, at most every 15 minutes, until it has the result and the new table. The answer is kept in the `SCORES` KV namespace (`wtfc-scores`) so every Cloudflare location shows the same scores, because API-Football refuses some of them. The site shows whichever is newer, that answer or this file.
- Top banner – with `banner` blank in `content/site.json`, `site.js` shows the next match, and moves on when that match has a result or two hours after kick-off. The club's own message replaces it until its last day (`bannerUntil`). With no last day, a message linking to a match comes down when that match is over. Titles such as "Boxing Day derby" come from `content/fixtures.json`.
- `_worker.js` – Cloudflare Pages advanced-mode worker. Serves `content/`, `img/` and `docs/` live from this repo on production. Preview and local hosts read the deployed copy so a dev branch can be checked before merge. Also serves `/api/calendar.ics`, `/calendar/season.ics`, `/api/play/*`, `/sitemap.xml`, `/robots.txt`, news and match routes, and a real 404. Match-page predictions and Man of the Match votes now use D1 (`FANS`) with a kick-off lock. The old `/api/polls` route remains for compatibility.
- `mailer/worker.js` – separate Cloudflare Worker (`wtfc-mailer`) that emails the contact form to football@warrenpointtownfc.co.uk. The Pages project calls it through the `MAILER` service binding. It is deployed on its own, not with the site.
- `logo.svg` – master digital crest (do not recolour, squash or rotate).
- `img/` – photos. Adults only; no identifiable children. Guiding Light Holdings is the main club sponsor.

Youth safeguarding: match scores are shown only for under-15 teams and older. Under-14 and younger fixtures are listed as played, with no score.

Brand: navy #000D52, sky #3DC2FF, gold #FFDB7D, green #00FF87, grey #C4C4C4; Bebas Neue headlines, Proxima Nova body (Figtree as free stand-in), Rock Salt accent.
