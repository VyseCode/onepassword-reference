# Plan — Citadel (1Password-style encrypted vault reference)

## Models and indexes
- **User** — email (unique), bcrypt password, PBKDF2 salt/iterations, encrypted account key + encrypted private key, ECDH public key, emergency contact escrow blob. Index: unique `email`.
- **Vault** — owner, plaintext metadata name, members `[{user, role}]`, keyWraps `[{user, iv, ciphertext}]` (each vault key wrapped for that member). Indexes: unique `{owner, name}`; `{members.user, updatedAt}`; `{owner, createdAt}`.
- **Item** — vault, type (`login|note|card`), `iv`, `ciphertext`, version, author. Indexes: `{vault, updatedAt, _id}`; `{vault, type, updatedAt, _id}`; `{author, createdAt}`.
- **ItemVersion** — item, version, iv, ciphertext, changedBy. Unique `{item, version}`; cap 25 versions per item.
- **Invite** — vault, recipient, role, status, wrapped vault key, ephemeral public key. Indexes: `{recipient, status, createdAt}`, `{vault, status, createdAt}`, unique partial `{vault, recipient}` for pending.
- **AuditEvent** — actor, action, vault/item ids, whitelisted metadata only. Indexes: `{createdAt}`, `{vault, createdAt}`, `{actor, createdAt}`.
- **EmergencyRequest** — owner, contact, status, holdUntil. Indexes: `{owner, status, createdAt}`, `{contact, status, createdAt}`, unique partial `{owner, contact}` for pending.

## Endpoints
Auth: register, login, logout, me, unlock, rotate. Users: lookup public key.
Vaults: list/create/get/rename/delete/invite/leave. Items: list/create/get/update/delete/versions/restore.
Invites: list/accept/decline/revoke. Activity: list. Emergency: contact get/set/delete, requests list/create/cancel/claim. Health: get.

## Pages
`/` portal, `/login`, `/register`, `/unlock`, `/vaults`, `/vaults/[id]`, `/invites`, `/activity`, `/generator`, `/emergency`, `/settings`, plus loading/error/not-found states.

## Ordered slices
1 scaffold + baseline; 2 data layer + seed; 3 auth + real Web Crypto unlock; 4 personal vault CRUD; 5 items + version history; 6 sharing, roles, revocation; 7 activity, generator, emergency access, rotation; 8 UI precision; 9 full verification matrix; 10 docs + public push.

## Edge cases
Wrong vault key (AES-GCM auth failure), tampered ciphertext (auth failure on decrypt), non-member access (403), duplicate vault name (unique index, 409), master-password rotation with re-wrapped account key and vault keys, oversized note (client chars + server ciphertext cap), revoked member holding a stale vault key (server-side authz denies every read and write).

## Seed dataset
Six realistic people, personal vaults for each, two shared vaults with owner/editor/viewer memberships, ~120 encrypted items across all three types, bounded version histories, ~200 audit events, pending invite and emergency escrow. All secrets produced with real Web Crypto in the seed script; no lorem ipsum.

## Simulation boundary
Emergency-access hold period and owner notification, and invite delivery, are documented local flows with no external service. Client-side cryptography is real Web Crypto (PBKDF2-SHA256, AES-256-GCM, ECDH P-256, HKDF), not simulated.

## Scalability choices
Cached Mongoose connection with bounded pool; indexes on every sort/filter path; unique compound/partial indexes for one-per-user invariants; 1–100 bounded pagination everywhere; `.lean()` projections; atomic `$inc` version counters and guarded updates; bounded version arrays via a separate capped collection; batched `$in` lookups to avoid N+1; idempotent invite/emergency transitions; in-memory rate limits on public endpoints; seeded volume exercises pagination and ranking.
