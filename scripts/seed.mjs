import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import {
  createAccountCrypto,
  wrapForAccount,
  wrapForPublicKey,
  generateVaultKey,
  encryptPayload,
  PBKDF2_ITERATIONS,
} from "../lib/crypto/core.ts";

const URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/onepassword_ref";
const SEED_ITERATIONS = 120_000;

const userSchema = new mongoose.Schema(
  {
    name: String,
    email: { type: String, unique: true, lowercase: true },
    password: { type: String, select: false },
    keyMaterial: {
      salt: String,
      iterations: Number,
      accountKeyIv: String,
      accountKeyEncrypted: String,
      privateKeyIv: String,
      privateKeyEncrypted: String,
      publicKey: String,
      verifierIv: String,
      verifierCiphertext: String,
    },
    emergencyContact: {
      userId: mongoose.Schema.Types.ObjectId,
      iv: String,
      wrappedKey: String,
      ephemeralPublic: String,
      createdAt: Date,
    },
  },
  { timestamps: true },
);

const vaultSchema = new mongoose.Schema(
  {
    owner: mongoose.Schema.Types.ObjectId,
    name: String,
    members: [{ user: mongoose.Schema.Types.ObjectId, role: String, addedAt: Date }],
    keyWraps: [{ user: mongoose.Schema.Types.ObjectId, iv: String, ciphertext: String }],
  },
  { timestamps: true },
);
vaultSchema.index({ owner: 1, name: 1 }, { unique: true });
vaultSchema.index({ "members.user": 1, updatedAt: -1, _id: -1 });
vaultSchema.index({ "members.user": 1, _id: -1 });
vaultSchema.index({ owner: 1, createdAt: -1, _id: -1 });
vaultSchema.index({ owner: 1, _id: -1 });

const itemSchema = new mongoose.Schema(
  {
    vault: mongoose.Schema.Types.ObjectId,
    type: String,
    iv: String,
    ciphertext: String,
    version: Number,
    author: mongoose.Schema.Types.ObjectId,
  },
  { timestamps: true },
);
itemSchema.index({ vault: 1, updatedAt: -1, _id: -1 });
itemSchema.index({ vault: 1, _id: -1 });
itemSchema.index({ vault: 1, type: 1, updatedAt: -1, _id: -1 });
itemSchema.index({ vault: 1, type: 1, _id: -1 });
itemSchema.index({ author: 1, createdAt: -1, _id: -1 });

const versionSchema = new mongoose.Schema(
  {
    item: mongoose.Schema.Types.ObjectId,
    vault: mongoose.Schema.Types.ObjectId,
    version: Number,
    iv: String,
    ciphertext: String,
    changedBy: mongoose.Schema.Types.ObjectId,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
versionSchema.index({ item: 1, version: -1 }, { unique: true });
versionSchema.index({ vault: 1, createdAt: -1 });

const inviteSchema = new mongoose.Schema(
  {
    vault: mongoose.Schema.Types.ObjectId,
    recipient: mongoose.Schema.Types.ObjectId,
    invitedBy: mongoose.Schema.Types.ObjectId,
    role: String,
    status: String,
    iv: String,
    wrappedKey: String,
    ephemeralPublic: String,
  },
  { timestamps: true },
);
inviteSchema.index({ recipient: 1, status: 1, createdAt: -1, _id: -1 });
inviteSchema.index({ vault: 1, status: 1, createdAt: -1, _id: -1 });
inviteSchema.index(
  { vault: 1, recipient: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);

const auditSchema = new mongoose.Schema(
  {
    actor: mongoose.Schema.Types.ObjectId,
    action: String,
    vault: mongoose.Schema.Types.ObjectId,
    item: mongoose.Schema.Types.ObjectId,
    meta: mongoose.Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditSchema.index({ createdAt: -1, _id: -1 });
auditSchema.index({ vault: 1, createdAt: -1, _id: -1 });
auditSchema.index({ actor: 1, createdAt: -1, _id: -1 });

const emergencySchema = new mongoose.Schema(
  {
    owner: mongoose.Schema.Types.ObjectId,
    contact: mongoose.Schema.Types.ObjectId,
    status: String,
    holdUntil: Date,
  },
  { timestamps: true },
);
emergencySchema.index({ owner: 1, status: 1, createdAt: -1, _id: -1 });
emergencySchema.index({ contact: 1, status: 1, createdAt: -1, _id: -1 });
emergencySchema.index(
  { owner: 1, contact: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);

const User = mongoose.model("User", userSchema);
const Vault = mongoose.model("Vault", vaultSchema);
const Item = mongoose.model("Item", itemSchema);
const ItemVersion = mongoose.model("ItemVersion", versionSchema);
const Invite = mongoose.model("Invite", inviteSchema);
const AuditEvent = mongoose.model("AuditEvent", auditSchema);
const EmergencyRequest = mongoose.model("EmergencyRequest", emergencySchema);

const people = [
  { name: "Alex Morgan", email: "alex@example.com", note: "Security engineering lead" },
  { name: "Priya Sharma", email: "priya@example.com", note: "Product designer" },
  { name: "Marcus Lee", email: "marcus@example.com", note: "Data engineer" },
  { name: "Sofia Reyes", email: "sofia@example.com", note: "Finance operations manager" },
  { name: "Daniel Okafor", email: "daniel@example.com", note: "IT administrator" },
  { name: "Mei Chen", email: "mei@example.com", note: "Customer support lead" },
];

const loginSites = [
  ["GitHub", "github.com", "code"],
  ["Figma", "figma.com", "design"],
  ["AWS Console", "console.aws.amazon.com", "infra"],
  ["Gmail", "mail.google.com", "mail"],
  ["Notion", "notion.so", "docs"],
  ["Slack", "app.slack.com", "chat"],
  ["Linear", "linear.app", "planning"],
  ["Vercel", "vercel.com", "deploy"],
  ["Cloudflare", "dash.cloudflare.com", "dns"],
  ["Dropbox", "dropbox.com", "files"],
  ["Stripe Dashboard", "dashboard.stripe.com", "billing"],
  ["Jira", "atlassian.net", "tickets"],
  ["Zoom", "zoom.us", "meetings"],
  ["Adobe Creative Cloud", "creative.adobe.com", "design"],
  ["PagerDuty", "pagerduty.com", "oncall"],
];

const noteTitles = [
  "Recovery codes",
  "Wi-Fi guest credentials",
  "Server rack labels",
  "Office door codes",
  "Travel checklist",
];

const cardTitles = ["Team card", "Travel card", "Software subscription card"];

function fakePassword(seed, index) {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789!@#$";
  let value = "";
  let state = seed * 7919 + index * 104729;
  for (let i = 0; i < 18; i += 1) {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    value += alphabet[state % alphabet.length];
  }
  return value;
}

async function buildPayloads(vaultName, person, index) {
  const name = person.name.toLowerCase().split(" ")[0];
  const payloads = [];

  for (let i = 0; i < 8; i += 1) {
    const [title, url, category] = loginSites[(index * 5 + i) % loginSites.length];
    payloads.push({
      type: "login",
      payload: {
        title,
        fields: {
          username: `${name}.${category}@example.test`,
          password: fakePassword(index + 1, i),
          url: `https://${url}`,
          notes: `Shared account used by the ${vaultName} team. Rotate every 90 days.`,
        },
      },
    });
  }
  for (let i = 0; i < 4; i += 1) {
    payloads.push({
      type: "note",
      payload: {
        title: noteTitles[(index + i) % noteTitles.length],
        fields: {
          notes:
            `Internal reference for ${vaultName}. Stored by ${person.name}. ` +
            "Keep this note inside the vault; do not paste it into tickets or chat.",
        },
      },
    });
  }
  for (let i = 0; i < 3; i += 1) {
    payloads.push({
      type: "card",
      payload: {
        title: cardTitles[i],
        fields: {
          cardholder: person.name,
          number: "4242 4242 4242 4242",
          expiry: "09/29",
          cvv: "123",
          notes: `Test card for ${vaultName} subscriptions. Not a real payment card.`,
        },
      },
    });
  }
  return payloads;
}

async function main() {
  await mongoose.connect(URI);
  if (mongoose.connection.name !== "onepassword_ref") {
    throw new Error(`Refusing to seed unexpected database: ${mongoose.connection.name}`);
  }

  await Promise.all([
    User.createIndexes(),
    Vault.createIndexes(),
    Item.createIndexes(),
    ItemVersion.createIndexes(),
    Invite.createIndexes(),
    AuditEvent.createIndexes(),
    EmergencyRequest.createIndexes(),
  ]);

  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.createIndexes(),
    Vault.createIndexes(),
    Item.createIndexes(),
    ItemVersion.createIndexes(),
    Invite.createIndexes(),
    AuditEvent.createIndexes(),
    EmergencyRequest.createIndexes(),
  ]);

  const password = await bcrypt.hash("password123", 12);
  const accounts = [];
  for (let i = 0; i < people.length; i += 1) {
    const person = people[i];
    const accountCrypto = await createAccountCrypto("password123", SEED_ITERATIONS);
    const user = await User.create({
      name: person.name,
      email: person.email,
      password,
      keyMaterial: accountCrypto.bundle,
    });
    accounts.push({ ...person, doc: user, ...accountCrypto });
  }

  const vaultSpecs = accounts.map((account) => ({
    name: "Personal",
    owner: account,
    members: [{ user: account, role: "owner" }],
  }));
  vaultSpecs.push({
    name: "Engineering Team",
    owner: accounts[0],
    members: [
      { user: accounts[0], role: "owner" },
      { user: accounts[1], role: "editor" },
      { user: accounts[2], role: "viewer" },
    ],
  });
  vaultSpecs.push({
    name: "Finance & Ops",
    owner: accounts[3],
    members: [
      { user: accounts[3], role: "owner" },
      { user: accounts[4], role: "editor" },
      { user: accounts[0], role: "viewer" },
    ],
  });

  const vaults = [];
  const items = [];
  const versions = [];
  for (let v = 0; v < vaultSpecs.length; v += 1) {
    const spec = vaultSpecs[v];
    const { bytes, key } = await generateVaultKey();
    const keyWraps = [];
    for (const member of spec.members) {
      const wrap = await wrapForAccount(member.user.accountKey, bytes);
      keyWraps.push({
        user: member.user.doc._id,
        iv: wrap.iv,
        ciphertext: wrap.ciphertext,
      });
    }
    const vault = await Vault.create({
      owner: spec.owner.doc._id,
      name: spec.name,
      members: spec.members.map((member) => ({
        user: member.user.doc._id,
        role: member.role,
      })),
      keyWraps,
    });
    vaults.push({ doc: vault, keyBytes: bytes, key });

    const payloads = await buildPayloads(spec.name, spec.owner, v);
    for (let i = 0; i < payloads.length; i += 1) {
      const entry = payloads[i];
      const encrypted = await encryptPayload(key, entry.payload);
      const item = await Item.create({
        vault: vault._id,
        type: entry.type,
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
        version: 1,
        author: spec.owner.doc._id,
      });
      items.push(item);

      if (v % 3 === 0 && i % 5 === 0) {
        const older = await encryptPayload(key, {
          title: entry.payload.title,
          fields: { ...entry.payload.fields, notes: "Previous revision, superseded." },
        });
        await ItemVersion.create({
          item: item._id,
          vault: vault._id,
          version: 1,
          iv: older.iv,
          ciphertext: older.ciphertext,
          changedBy: spec.owner.doc._id,
        });
        await Item.updateOne({ _id: item._id }, { $set: { version: 2 } });
        item.version = 2;
        versions.push(1);
      }
    }
  }

  const [alex, priya, marcus, sofia, daniel, mei] = accounts;
  const engineering = vaults[6].doc;
  const finance = vaults[7].doc;

  const escrow = await wrapForPublicKey(
    new Uint8Array(await crypto.subtle.exportKey("raw", alex.accountKey)),
    priya.bundle.publicKey,
  );
  await User.updateOne(
    { _id: alex.doc._id },
    {
      $set: {
        emergencyContact: {
          userId: priya.doc._id,
          iv: escrow.iv,
          wrappedKey: escrow.ciphertext,
          ephemeralPublic: escrow.ephemeralPublic,
          createdAt: new Date(),
        },
      },
    },
  );

  const danielEscrow = await wrapForPublicKey(
    new Uint8Array(await crypto.subtle.exportKey("raw", daniel.accountKey)),
    mei.bundle.publicKey,
  );
  await User.updateOne(
    { _id: daniel.doc._id },
    {
      $set: {
        emergencyContact: {
          userId: mei.doc._id,
          iv: danielEscrow.iv,
          wrappedKey: danielEscrow.ciphertext,
          ephemeralPublic: danielEscrow.ephemeralPublic,
          createdAt: new Date(),
        },
      },
    },
  );

  const engineeringWrap = await wrapForPublicKey(
    vaults[6].keyBytes,
    mei.bundle.publicKey,
  );
  await Invite.create({
    vault: engineering._id,
    recipient: mei.doc._id,
    invitedBy: alex.doc._id,
    role: "viewer",
    status: "pending",
    iv: engineeringWrap.iv,
    wrappedKey: engineeringWrap.ciphertext,
    ephemeralPublic: engineeringWrap.ephemeralPublic,
  });

  const financeWrap = await wrapForPublicKey(vaults[7].keyBytes, marcus.bundle.publicKey);
  await Invite.create({
    vault: finance._id,
    recipient: marcus.doc._id,
    invitedBy: sofia.doc._id,
    role: "viewer",
    status: "revoked",
    iv: financeWrap.iv,
    wrappedKey: financeWrap.ciphertext,
    ephemeralPublic: financeWrap.ephemeralPublic,
  });

  await EmergencyRequest.create({
    owner: daniel.doc._id,
    contact: mei.doc._id,
    status: "available",
    holdUntil: new Date(Date.now() - 60_000),
  });

  const actions = [
    "auth.login",
    "vault.created",
    "item.created",
    "item.updated",
    "item.deleted",
    "vault.shared",
    "item.restored",
    "emergency.requested",
  ];
  const auditDocs = [];
  for (let i = 0; i < 208; i += 1) {
    const person = accounts[i % accounts.length];
    const vault = vaults[i % vaults.length].doc;
    const action = actions[i % actions.length];
    const meta = action === "vault.shared" ? { role: "viewer" } : { itemType: "login" };
    auditDocs.push({
      actor: person.doc._id,
      action,
      vault: vault._id,
      meta,
      createdAt: new Date(Date.now() - i * 37 * 60_000),
    });
  }
  await AuditEvent.insertMany(auditDocs);

  console.log(
    `Seeded ${accounts.length} users, ${vaults.length} vaults, ${items.length} items, ` +
      `${versions.length} prior versions, ${auditDocs.length} audit events, 2 invites, 1 emergency request.`,
  );
  console.log(`KDF iterations: ${SEED_ITERATIONS} (registration UI uses ${PBKDF2_ITERATIONS}).`);
  console.log("Demo login: alex@example.com / password123 (same password for all six accounts).");
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
