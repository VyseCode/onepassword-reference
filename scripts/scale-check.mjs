import assert from "node:assert/strict";
import mongoose from "mongoose";

const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/onepassword_ref";
await mongoose.connect(uri);
const db = mongoose.connection.db;

const checks = [
  {
    label: "items by vault + type + cursor",
    collection: "items",
    query: { vault: new mongoose.Types.ObjectId(), type: "login" },
    sort: { _id: -1 },
    expected: "vault_1_type_1__id_-1",
  },
  {
    label: "items by vault + cursor",
    collection: "items",
    query: { vault: new mongoose.Types.ObjectId() },
    sort: { _id: -1 },
    expected: "vault_1__id_-1",
  },
  {
    label: "vaults by member + cursor",
    collection: "vaults",
    query: { "members.user": new mongoose.Types.ObjectId() },
    sort: { _id: -1 },
    expected: "members.user_1__id_-1",
  },
  {
    label: "invites by recipient + status",
    collection: "invites",
    query: { recipient: new mongoose.Types.ObjectId(), status: "pending" },
    sort: { createdAt: -1, _id: -1 },
    expected: "recipient_1_status_1_createdAt_-1__id_-1",
  },
  {
    label: "audit events by vault + time",
    collection: "auditevents",
    query: { vault: new mongoose.Types.ObjectId() },
    sort: { createdAt: -1, _id: -1 },
    expected: "vault_1_createdAt_-1__id_-1",
  },
  {
    label: "version history by item",
    collection: "itemversions",
    query: { item: new mongoose.Types.ObjectId() },
    sort: { version: -1 },
    expected: "item_1_version_-1",
  },
];

let assertions = 0;
for (const entry of checks) {
  const plan = await db
    .collection(entry.collection)
    .find(entry.query)
    .sort(entry.sort)
    .limit(20)
    .explain("executionStats");
  const winning = plan.queryPlanner.winningPlan;
  const indexName = JSON.stringify(winning).match(/"indexName":"([^"]+)"/)?.[1] ?? "COLLSCAN";
  assert.equal(indexName, entry.expected, `${entry.label}: used ${indexName}`);
  assertions += 1;
  console.log(`${entry.label}: ${indexName} (${plan.executionStats.nReturned} docs examined ${plan.executionStats.totalKeysExamined} keys)`);
}

const userIndexes = await db.collection("users").indexes();
assert.ok(userIndexes.some((index) => index.unique && index.key.email === 1), "unique email index missing");
assertions += 1;
console.log("users: unique email index present");

const vaultIndexes = await db.collection("vaults").indexes();
assert.ok(vaultIndexes.some((index) => index.unique && index.key.owner === 1 && index.key.name === 1), "unique vault name index missing");
assertions += 1;
console.log("vaults: unique owner+name index present");

const inviteIndexes = await db.collection("invites").indexes();
assert.ok(inviteIndexes.some((index) => index.unique && index.partialFilterExpression?.status === "pending"), "pending invite invariant missing");
assertions += 1;
console.log("invites: unique pending invite partial index present");

const count = await db.collection("items").countDocuments();
assert.ok(count >= 100, `seeded dataset too small: ${count}`);
assertions += 1;
console.log(`seed volume: ${count} items exercised`);

console.log(`SCALE ASSERTIONS: ${assertions}`);
await mongoose.disconnect();
