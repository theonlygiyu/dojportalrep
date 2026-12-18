# Empire RP DOJ Portal — SPEC

## What it does
Discord-only sign-in portal for Empire RP. Roles come from the member's roles in the Empire RP Discord guild
(read with the bot token at every sign-in). `user.roles` lists every department role held (`judge`, `lscso`),
or `["civilian"]` if none; `user.role` = primary (judge > lscso > civilian). Non-members of the guild are rejected.

### Filings (core flow)
- Everyone signed in (no role needed): Subpoena (SBA), Civil Suit (CIS), Restraining Order (RSO).
- LSPD role (internal key "lscso", env DISCORD_LSCSO_ROLE_ID) additionally: Search Warrant (SWR), Arrest Warrant (AWR), Raid Warrant (RWR). Server returns 403 for others.
- Case number is auto-generated: `TYPE-MM/DD/YYYY-N`, date in UTC, N = per-type counter that restarts daily
  (Mongo `counters` collection, `_id` = "TYPE-MM/DD/YYYY", atomic $inc).
- Every filing can have evidence: files (.docx + any image format, ≤10 MB each, ≤15 per filing) stored in Emergent
  object storage (lib/storage.py, EMERGENT_LLM_KEY), streamed back only through an access-checked endpoint; plus links (Medal, YouTube, any https URL).
- New filings have review_status "Pending". Judges approve or deny with notes (Denied closes the case).
  Every decision DMs the submitter via the bot (decision, judge, notes, link); result stored in review.dm_sent.
- Warrants never expire. A judge can PULL an approved, not-yet-executed warrant (POST /filings/{id}/pull {reason}):
  review_status "Pulled", pull{pulled_by, pulled_at, reason, dm_sent}, status Closed, DM + log. Pulled warrants can't be executed;
  a judge can re-approve (a new decision clears pull).
- Judge claims: POST /filings/{id}/claim {force} (pending only; 409 if claimed by another unless force = take over),
  DELETE /filings/{id}/claim (claimant only). Review by a non-claimant judge → 409. Deciding clears the claim.
- Court messages: POST /filings/{id}/comments {body, request_evidence}. Only judges + submitter post (other viewers read).
  request_evidence (judges only) sets evidence_requested=true + DMs submitter; submitter reply or file upload clears it.
  Judge messages DM the submitter; submitter replies DM the claiming judge (else the last judge who commented).
- Timeline: cases.events[{at, kind, actor, detail}] appended on filed, claimed, taken_over, released, approved, re_approved,
  denied, pulled, executed, evidence_requested, files_added, ruling. Older cases show a synthesized "filed" entry.
- Workload (/workload, judges only): GET /filings/workload → {judges[{judge_id, judge_name, items[]}], unclaimed[], server_time};
  pending filings grouped by claiming judge, oldest first; waits colour amber >24h, red >72h; polls every 60s.
- Nav badge: GET /filings/warrants/active-count (LSPD + judges) = approved, unexecuted warrants; polled every 30s.
- Log channel: DISCORD_LOG_CHANNEL_ID (optional, not set yet) receives new filings, approvals/denials, pulls and executions. No-op when unset.
- Approved warrants get an "Executed" button (LSPD + judges). Executing closes the case, DMs the submitter via the bot
  and posts to DISCORD_LOG_CHANNEL_ID if set (optional, not set yet). Can only be executed once (409).
- Visibility: submitter sees own; judges see everything; LSPD sees all warrants (any LSPD's).
- Judges' case archive (/cases) holds filings AND manual cases (judge-entered, manual case number, review_status "N/A").
  Judges can edit/delete any case and record rulings on non-warrant cases.

## Env (backend/.env / secrets)
DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID, DISCORD_JUDGE_ROLE_ID, DISCORD_LSCSO_ROLE_ID
(role vars accept comma-separated ids), optional DISCORD_LOG_CHANNEL_ID, EMERGENT_LLM_KEY (storage).
Redirect URI = `<origin>/discord-connect`. Scope: `identify`. NOTE: the bot is currently in 0 servers, so real logins fail
with "bot_not_in_guild" until the admin invites it, and DMs can't be delivered yet.

## Data model (Mongo)
- users {id, discord_id, discord_username, display_name, avatar_url, role, roles[]}
- sessions {token, user_id, created_at, expires_at(TTL)}, httpOnly cookie `doj_session` (Secure, SameSite=None)
- oauth_states {state, redirect_uri, status pending|exchanging|completed|claimed|failed, user_id, error, created_at(TTL 1h)}
- counters {_id: "TYPE-MM/DD/YYYY", seq}
- cases {id, case_number(unique), title, defendant(subject), charges[], filing_date, status Open|Closed, presiding_judge
  ("Unassigned" until reviewed), description, ruling|null, created_by, created_at, updated_at,
  filing_type SBA|CIS|RSO|SWR|AWR|RWR|null, filed_by_id, filed_by_name, location, links[],
  attachments[{id, filename, content_type, size, uploaded_at, storage_path(hidden), is_deleted}],
  review_status N/A|Pending|Approved|Denied, review{decision, notes, reviewed_by, reviewed_at}|null,
  execution{executed_by, executed_at, dm_sent, logged}|null}

## API (/api)
- Auth: GET /auth/config, GET /auth/discord/url, POST /auth/discord/callback, POST /auth/discord/claim, GET /auth/me, POST /auth/logout
- Filings: POST /filings, GET /filings/mine, GET /filings/warrants?review= (lscso/judge),
  POST /filings/{id}/attachments (multipart `files`, submitter or judge), GET /filings/{id}/attachments/{att_id},
  PUT /filings/{id}/review {decision, notes} (judge), POST /filings/{id}/execute (lscso/judge, approved warrant only)
- Cases: GET /cases?q=&status=&verdict=&filing_type=(code|manual)&review= (judge), POST /cases (judge, manual),
  GET /cases/{id} (access-checked: judge / submitter / lscso-for-warrants), PUT/DELETE /cases/{id}, PUT /cases/{id}/ruling (judge)
- GET /today

## Frontend routes
/ and /discord-connect (sign-in), /dashboard (profile + My filings; LSPD: latest warrants; judges: review queue + stats),
/file (type picker → form with files + links), /warrants (LSPD + judges board), /cases (judge archive), /cases/:id (detail for any permitted viewer).

## Seed
`python seed.py` = 3 sample manual cases (SA-2026-0001..0003, "(Sample)"). `python make_test_session.py` = test judge / lscso / civilian sessions.
