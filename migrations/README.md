# Play It D1 migrations

These files add tables only. They do not change or delete the existing `signups` table.

## Binding

- Binding name: `FANS`
- Current production database: `wtfc-fans`
- Apply first to a **separate development** D1 database, then bind that database to the Pages preview.

## Tables created

- `play_players` – anonymous player id and nickname
- `play_rate` – hashed IP rate-limit buckets (no raw IP addresses)
- `puzzle_results` – daily puzzle results and streaks
- `predictions` – score predictions
- `motm_votes` – Man of the Match votes
- `manager_picks` – weekly manager challenge XIs

`0002_play_tables.sql` adds only:

- `play_table_cache` – short-lived Supporters' Shield and game-table summaries
- extra indexes on the existing Play It result tables

If `0002` is not applied yet, `/play/tables` still calculates from the `0001` tables.

`0003_play_stats.sql` adds only:

- `play_page_views` – daily `/play` page-view totals, with no IP address, cookie or player id
- `play_share_events` – daily share-card and share-click totals

If `0003` is not applied yet, games and tables keep working. `/play/stats` shows a friendly message.

`0004_play_match_games.sql` adds only:

- `play_match_facts` – stored match events used to score the extra games
- `scorer_picks`, `fantasy_squads`, `fantasy_locks`, `fantasy_transfers`, `bingo_picks`

If `0004` is not applied yet, the original games and tables keep working. Pick the scorer, Fantasy Point and Matchday bingo show a storage message.

`0005_play_api_budget.sql` adds only:

- `play_api_budget` – daily Play It API-Football request count and backoff
- `play_api_cache` – short cache for fixture lookups, including empty responses
- `play_api_lock` – one refresh at a time

If `0005` is not applied yet, scoring still uses CMS records and does not call API-Football from page loads.

`0006_loyalty.sql` adds the loyalty wallet, ledger and badges.

`0007_signup_mail.sql` adds double opt-in, suppression, the dev email outbox and a held CRM table. It creates `signups` only if that table is missing.

`0008_checkin.sql` adds matchday QR codes and stamps.

`0009_rewards_sponsors_history.sql` adds streak rewards, sponsor challenge totals and History quiz results.

`0010_prizes.sql` adds prize-entry rows. Public prize pages stay off unless `PRIZES_ENABLED` is set.

`0011_checkin_perf.sql` adds short-lived check-in token expiry, an unsubscribe-mail flag, and indexes for hub and table queries.

`0012_table_snapshots.sql` adds precomputed monthly and season table snapshots, per-player game points, and a score-run log. Hub and tables read these rows instead of scoring on every request.

`0013_wallet_backfill.sql` creates wallet rows for existing players from the ledger or earlier game results, and awards the default badges that past play already qualifies for. It is safe to run more than once.

`0014_badge_backfill.sql` awards those same badges for databases that already applied `0013` before badge backfill was added. It is safe to run more than once.

If these files are not applied yet, the existing Play It games keep working.

## Apply locally

```
npx wrangler d1 execute wtfc-fans-dev --local --file=migrations/0001_play_games.sql
npx wrangler d1 execute wtfc-fans-dev --local --file=migrations/0002_play_tables.sql
npx wrangler d1 execute wtfc-fans-dev --local --file=migrations/0003_play_stats.sql
npx wrangler d1 execute wtfc-fans-dev --local --file=migrations/0004_play_match_games.sql
npx wrangler d1 execute wtfc-fans-dev --local --file=migrations/0005_play_api_budget.sql
```

## Apply to a remote development database

```
npx wrangler d1 execute wtfc-fans-dev --remote --file=migrations/0001_play_games.sql
npx wrangler d1 execute wtfc-fans-dev --remote --file=migrations/0002_play_tables.sql
npx wrangler d1 execute wtfc-fans-dev --remote --file=migrations/0003_play_stats.sql
npx wrangler d1 execute wtfc-fans-dev --remote --file=migrations/0004_play_match_games.sql
npx wrangler d1 execute wtfc-fans-dev --remote --file=migrations/0005_play_api_budget.sql
```

Do not run these against production until Connaire has reviewed the preview.
