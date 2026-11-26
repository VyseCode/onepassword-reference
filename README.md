# Citadel — 1Password-style encrypted vault (reference implementation)

A reference implementation inspired by **1Password**: a full-stack vault where every
secret is encrypted in the browser and the server stores ciphertext only. This project
is for learning and demonstration; it is not a production password manager.

**Stack:** Next.js 16.4.6 App Router, React 19, Tailwind 4, TypeScript, MongoDB +
Mongoose, bcryptjs, `jose` JWT in an HTTP-only cookie, zod. Cryptography is native
**Web Crypto** (PBKDF2-SHA256, AES-256-GCM, ECDH P-256, HKDF).

## What is implemented

**Real client-side cryptography** (`lib/crypto/core.ts`)
- Registration generates a random 32-byte account key, a P-256 keypair and a
  210,000-round PBKDF2 key encryption key derived from the master password.
- The account key and private key are AES-GCM encrypted before they are sent; the
  server never sees either in plaintext. A GCM verifier detects a wrong vault key.
- Login unlocks by re-deriving keys in the browser; keys live in memory only. A page
  refresh requires re-entering the master password on `/unlock`.
- Each vault has a random vault key. The owner wraps it with their account key;
  each member's wrap is converted to their own account key when they accept.
- Item titles and fields are encrypted as a single JSON payload with AES-GCM; only
  `{type, iv, ciphertext, version}` are persisted. GCM authentication detects tampering.

**Vaults and items**
- Personal and shared vaults; owner / editor / viewer roles; create, rename, leave,
  delete with cascading cleanup.
- Three item types: login (username, password, URL, notes), secure note, and credit
  card. Create, edit, delete, reveal/copy, client-side search and type filtering.
- Version history with guarded concurrency, restore, and a 25-version cap.
- Master-password rotation generates a fresh account key, re-wraps every vault key
  held by the account, re-establishes emergency escrow, and rotates the bcrypt hash;
  item ciphertext is unchanged because vault keys do not change.

**Sharing and access control**
- Invites carry a vault key wrapped via ECDH to the recipient's public key; the
  recipient unwraps and re-wraps with their own account key before acceptance.
- Duplicate invite, duplicate vault name, non-member access, viewer mutation and
  revoked-member access are all rejected server-side. A revoked member still holding
  a stale key cannot read or write because every request re-checks membership.

**Operations**
- Plaintext-free audit log of vault, item, sharing, auth and emergency events.
- Client-side password generator with rejection sampling and entropy estimate.
- Emergency access: designate a contact with encrypted key escrow, request access,
  enforce a hold period, then claim and unwrap the owner's vault keys in the browser.
- Rate limits on public auth, unlock and lookup endpoints.

## Quick start

```bash
npm install
cp .env.example .env.local          # adjust JWT_SECRET for anything non-local
npm run seed                        # wipes ONLY the onepassword_ref database
npm run dev                         # http://localhost:3000 (or set PORT=3240)
```

`npm run seed` is re-runnable and creates six accounts, eight vaults, 120 encrypted
items, bounded version history and 208 audit events. Every password is `password123`.

Demo accounts: `alex@example.com` (owner of Engineering Team), `priya@example.com`
(editor), `marcus@example.com` (viewer), `sofia@example.com`, `daniel@example.com`,
`mei@example.com` — all with `password123`.

Production-style local deploy:

```bash
npm run build && npm start -- -p 3240
```

Environment (`.env.example`):
| Variable | Purpose | Local value |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB connection, database `onepassword_ref` | `mongodb://127.0.0.1:27017/onepassword_ref` |
| `JWT_SECRET` | HS256 session signing secret | change this |
| `PORT` | server port | `3240` |
| `EMERGENCY_HOLD_SECONDS` | simulated escrow hold | `5` in `.env.local`, `604800` in `.env.example` |
| `DELIVERY_ADAPTER` | external delivery boundary | `local` |

## Verification

```bash
npm run lint
npm run typecheck
npm run build
npm run seed
npm run scale:check          # explain() index evidence + invariant indexes
npm run start -- -p 3240     # in another shell
npm run verify               # 154 HTTP + crypto + page assertions on port 3240
```

The final clean run passed: lint 0 errors/0 warnings, typecheck clean, production
build clean, seed twice with identical counts, 10 scale assertions, 154 verification
assertions, and two clean server-log scans with zero errors or warnings.

## API

All mutation endpoints require the HTTP-only session cookie; vault/item endpoints
additionally check membership and role on every request. Lists accept `limit`
(1–100) and an `_id` `cursor`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Create account with client-derived key material |
| POST | `/api/auth/login` | Authenticate; return encrypted key material |
| POST | `/api/auth/logout` | Clear session |
| GET | `/api/auth/me` | Current user and encrypted key material |
| POST | `/api/auth/unlock` | Verify master password for key re-derivation |
| POST | `/api/auth/rotate` | Rotate password and re-wrap vault keys |
| GET | `/api/users/lookup` | Public key lookup by email or user id |
| GET / POST | `/api/vaults` | List (paginated) / create vault |
| GET / PATCH / DELETE | `/api/vaults/[id]` | Vault detail / rename / cascade delete |
| POST | `/api/vaults/[id]/leave` | Leave a shared vault |
| GET / POST | `/api/vaults/[id]/items` | List (paginated, type filter) / create item |
| POST | `/api/vaults/[id]/invites` | Invite a member with an ECDH-wrapped key |
| POST | `/api/vaults/[id]/members/[userId]/revoke` | Revoke a member |
| GET | `/api/invites` | Incoming/outgoing invitations (paginated) |
| POST | `/api/invites/[id]/accept` | Accept with an account-key wrap |
| POST | `/api/invites/[id]/decline` | Decline an invitation |
| POST | `/api/invites/[id]/revoke` | Revoke an invitation or membership |
| GET / PATCH / DELETE | `/api/items/[id]` | Read / update / delete item |
| GET | `/api/items/[id]/versions` | Version history (paginated) |
| POST | `/api/items/[id]/restore` | Restore a prior version |
| GET / POST / DELETE | `/api/emergency/contact` | Emergency escrow contact |
| GET / POST | `/api/emergency/requests` | List / create emergency requests |
| POST | `/api/emergency/requests/[id]/cancel` | Cancel a pending request |
| POST | `/api/emergency/requests/[id]/claim` | Claim after hold; return escrow and wraps |
| GET | `/api/activity` | Plaintext-free audit feed (paginated, filterable) |

## UI identity

"Citadel" uses a warm stone canvas (`#f6f4ef`), white cards, ink text (`#1d2933`),
a teal primary (`#0f766e`) and copper for security notices. System font stack,
12–36px type scale, 8–14px radii, and a hand-drawn inline SVG icon set (no emoji).
Information architecture follows the vault workflow: vault grid → item list +
detail panel → sharing → activity → generator → emergency → settings. Every page
has loading, empty and error states, labelled controls, visible focus and a mobile
bottom navigation.

## SIMULATION BOUNDARY and swap path

No real external service is contacted. Only two edges are simulated, both behind an
explicit adapter:

1. **Invite and emergency notification delivery** — `lib/adapters/delivery.ts`
   defines `DeliveryAdapter` with a `deliver(event)` method. The default
   `LocalDeliveryAdapter` performs no external call; invitations and requests are
   created in the database and appear in the recipient's UI. To swap in a real
   provider, implement `DeliveryAdapter` (for example with Resend or SendGrid),
   call `setDeliveryAdapter(...)` during server startup, and set `DELIVERY_ADAPTER`
   accordingly. The adapter receives event type, destination, role and hold time,
   never a vault key or plaintext secret.
2. **Emergency escrow hold period** — `EMERGENCY_HOLD_SECONDS` is read from the
   environment and enforced by this application; the owner is not notified by a
   trusted third party. A production swap would replace the timer with a notary or
   multi-shard recovery service and require multiple contacts.

**Client-side cryptography is not simulated.** All derivation, encryption,
decryption, ECDH wrapping and password generation run through real Web Crypto calls
in `lib/crypto/core.ts`. The master password is sent to the server only for bcrypt
authentication, over HTTPS in a real deployment; a production system would replace
that with SRP/OPAQUE so the password never leaves the browser.

## Scalability notes

- Cached Mongoose connection with `maxPoolSize: 10`, `minPoolSize: 2`.
- Indexes on every sort/filter path; unique compound indexes for one-vault-name-per-owner
  and unique partial indexes for one-pending-invite/request per pair. `npm run
  scale:check` confirms `explain()` wins with the intended index on six heavy queries.
- Cursor pagination bounded to 1–100 on every list; `.lean()` projections throughout;
  batched `$in` lookups for counts, member names and actor names (no N+1).
- Version numbers use guarded `findOneAndUpdate` + `$inc`; invite/accept, restore and
  rotate use guarded or upsert writes. Item versions live in a separate collection
  with a unique `{item, version}` index and a 25-version cap.
- Rate limits on register, login, unlock, lookup and emergency endpoints; zod
  validation and a base64/length check at the request boundary; audit metadata is
  whitelisted so no plaintext can enter the log.
- Seed volume (120 items, 208 events) exercises pagination, ranking and filters.

## Known limitations

- Emergency escrow is a single wrapped key with an app-enforced timer; production
  recovery needs shards, multiple contacts and a trusted notary.
- The server authenticates the master password with bcrypt, so it sees the password
  at login (never vault keys or item contents). SRP/OPAQUE would remove that.
- Revocation relies on server-side authorization; a revoked member with a copied key
  cannot access the vault through this API, but a full redesign should rotate the
  vault key and re-wrap for remaining members.
- Rate limits and delivery state are in-process; a multi-instance deployment needs
  Redis-backed limits and a durable queue.
- Vault names and item types/version numbers are metadata stored in plaintext;
  item contents are always ciphertext.
- No Django-style migrations: `npm run seed` recreates indexes and is destructive
  for the `onepassword_ref` database only.

Top three improvements: (1) SRP/OPAQUE login so the master password never leaves
the browser, (2) vault-key rotation on member revocation, (3) multi-contact escrow
with a trusted notary and durable delivery.
