# Final10 / Savvy Universe — Project Handoff

Checkpoint date: 2026-12-30  
Purpose: freeze the current Git, deployment, and permission state before moving this work into a Grok Build Project.

## Architecture

Final10 is a React CRA client plus an Express API.

- Savvy Core (`packages/savvy-core`) is ESM. The API is CommonJS.
- Railway builds from `server/` only, so Savvy Core modules used at runtime are also vendored under `server/lib/`.
- Live marketplace facts come from authorized eBay Browse and, for founder testing only, StockX V2.
- AI Gateway V1 uses free-tier Vercel AI Gateway models, a $4.50 monthly operating ceiling, and a $0.50 testing reserve. AI must not invent marketplace evidence.
- Customer-facing StockX, cashback, and monetary redemption remain disabled.

## Deployment mapping

| Surface | URL | Current identity |
|---|---|---|
| Beta frontend | https://final10-beta.vercel.app | Vercel `final10-beta`, bundle `main.4285f3e8.js`, official favicon |
| Beta backend | https://final10-backend-beta-beta.up.railway.app | Railway `final10-backend-beta`, SHA `72d186106a31b3c6b03056243ac5188e670407f0` |
| Production frontend | https://www.final10.app | Vercel `final10-backend-jo1t`, bundle `main.b0aaa0ec.js`, official favicon live |
| Production backend | https://api.final10.app | Railway `final10-backend` deploy `3496b835`, code `5cea446a` |

Git remotes:

- `origin/beta` = `72d18610` (StockX Live Market Intelligence V1)
- `origin/main` = `d855d2c7` (older production Git tip; live production frontend/backend are not this SHA)

Do not push new commits to `origin/beta` or `origin/main` without explicit founder approval. Beta Git currently auto-deploys the beta frontend and backend. Production Git tips are behind the live favicon frontend and the rolled-back backend.

## Completed and verified milestones

These are already committed. They were not recommitted.

| Milestone | Commit(s) | Where it lives now |
|---|---|---|
| Official favicon | `c7b932cb` production asset commit; `cd3af7be` beta restore | Live on beta and production frontends |
| Savvy Core AI Gateway V1 | `9748cda5` | Beta |
| Savvy Scout Market Awareness V1 | `d0d35874`, `2bc6c11c`, `44a5b9ed` | Beta |
| StockX Live Market Intelligence V1 | `6162070d`, `72d18610` | Beta, founder-only |
| Search Intelligence V1 | `16d53dbf`; honesty integration `87bf2dd4` | Isolated local branches; not on current `origin/beta` |
| Isolated retention/production candidate | `6f163532` validated; later honesty candidate `02971865` | Local `retention-prod-fixes-v1`; not deployed |

StockX V1 is founder-testable on beta Deal Cards and Best Move. Highest bid and lowest ask are live quotes, not completed sales. Public StockX remains off.

## Unfinished work preserved separately

Do not discard, overwrite, or promote these without a separate review.

Primary dirty workspace: `C:\Users\ericv\final10` on local `beta` at `0f9a06eb`, 7 commits behind `origin/beta`.

Uncommitted / untracked leftovers there include:

- Economy Balancing / simulator files and admin route wiring
- Local Search Intelligence copies that match the isolated SI branch
- Terms / resale disclaimer edits
- Auction visibility, alert scanner, and related client/server edits
- Local helper scripts and ignore-file edits

Other dirty or stale worktrees:

- `final10-auction-beta-ui` — auction visibility leftovers
- `final10-beta-market-v1` — older market-discovery work
- `final10-savvy-review` — collector / market discovery leftovers
- `final10-si-honesty-beta` — uncommitted favicon restore leftovers
- `final10-trip-planner-on-main` — perk-machine test edits
- `final10-favicon-prod-v1` — untracked `.vercel/` only

Clean completed worktrees:

- `final10-stockx-live-v1` at `72d18610`
- `final10-market-awareness-v1` at `44a5b9ed`
- `final10-ai-gateway-v1` at `cd3af7be`
- `final10-search-intel-beta` at `16d53dbf`

## Secrets and customer data

- `server/.env`, `client/.env.local`, and `.env.local` are present locally and ignored.
- Tracked `client/.env` contains only localhost CRA public settings, not API secrets.
- Economy snapshot leftovers contain aggregate production counts only; they remain uncommitted.
- Do not commit `.env*`, tokens, Railway/Vercel credentials, or customer records.

## Permission blockers

- Public StockX display, attribution, retention, and derived-data rights are not confirmed in writing. Founder-only beta testing only.
- Cashback, payouts, and 100 Savvy = $1 redemption remain planning-only.
- Production deploy, mock cleanup, unique marketplace index apply, sample_mflix removal, Atlas access-list changes, and Railway Pro purchase remain unapproved.
- Isolated production candidate `02971865` / earlier validated `6f163532` still need explicit founder approval before any production deploy.
- Search Intelligence is verified on its own branch but is not on the current live beta tip.

## Next priorities

1. Founder review of StockX V1 on https://final10-beta.vercel.app while signed in as founder/superadmin.
2. Keep unfinished dirty-main work isolated; rebase or re-apply it only after a deliberate branch plan.
3. Decide whether Search Intelligence V1 should be re-integrated onto current beta without disturbing StockX, Market Awareness, AI Gateway, or the favicon.
4. Wait for explicit approval before any production deploy, public StockX access, cleanup, or spending.
5. After Project transition, use the remote feature branches created by this checkpoint rather than the dirty `C:\Users\ericv\final10` workspace as the source of truth.

## Safety status

The workspace is ready to transition into a Grok Build Project if:

- dirty leftovers stay uncommitted
- `origin/beta` and `origin/main` are left unchanged by the Project start
- production remains on the current live frontend/backend
- unfinished worktrees are preserved

This checkpoint does not authorize production deployment, unfinished-feature merges, infrastructure changes, database deletion, or additional spending.
