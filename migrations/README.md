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
