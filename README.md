# Warrenpoint Town FC website

Source for warrenpointtownfc.co.uk, hosted free on Cloudflare Pages (project `warrenpointtownfc`, https://warrenpointtownfc.pages.dev).

- `index.html` – the whole site (styles and script inline). Layout and wording of the fixed sections.
- `club-login.html` – the Club login page (`/club-login`), linked from the footer. Its button opens the club's SharePoint folder, where Microsoft handles sign-in. Use the plain folder address, never a sharing link, because this repo and site are public.
- `play.html` – Play It (`/play`): pick a formation and team for the next fixture and share it as a JPG. No accounts. The optional email sign-up goes to `/api/signup` and is stored in the Cloudflare D1 database `wtfc-fans` (`FANS` binding, table `signups`); teams and pictures stay on the visitor's device. Never put sign-ups in this public repo.
- `words.js` – language filter for the name and team name in Play It.
- `ratings.html` – public explanation of the player ratings (`/ratings`). If `rating()` in `cards.js` changes, change this page too.
- `privacy.html` – privacy notice for that sign-up (`/privacy`). If the consent wording changes, change it in `play.html` and `_worker.js` together.
- `cards.js` – draws the player cards and team pictures in the visitor's browser. Also works out the player ratings (see `rating()` for the formula) and the team score (`teamScore()`), and puts #BackThePoint on every picture. Player stats come from the squad list; blank stats are hidden.
- `stats/lineups-2026-27.txt` – every competitive first-team line-up, copied from COMET. Add a line per match and run `python3 scripts/player_stats.py` to refresh the figures in `content/squad.json`.
- `content/` – everything the club edits in Pages CMS (https://app.pagescms.org): news, squad, sponsors, officials, policies, honours, and the banner and matchday notes. `.pages.yml` defines the forms. Saved changes show on the site within about 5 minutes, with no redeploy.
- `docs/` – policy PDFs uploaded through Pages CMS.
- `data/football.json` – fixtures, results and table, refreshed automatically. Don't edit by hand.
- `_worker.js` – serves `content/`, `img/`, `docs/` and the football data live from this repo. Changes to this file, `index.html`, `play.html`, `cards.js`, `words.js`, `ratings.html`, `privacy.html` or `club-login.html` need a redeploy (run `python3 scripts/stamp.py` first, or returning visitors get an old `cards.js`).
- `mailer/worker.js` – separate Cloudflare Worker (`wtfc-mailer`) that emails the contact form to football@warrenpointtownfc.co.uk. The Pages project calls it through the `MAILER` service binding. It is deployed on its own, not with the site.
- `logo.svg` – master digital crest (do not recolour, squash or rotate).
- `img/` – photos. Adults only; no identifiable children. No CTS branding anywhere on the site.

Brand: navy #000D52, sky #3DC2FF, gold #FFDB7D, green #00FF87, grey #C4C4C4; Bebas Neue headlines, Proxima Nova body (Figtree as free stand-in), Rock Salt accent.
