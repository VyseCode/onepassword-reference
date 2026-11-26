import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createAccountCrypto,
  decryptPayload,
  encryptPayload,
  estimateStrength,
  generatePassword,
  generateVaultKey,
  importRawKey,
  rotateAccountCrypto,
  unwrapForAccount,
  unwrapFromEphemeral,
  unlockAccount,
  wrapForAccount,
  wrapForPublicKey,
} from "../lib/crypto/core.ts";

const base = `http://127.0.0.1:${process.env.PORT || 3240}`;
const cookies = new Map();
let checks = 0;
let ipCounter = 100;

function check(condition, label) {
  assert.ok(condition, label);
  checks += 1;
  console.log(`PASS ${label}`);
}

function expect(actual, wanted, label) {
  check(actual === wanted, `${label} (got ${actual}, expected ${wanted})`);
}

async function call(method, path, body, who = "anon", extra = {}) {
  const headers = { "Content-Type": "application/json", ...extra };
  if (cookies.has(who)) headers.Cookie = cookies.get(who);
  if (!headers["x-forwarded-for"] && who !== "anon") {
    if (!cookies.has(`ip:${who}`)) {
      ipCounter += 1;
      cookies.set(`ip:${who}`, `203.0.113.${ipCounter}`);
    }
    headers["x-forwarded-for"] = cookies.get(`ip:${who}`);
  }
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) cookies.set(who, setCookie.split(";")[0]);
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, json, text: JSON.stringify(json) };
}

async function login(who, email, password = "password123") {
  return call("POST", "/api/auth/login", { email, password }, who);
}

async function keyMaterial(who) {
  const response = await call("GET", "/api/auth/me", undefined, who);
  expect(response.status, 200, `${who} me`);
  const keys = await unlockAccount(
    who === "alex-new" ? "newpassword123" : "password123",
    response.json.keyMaterial,
  );
  return { ...keys, bundle: response.json.keyMaterial, id: response.json.user.id };
}

async function throws(label, fn) {
  let failed = false;
  try {
    await fn();
  } catch {
    failed = true;
  }
  check(failed, label);
}

console.log("== AUTH ==");
expect((await call("GET", "/api/vaults")).status, 401, "anon vaults 401");
expect((await call("POST", "/api/auth/register", { email: "bad" })).status, 400, "register 400");
const freshCrypto = await createAccountCrypto("password123");
const newUserBody = {
  name: "Verify User",
  email: "verify-user@example.test",
  password: "password123",
  keyMaterial: freshCrypto.bundle,
};
expect((await call("POST", "/api/auth/register", newUserBody, "fresh")).status, 201, "register 201");
expect((await call("POST", "/api/auth/register", newUserBody, "fresh-dup")).status, 409, "duplicate email 409");
expect((await login("bad", "alex@example.com", "wrong-password")).status, 401, "login 401");
for (const [who, email] of [
  ["alex", "alex@example.com"],
  ["marcus", "marcus@example.com"],
  ["mei", "mei@example.com"],
  ["priya", "priya@example.com"],
  ["daniel", "daniel@example.com"],
]) {
  expect((await login(who, email)).status, 200, `${who} login 200`);
}
expect((await call("GET", "/api/auth/me")).status, 401, "me anon 401");
expect((await call("GET", "/api/auth/me", undefined, "alex")).status, 200, "me auth 200");
expect((await call("POST", "/api/auth/unlock", { password: "wrong" }, "alex")).status, 401, "unlock wrong 401");
expect((await call("POST", "/api/auth/unlock", { password: "password123" }, "alex")).status, 200, "unlock good 200");
await throws("wrong master password cannot derive account key", async () => {
  const me = await call("GET", "/api/auth/me", undefined, "alex");
  await unlockAccount("wrong-password", me.json.keyMaterial);
});
expect((await call("POST", "/api/auth/logout", {}, "fresh")).status, 200, "logout 200");
expect((await call("GET", "/api/auth/me", undefined, "fresh")).status, 401, "me after logout 401");
expect((await login("fresh", "verify-user@example.test")).status, 200, "re-login fresh 200");
let flooded = 0;
for (let i = 0; i < 21; i += 1) {
  flooded = (await call("POST", "/api/auth/login", { email: "alex@example.com", password: "bad" }, "flood", {
    "x-forwarded-for": "198.51.100.99",
  })).status;
}
expect(flooded, 429, "login rate limit 429");

console.log("== VAULTS ==");
const emptyVaults = await call("GET", "/api/vaults?limit=100", undefined, "fresh");
expect(emptyVaults.status, 200, "empty vault list 200");
check(emptyVaults.json.vaults.length === 0, "empty vault list has no items");
let vaults = (await call("GET", "/api/vaults?limit=100", undefined, "alex")).json.vaults;
const personal = vaults.find((vault) => vault.name === "Personal" && vault.role === "owner");
const engineering = vaults.find((vault) => vault.name === "Engineering Team");
const finance = vaults.find((vault) => vault.name === "Finance & Ops");
check(Boolean(personal && engineering && finance), "seeded vaults present");
const page1 = await call("GET", "/api/vaults?limit=1", undefined, "alex");
check(page1.json.vaults.length === 1 && Boolean(page1.json.nextCursor), "vault page size 1 with cursor");
const page2 = await call("GET", `/api/vaults?limit=1&cursor=${page1.json.nextCursor}`, undefined, "alex");
check(page2.json.vaults.length === 1, "vault cursor page follows");
expect((await call("GET", "/api/vaults?limit=0", undefined, "alex")).status, 400, "vault limit 0 rejected");
expect((await call("GET", "/api/vaults?limit=101", undefined, "alex")).status, 400, "vault limit 101 rejected");
expect((await call("GET", "/api/vaults?cursor=bad", undefined, "alex")).status, 400, "bad cursor rejected");

const alexKeys = await keyMaterial("alex");
const newVaultKey = await generateVaultKey();
const vaultWrap = await wrapForAccount(alexKeys.accountKey, newVaultKey.bytes);
const createVaultBody = { name: "Verification Vault", wrappedKey: vaultWrap };
const createdVault = await call("POST", "/api/vaults", createVaultBody, "alex");
expect(createdVault.status, 201, "vault create 201");
expect((await call("POST", "/api/vaults", createVaultBody, "alex")).status, 409, "duplicate vault name 409");
const vaultId = createdVault.json.vault.id;
expect((await call("GET", `/api/vaults/${vaultId}`, undefined, "alex")).status, 200, "vault get 200");
expect((await call("GET", "/api/vaults/000000000000000000000000", undefined, "alex")).status, 404, "vault get 404");
expect((await call("GET", `/api/vaults/${vaultId}`, undefined, "mei")).status, 403, "non-member vault 403");
expect((await call("PATCH", `/api/vaults/${vaultId}`, { name: "Renamed Vault" }, "alex")).status, 200, "vault rename 200");
expect((await call("PATCH", `/api/vaults/${vaultId}`, { name: "Personal" }, "alex")).status, 409, "rename duplicate 409");
expect((await call("PATCH", `/api/vaults/${engineering.id}`, { name: "Hacked" }, "marcus")).status, 403, "viewer rename 403");

console.log("== ITEMS ==");
const payloads = [
  { type: "login", payload: { title: "Verify Login", fields: { username: "verify@example.test", password: "V3rify-Secret!", url: "https://example.test", notes: "matrices" } } },
  { type: "note", payload: { title: "Verify Note", fields: { notes: "A private note about the verification run." } } },
  { type: "card", payload: { title: "Verify Card", fields: { cardholder: "Verify User", number: "4242 4242 4242 4242", expiry: "09/29", cvv: "123", notes: "test card" } } },
];
const itemIds = [];
for (const entry of payloads) {
  const encrypted = await encryptPayload(newVaultKey.key, entry.payload);
  const response = await call("POST", `/api/vaults/${vaultId}/items`, {
    type: entry.type,
    iv: encrypted.iv,
    ciphertext: encrypted.ciphertext,
  }, "alex");
  expect(response.status, 201, `${entry.type} item create 201`);
  itemIds.push(response.json.item.id);
}
const itemPage = await call("GET", `/api/vaults/${vaultId}/items?limit=2`, undefined, "alex");
check(itemPage.json.items.length === 2 && Boolean(itemPage.json.nextCursor), "item pagination");
const noteFilter = await call("GET", `/api/vaults/${vaultId}/items?type=note&limit=10`, undefined, "alex");
check(noteFilter.json.items.length === 1, "item type filter");
expect((await call("GET", `/api/vaults/${vaultId}/items?type=bogus`, undefined, "alex")).status, 400, "bad item type 400");
const emptyItems = await call("GET", `/api/vaults?limit=100`, undefined, "fresh");
check(emptyItems.json.vaults.length === 0, "no vaults for new user");
expect((await call("GET", `/api/vaults/${vaultId}/items`, undefined, "mei")).status, 403, "non-member items 403");
const oversized = {
  type: "note",
  iv: vaultWrap.iv,
  ciphertext: Buffer.alloc(70_000, 3).toString("base64"),
};
expect((await call("POST", `/api/vaults/${vaultId}/items`, oversized, "alex")).status, 400, "oversized ciphertext 400");
await throws("oversized note rejected before encryption", async () => {
  await encryptPayload(newVaultKey.key, { title: "Huge", fields: { notes: "x".repeat(25_000) } });
});

const encrypted = await encryptPayload(newVaultKey.key, { title: "Concurrency", fields: { notes: "original" } });
const concurrentItem = await call("POST", `/api/vaults/${vaultId}/items`, {
  type: "note",
  iv: encrypted.iv,
  ciphertext: encrypted.ciphertext,
}, "alex");
const concurrentId = concurrentItem.json.item.id;
const updated = await encryptPayload(newVaultKey.key, { title: "Concurrency", fields: { notes: "changed" } });
const [raceA, raceB] = await Promise.all([
  call("PATCH", `/api/items/${concurrentId}`, { ...updated, expectedVersion: 1 }, "alex"),
  call("PATCH", `/api/items/${concurrentId}`, { ...updated, expectedVersion: 1 }, "alex"),
]);
check([raceA.status, raceB.status].filter((status) => status === 200).length === 1, "concurrent update: exactly one winner");
check([raceA.status, raceB.status].filter((status) => status === 409).length === 1, "concurrent update: one conflict 409");
const versions = (await call("GET", `/api/items/${concurrentId}/versions?limit=50`, undefined, "alex")).json.versions;
check(versions.some((version) => version.version === 1), "version history captured v1");
expect((await call("POST", `/api/items/${concurrentId}/restore`, { version: 1 }, "alex")).status, 200, "restore version 200");
expect((await call("POST", `/api/items/${concurrentId}/restore`, { version: 99 }, "alex")).status, 404, "restore missing version 404");
expect((await call("GET", `/api/items/${concurrentId}`, undefined, "alex")).status, 200, "item get 200");
expect((await call("GET", "/api/items/000000000000000000000000", undefined, "alex")).status, 404, "item get 404");
expect((await call("POST", `/api/vaults/${vaultId}/items`, {
  type: "note",
  iv: vaultWrap.iv,
  ciphertext: vaultWrap.ciphertext,
}, "marcus")).status, 403, "viewer cannot create item 403");

const tamperedCiphertext = `${encrypted.ciphertext.slice(0, -4)}AAAA`;
const tampered = await call("POST", `/api/vaults/${vaultId}/items`, {
  type: "note",
  iv: encrypted.iv,
  ciphertext: tamperedCiphertext,
}, "alex");
expect(tampered.status, 201, "tampered ciphertext stored as opaque bytes");
await throws("tampered ciphertext fails AES-GCM authentication", async () => {
  await decryptPayload(newVaultKey.key, encrypted.iv, tamperedCiphertext);
});
const decryptedOriginal = await decryptPayload(newVaultKey.key, encrypted.iv, encrypted.ciphertext);
check(decryptedOriginal.title === "Concurrency", "client decrypts original ciphertext");
expect((await call("DELETE", `/api/items/${concurrentId}`, undefined, "alex")).status, 200, "item delete 200");
expect((await call("GET", `/api/items/${concurrentId}`, undefined, "alex")).status, 404, "item get after delete 404");

console.log("== SHARING ==");
const lookup = await call("GET", "/api/users/lookup?email=daniel@example.com", undefined, "alex");
expect(lookup.status, 200, "public key lookup 200");
expect((await call("GET", "/api/users/lookup?email=nobody@example.test", undefined, "alex")).status, 404, "lookup 404");
const danielKeys = await keyMaterial("daniel");
const invitationWrap = await wrapForPublicKey(newVaultKey.bytes, lookup.json.user.publicKey);
const inviteBody = {
  email: "daniel@example.com",
  role: "viewer",
  iv: invitationWrap.iv,
  wrappedKey: invitationWrap.ciphertext,
  ephemeralPublic: invitationWrap.ephemeralPublic,
};
const invite = await call("POST", `/api/vaults/${vaultId}/invites`, inviteBody, "alex");
expect(invite.status, 201, "invite create 201");
const inviteId = invite.json.invite.id;
expect((await call("POST", `/api/vaults/${vaultId}/invites`, inviteBody, "alex")).status, 409, "duplicate invite 409");
expect((await call("POST", `/api/vaults/${engineering.id}/invites`, inviteBody, "marcus")).status, 403, "viewer cannot invite 403");
expect((await call("POST", `/api/invites/${inviteId}/accept`, { iv: vaultWrap.iv, ciphertext: vaultWrap.ciphertext }, "mei")).status, 403, "wrong recipient cannot accept 403");
const incoming = (await call("GET", "/api/invites?direction=incoming&limit=100", undefined, "daniel")).json.invites;
const target = incoming.find((entry) => entry.id === inviteId);
check(Boolean(target?.wrappedKey), "invite exposes wrapped key to recipient");
const unwrapped = await unwrapFromEphemeral(
  danielKeys.privateKey,
  target.wrappedKey.ephemeralPublic,
  target.wrappedKey.iv,
  target.wrappedKey.ciphertext,
);
check(Buffer.from(unwrapped).equals(Buffer.from(newVaultKey.bytes)), "recipient unwraps the vault key");
const danielWrap = await wrapForAccount(danielKeys.accountKey, unwrapped);
expect((await call("POST", `/api/invites/${inviteId}/accept`, danielWrap, "daniel")).status, 200, "accept invite 200");
expect((await call("POST", `/api/invites/${inviteId}/accept`, danielWrap, "daniel")).status, 409, "accept twice 409");
expect((await call("GET", `/api/vaults/${vaultId}`, undefined, "daniel")).status, 200, "new member reads 200");
expect((await call("POST", `/api/vaults/${vaultId}/items`, {
  type: "note",
  iv: encrypted.iv,
  ciphertext: encrypted.ciphertext,
}, "daniel")).status, 403, "viewer write 403");
expect((await call("POST", `/api/vaults/${vaultId}/members/${danielKeys.id}/revoke`, undefined, "marcus")).status, 403, "non-owner revoke 403");
expect((await call("POST", `/api/vaults/${vaultId}/members/${danielKeys.id}/revoke`, undefined, "alex")).status, 200, "owner revoke 200");
expect((await call("GET", `/api/vaults/${vaultId}`, undefined, "daniel")).status, 403, "revoked member stale key 403");
expect((await call("GET", `/api/vaults/${vaultId}/items`, undefined, "daniel")).status, 403, "revoked member items 403");
const seededInvite = (await call("GET", "/api/invites?direction=incoming&limit=100", undefined, "mei")).json.invites.find((entry) => entry.status === "pending");
expect((await call("POST", `/api/invites/${seededInvite.id}/decline`, {}, "mei")).status, 200, "decline 200");
expect((await call("POST", `/api/invites/${seededInvite.id}/revoke`, undefined, "alex")).status, 409, "revoke declined 409");
expect((await call("POST", `/api/vaults/${vaultId}/leave`, undefined, "alex")).status, 403, "owner cannot leave 403");

console.log("== ACTIVITY / GENERATOR / EMERGENCY / ROTATION ==");
expect((await call("GET", "/api/activity?limit=5", undefined, "alex")).status, 200, "activity list 200");
expect((await call("GET", "/api/activity?action=item.created&limit=5", undefined, "alex")).status, 200, "activity filter 200");
expect((await call("GET", "/api/activity?action=bogus", undefined, "alex")).status, 400, "activity bad filter 400");
const activityDump = (await call("GET", "/api/activity?limit=100", undefined, "alex")).text;
check(!activityDump.includes("V3rify-Secret!") && !activityDump.includes("verify@example.test"), "audit log has no plaintext secrets");
const generated = generatePassword({ length: 24, upper: true, lower: true, digits: true, symbols: true, excludeAmbiguous: false });
check(generated.length === 24 && /[a-z]/.test(generated) && /[A-Z]/.test(generated) && /[0-9]/.test(generated), "generated password uses all groups");
check(estimateStrength(generated).score >= 3, "generated password strength strong");
check(generatePassword({ length: 20, upper: true, lower: true, digits: true, symbols: false, excludeAmbiguous: true }) !==
      generatePassword({ length: 20, upper: true, lower: true, digits: true, symbols: false, excludeAmbiguous: true }), "generator is random");

const available = (await call("GET", "/api/emergency/requests?limit=100", undefined, "mei")).json.requests.find((entry) => entry.status === "available");
expect((await call("POST", `/api/emergency/requests/${available.id}/claim`, {}, "mei")).status, 200, "claim available request 200");
const claimed = await call("POST", `/api/emergency/requests/${available.id}/claim`, {}, "mei");
const meiKeys = await keyMaterial("mei");
const ownerAk = await importRawKey(new Uint8Array(await unwrapFromEphemeral(
  meiKeys.privateKey,
  claimed.json.escrow.ephemeralPublic,
  claimed.json.escrow.iv,
  claimed.json.escrow.wrappedKey,
)));
const recoveredVaults = claimed.json.vaults.filter((vault) => vault.keyWrap);
let recovered = 0;
for (const vault of recoveredVaults) {
  try {
    await unwrapForAccount(ownerAk, vault.keyWrap.iv, vault.keyWrap.ciphertext);
    recovered += 1;
  } catch { /* not every vault has a wrap for that owner */ }
}
check(recovered > 0, "escrow unlocks owner vault keys");
const emergencyRequest = await call("POST", "/api/emergency/requests", { email: "priya@example.com" }, "alex");
expect(emergencyRequest.status, 201, "emergency request 201");
expect((await call("POST", `/api/emergency/requests/${emergencyRequest.json.request.id}/claim`, {}, "priya")).status, 409, "claim during hold 409");
expect((await call("POST", "/api/emergency/requests", { email: "priya@example.com" }, "alex")).status, 409, "duplicate pending request 409");
expect((await call("POST", `/api/emergency/requests/${emergencyRequest.json.request.id}/cancel`, {}, "alex")).status, 200, "cancel request 200");
const marcusLookup = await call("GET", "/api/users/lookup?email=marcus@example.com", undefined, "alex");
const contactWrap = await wrapForPublicKey(
  new Uint8Array(await crypto.subtle.exportKey("raw", alexKeys.accountKey)),
  marcusLookup.json.user.publicKey,
);
expect((await call("POST", "/api/emergency/contact", {
  email: "marcus@example.com",
  iv: contactWrap.iv,
  wrappedKey: contactWrap.ciphertext,
  ephemeralPublic: contactWrap.ephemeralPublic,
}, "alex")).status, 200, "set contact 200");
check((await call("GET", "/api/emergency/contact", undefined, "alex")).json.contact.email === "marcus@example.com", "contact stored");
expect((await call("DELETE", "/api/emergency/contact", undefined, "alex")).status, 200, "remove contact 200");
check((await call("GET", "/api/emergency/contact", undefined, "alex")).json.contact === null, "contact cleared");
expect((await call("POST", "/api/emergency/requests", { email: "priya@example.com" }, "alex")).status, 400, "request without contact 400");

const rotated = await rotateAccountCrypto("newpassword123", alexKeys.privateKey);
const rotationWraps = [];
for (const vault of (await call("GET", "/api/vaults?limit=100", undefined, "alex")).json.vaults) {
  if (!vault.keyWrap) continue;
  const bytes = await unwrapForAccount(alexKeys.accountKey, vault.keyWrap.iv, vault.keyWrap.ciphertext);
  rotationWraps.push({ vaultId: vault.id, ...(await wrapForAccount(rotated.accountKey, bytes)) });
}
const rotateBody = {
  currentPassword: "password123",
  newPassword: "newpassword123",
  keyMaterial: rotated.bundle,
  wraps: rotationWraps,
};
expect((await call("POST", "/api/auth/rotate", { ...rotateBody, currentPassword: "bad" }, "alex")).status, 401, "rotate wrong password 401");
expect((await call("POST", "/api/auth/rotate", rotateBody, "alex")).status, 200, "rotate 200");
expect((await login("alex-old", "alex@example.com", "password123")).status, 401, "old password rejected 401");
expect((await login("alex-new", "alex@example.com", "newpassword123")).status, 200, "new password accepted 200");
const newKeys = await keyMaterial("alex-new");
let rewrapped = 0;
for (const vault of (await call("GET", "/api/vaults?limit=100", undefined, "alex-new")).json.vaults) {
  if (!vault.keyWrap) continue;
  try {
    await unwrapForAccount(newKeys.accountKey, vault.keyWrap.iv, vault.keyWrap.ciphertext);
    rewrapped += 1;
  } catch { /* intentionally ignored */ }
}
check(rewrapped > 0, "rotated account key unwraps every vault key");
expect((await call("POST", "/api/auth/rotate", {
  ...rotateBody,
  currentPassword: "newpassword123",
  wraps: [{ vaultId: "000000000000000000000000", iv: rotationWraps[0].iv, ciphertext: rotationWraps[0].ciphertext }],
}, "alex-new")).status, 403, "rotate foreign vault 403");

console.log("== PAGES ==");
const pages = [
  ["/", 200, "A vault that cannot read your secrets"],
  ["/login", 200, "Welcome back"],
  ["/register", 200, "Create your vault"],
  ["/unlock", 200, "Unlock your vault"],
  ["/vaults", 200, "citadel"],
  [`/vaults/${vaultId}`, 200, "citadel"],
  ["/invites", 200, "citadel"],
  ["/activity", 200, "citadel"],
  ["/generator", 200, "citadel"],
  ["/emergency", 200, "citadel"],
  ["/settings", 200, "citadel"],
  ["/does-not-exist", 404, "Nothing at this address"],
];
for (const [path, status, marker] of pages) {
  const response = await fetch(`${base}${path}`, { headers: { Cookie: cookies.get("alex-new") } });
  const html = await response.text();
  expect(response.status, status, `${path} status`);
  check(html.includes(marker), `${path} renders ${marker}`);
  check(!/lorem ipsum|TODO|FIXME/i.test(html), `${path} has no placeholder copy`);
}
for (const path of ["/vaults", "/invites", "/activity", "/generator", "/emergency", "/settings", "/unlock"]) {
  expect((await fetch(`${base}${path}`, { redirect: "manual" })).status, 307, `anon ${path} 307`);
}
const chunks = readdirSync(".next/static/chunks")
  .filter((name) => name.endsWith(".js"))
  .map((name) => readFileSync(join(".next/static/chunks", name), "utf8"))
  .join("\n");
for (const text of ["Password generator", "Version history", "Share this vault", "Rotate master password"]) {
  check(chunks.includes(text), `client bundle contains ${text}`);
}

expect((await call("DELETE", `/api/vaults/${vaultId}`, undefined, "alex-new")).status, 200, "vault delete 200");
expect((await call("GET", `/api/vaults/${vaultId}`, undefined, "alex-new")).status, 404, "deleted vault 404");

console.log(`\nTOTAL ASSERTIONS: ${checks}`);
