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

## Apply locally

```
npx wrangler d1 execute wtfc-fans-dev --local --file=migrations/0001_play_games.sql
```

## Apply to a remote development database

```
npx wrangler d1 execute wtfc-fans-dev --remote --file=migrations/0001_play_games.sql
```

Do not run these against production until Connaire has reviewed the preview.
