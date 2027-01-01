# Play It loyalty, check-in and rewards

This note covers the data model, the held interfaces, and the go-live checklist. Nothing here is applied to production by this change.

## Data model

All tables live on the existing `FANS` D1 binding.

| Table | Purpose |
| --- | --- |
| `play_wallet` | One loyalty points total per anonymous player id |
| `play_ledger` | Points rows with a unique `idempotency_key`, so a recalculation updates the same row instead of awarding twice |
| `play_player_badges` | Badges earned by a player |
| `play_player_shares` | First share-card use, for the share badge |
| `signup_pending` | Double opt-in requests and expiring confirmation tokens |
| `signup_meta` | Confirmed or unsubscribed status, optional player-id link, unsubscribe token hash |
| `signup_suppression` | Addresses that must not be re-added without a new confirmed opt-in |
| `email_outbox` | Dev/preview transactional emails |
| `crm_sync_hold` | Held CRM payloads. No CRM API is called |
| `checkin_codes` | Current QR token for each home fixture |
| `checkin_stamps` | One stamp per player per match |
| `shop_discount_pool` | CMS-managed discount codes |
| `streak_rewards` | One issued code per player per streak milestone |
| `sponsor_challenge_plays` | Per-player challenge rows used only to build totals |
| `history_quiz_results` | History quiz scores |
| `prize_entries` | Skill-game prize entries, unused while `PRIZES_ENABLED` is off |

The Supporters' Shield still uses the existing six-game rules. Loyalty points reuse those scores and also count History quiz and check-in points. Predictor points can appear in the wallet as game points. They never unlock a discount or a prize.

Existing `signups` rows stay confirmed. With `EMAIL_SENDING_ENABLED` set, new sign-ups stay in `signup_pending` until the confirmation link is used. Without it there is no email to confirm, so a ticked consent box goes straight into `signups`. Before switching it on, put the confirmation and unsubscribe wording back in `privacy.html`.

## Interfaces

- `EmailSender`: `OutboxEmailSender` on preview, local and any host that is not the live club domain. `CloudflareEmailSender` runs only when `EMAIL_SENDING_ENABLED` is set, the `EMAIL` binding exists, and the host is `warrenpointtownfc.co.uk` or `www.warrenpointtownfc.co.uk`. Each message has one recipient.
- `CrmSync`: default `HeldCrmSync`. `BrevoCrmSync` and `HubSpotCrmSync` are stubs. Set `CRM_PROVIDER` later. Do not call a CRM API from this build.
- `ShopDiscountProvider`: `HeldShopDiscountProvider` issues unused codes from `shopDiscountPool` in the CMS.

## Rules that stay in force

- Games stay free. No prize draws, jackpots, cash or cash equivalents.
- Predictor forecasts never earn a discount or a prize.
- Streak discounts are for puzzle or History quiz streaks only.
- Prize eligibility is an allow-list in code: `puzzle` and `history` only. `PRIZES_ENABLED` defaults off, and `/play/prizes` returns 404 while it is off.
- Leaderboards show nicknames only.
- Check-in asks for a 13+ confirmation and stores nothing for anyone under 13.
- Marketing consent is optional and separate. Linking an email to a player id needs its own unticked box.

## Migrations

Apply to a separate development D1 first, after `0001` to `0005`:

1. `migrations/0006_loyalty.sql`
2. `migrations/0007_signup_mail.sql`
3. `migrations/0008_checkin.sql`
4. `migrations/0009_rewards_sponsors_history.sql`
5. `migrations/0010_prizes.sql`
6. `migrations/0011_checkin_perf.sql`
7. `migrations/0012_table_snapshots.sql`
8. `migrations/0013_wallet_backfill.sql`
9. `migrations/0014_badge_backfill.sql`

## Go-live checklist

1. Review the preview. Do not apply these migrations to production `wtfc-fans` until Connaire has reviewed.
2. Keep `PRIZES_ENABLED` unset until a solicitor has reviewed `docs/prize-terms-draft.md`.
3. The History quiz stays hidden until the CMS has at least one question marked verified and not a placeholder. Do not invent club facts.
4. Streak rewards stay hidden until the CMS pool has codes the shop accepts. This repo is public, so anyone can read codes stored in `content/play.json`.
5. Leave Cloudflare Email Sending off on preview. On production, set `EMAIL_SENDING_ENABLED`, `EMAIL_FROM` and the `EMAIL` binding only after the domain is onboarded.
6. Leave `CRM_PROVIDER` as `held` until Brevo or HubSpot is chosen.
7. Open `/play/poster?match=<id>` with `STATS_KEY`. Refresh the short-lived code on matchday. The QR token does not work outside the kick-off window.
8. Confirm `/play/stats` still needs `STATS_KEY`, and that sponsor CSV totals contain no personal data.
9. Update the privacy notice date if the wording changes again.
10. After a development deploy, run `POST /api/play/refresh` with `STATS_KEY`. The response includes `snapshotsRebuilt`. A failed rebuild returns HTTP 503. `Retry-After` is the later of `backoffUntil` and each fixture `retryAfter`. `backoffUntil` is the API-Football pause. A fixture `retryAfter` can be later when that fixture is still inside its own pause.
11. `/api/play/hub` reads the stored monthly snapshot, one week-count query, one player-state query and one wallet query. It does not award badges or rebuild tables on read. Apply `0013_wallet_backfill.sql` and `0014_badge_backfill.sql`, or run `POST /api/play/refresh`, before fans use the preview so existing players already have wallet rows and the badges their past play qualifies for. If a wallet row is still missing, the hub fallback uses one aggregate query and writes that total.
12. Cloudflare Pages has no scheduled trigger, so a hub or tables visit rescores in the background, at most every 10 minutes (`autoRescore`). Where a schedule is set up, the scheduled job rebuilds the current month and season snapshots at the start of each run, including month rollover. A tables or hub read with no snapshot returns a cheap empty or stored game-points board and does not rebuild on the request.
