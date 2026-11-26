type Bytes = Uint8Array<ArrayBuffer>;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const PBKDF2_ITERATIONS = 210_000;
export const VAULT_KEY_BYTES = 32;
export const MAX_NOTE_CHARS = 20_000;
export const MAX_CIPHERTEXT_BYTES = 65_536;
export const VERIFIER_PLAINTEXT = "citadel-verifier-v1";
const HKDF_SALT = encoder.encode("citadel-key-wrap-v1");
const HKDF_INFO = encoder.encode("aes-gcm-vault-key");

export type Encrypted = { iv: string; ciphertext: string };

export type CryptoBundle = {
  salt: string;
  iterations: number;
  accountKeyIv: string;
  accountKeyEncrypted: string;
  privateKeyIv: string;
  privateKeyEncrypted: string;
  publicKey: string;
  verifierIv: string;
  verifierCiphertext: string;
};

export type ItemPayload = {
  title: string;
  fields: Record<string, string>;
};

export type GeneratorOptions = {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
};

const SYMBOLS = "!@#$%^&*()-_=+[]{};:,.?";
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";
const AMBIGUOUS = new Set(["O", "0", "I", "l", "1", "|", "`"]);

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromBase64(value: string): Bytes {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomBytes(length: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(new ArrayBuffer(length)));
}

export function isValidBase64(value: string): boolean {
  if (value.length === 0 || value.length % 4 !== 0) return false;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

async function deriveKek(
  password: string,
  salt: string,
  iterations: number,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: fromBase64(salt), iterations, hash: "SHA-256" },
    material,
    256,
  );
  return crypto.subtle.importKey(
    "raw",
    bits,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function importRawKey(
  bytes: Bytes,
  usages: KeyUsage[] = ["encrypt", "decrypt"],
): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM", length: 256 }, true, usages);
}

export async function aesEncrypt(
  key: CryptoKey,
  plaintext: Bytes,
): Promise<Encrypted> {
  const iv = randomBytes(12);
  const result = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(result)) };
}

export async function aesDecrypt(
  key: CryptoKey,
  iv: string,
  ciphertext: string,
): Promise<Bytes> {
  const result = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(iv) },
    key,
    fromBase64(ciphertext),
  );
  return new Uint8Array(result);
}

export async function createAccountCrypto(
  password: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<{ bundle: CryptoBundle; accountKey: CryptoKey; privateKey: CryptoKey }> {
  const salt = toBase64(randomBytes(16));
  const kek = await deriveKek(password, salt, iterations);
  const accountKeyBytes = randomBytes(32);
  const accountKeyEncrypted = await aesEncrypt(kek, accountKeyBytes);
  const accountKey = await importRawKey(accountKeyBytes);

  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const privateKeyBytes = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", pair.privateKey),
  );
  const privateKeyEncrypted = await aesEncrypt(accountKey, privateKeyBytes);
  const publicKey = toBase64(
    new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey)),
  );
  const verifier = await aesEncrypt(accountKey, encoder.encode(VERIFIER_PLAINTEXT));

  return {
    bundle: {
      salt,
      iterations,
      accountKeyIv: accountKeyEncrypted.iv,
      accountKeyEncrypted: accountKeyEncrypted.ciphertext,
      privateKeyIv: privateKeyEncrypted.iv,
      privateKeyEncrypted: privateKeyEncrypted.ciphertext,
      publicKey,
      verifierIv: verifier.iv,
      verifierCiphertext: verifier.ciphertext,
    },
    accountKey,
    privateKey: pair.privateKey,
  };
}

export async function unlockAccount(
  password: string,
  bundle: CryptoBundle,
): Promise<{ accountKey: CryptoKey; privateKey: CryptoKey }> {
  const kek = await deriveKek(password, bundle.salt, bundle.iterations);
  let accountKeyBytes: Bytes;
  try {
    accountKeyBytes = await aesDecrypt(
      kek,
      bundle.accountKeyIv,
      bundle.accountKeyEncrypted,
    );
  } catch {
    throw new Error("Wrong master password or damaged key material");
  }
  const accountKey = await importRawKey(accountKeyBytes);

  let verifier: string;
  try {
    verifier = decoder.decode(
      await aesDecrypt(accountKey, bundle.verifierIv, bundle.verifierCiphertext),
    );
  } catch {
    throw new Error("Wrong vault key");
  }
  if (verifier !== VERIFIER_PLAINTEXT) throw new Error("Wrong vault key");

  let privateKeyBytes: Bytes;
  try {
    privateKeyBytes = await aesDecrypt(
      accountKey,
      bundle.privateKeyIv,
      bundle.privateKeyEncrypted,
    );
  } catch {
    throw new Error("Wrong vault key or damaged private key");
  }
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    privateKeyBytes,
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  return { accountKey, privateKey };
}

export async function rotateAccountCrypto(
  newPassword: string,
  privateKey: CryptoKey,
  iterations = PBKDF2_ITERATIONS,
): Promise<{ bundle: CryptoBundle; accountKey: CryptoKey }> {
  const rotated = await createAccountCrypto(newPassword, iterations);
  const privateKeyBytes = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", privateKey),
  );
  const privateKeyEncrypted = await aesEncrypt(rotated.accountKey, privateKeyBytes);
  return {
    bundle: {
      ...rotated.bundle,
      privateKeyIv: privateKeyEncrypted.iv,
      privateKeyEncrypted: privateKeyEncrypted.ciphertext,
    },
    accountKey: rotated.accountKey,
  };
}

async function ecdhKey(
  privateKey: CryptoKey,
  publicKeyBase64: string,
): Promise<CryptoKey> {
  const publicKey = await crypto.subtle.importKey(
    "spki",
    fromBase64(publicKeyBase64),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const shared = await crypto.subtle.deriveBits(
    { name: "ECDH", public: publicKey },
    privateKey,
    256,
  );
  const material = await crypto.subtle.importKey("raw", shared, "HKDF", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: HKDF_SALT, info: HKDF_INFO },
    material,
    256,
  );
  return importRawKey(new Uint8Array(bits));
}

export async function wrapForAccount(
  accountKey: CryptoKey,
  keyBytes: Bytes,
): Promise<Encrypted> {
  return aesEncrypt(accountKey, keyBytes);
}

export async function unwrapForAccount(
  accountKey: CryptoKey,
  iv: string,
  ciphertext: string,
): Promise<Bytes> {
  return aesDecrypt(accountKey, iv, ciphertext);
}

export async function wrapForPublicKey(
  keyBytes: Bytes,
  recipientPublicKey: string,
): Promise<Encrypted & { ephemeralPublic: string }> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const sharedKey = await ecdhKey(pair.privateKey, recipientPublicKey);
  const encrypted = await aesEncrypt(sharedKey, keyBytes);
  const ephemeralPublic = toBase64(
    new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey)),
  );
  return {
    iv: encrypted.iv,
    ciphertext: encrypted.ciphertext,
    ephemeralPublic,
  };
}

export async function unwrapFromEphemeral(
  privateKey: CryptoKey,
  ephemeralPublic: string,
  iv: string,
  ciphertext: string,
): Promise<Bytes> {
  const sharedKey = await ecdhKey(privateKey, ephemeralPublic);
  return aesDecrypt(sharedKey, iv, ciphertext);
}

export async function generateVaultKey(): Promise<{
  key: CryptoKey;
  bytes: Bytes;
}> {
  const bytes = randomBytes(VAULT_KEY_BYTES);
  return { bytes, key: await importRawKey(bytes) };
}

export async function encryptPayload(
  key: CryptoKey,
  payload: ItemPayload,
): Promise<Encrypted> {
  const text = JSON.stringify(payload);
  if (text.length > MAX_NOTE_CHARS + 4096) {
    throw new Error("That note is too large to store");
  }
  return aesEncrypt(key, encoder.encode(text));
}

export async function decryptPayload(
  key: CryptoKey,
  iv: string,
  ciphertext: string,
): Promise<ItemPayload> {
  const text = decoder.decode(await aesDecrypt(key, iv, ciphertext));
  const parsed: unknown = JSON.parse(text);
  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof (parsed as ItemPayload).title !== "string" ||
    !((parsed as ItemPayload).fields instanceof Object)
  ) {
    throw new Error("Stored item is not readable");
  }
  return parsed as ItemPayload;
}

function indexOfBiasUpper(poolSize: number): number {
  const limit = Math.floor(256 / poolSize) * poolSize;
  const bytes = randomBytes(1);
  let value = bytes[0];
  while (value >= limit) value = randomBytes(1)[0];
  return value % poolSize;
}

function shuffle(values: string[]): string[] {
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = indexOfBiasUpper(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

export function generatePassword(options: GeneratorOptions): string {
  const length = Math.min(64, Math.max(8, Math.trunc(options.length)));
  const groups: string[] = [];
  if (options.lower) groups.push(LOWER);
  if (options.upper) groups.push(UPPER);
  if (options.digits) groups.push(DIGITS);
  if (options.symbols) groups.push(SYMBOLS);
  if (groups.length === 0) groups.push(LOWER);

  const pool = groups
    .join("")
    .split("")
    .filter((char) => !options.excludeAmbiguous || !AMBIGUOUS.has(char));
  const usablePool = pool.length > 0 ? pool : groups.join("").split("");

  const result: string[] = [];
  for (const group of groups) {
    const candidates = group
      .split("")
      .filter((char) => !options.excludeAmbiguous || !AMBIGUOUS.has(char));
    const source = candidates.length > 0 ? candidates : group.split("");
    result.push(source[indexOfBiasUpper(source.length)]);
  }
  while (result.length < length) {
    result.push(usablePool[indexOfBiasUpper(usablePool.length)]);
  }
  return shuffle(result.slice(0, length)).join("");
}

export function estimateStrength(password: string): {
  score: number;
  label: string;
  bits: number;
} {
  let poolSize = 0;
  if (/[a-z]/.test(password)) poolSize += 26;
  if (/[A-Z]/.test(password)) poolSize += 26;
  if (/[0-9]/.test(password)) poolSize += 10;
  if (/[^A-Za-z0-9]/.test(password)) poolSize += SYMBOLS.length;
  if (poolSize === 0) return { score: 0, label: "Empty", bits: 0 };

  let bits = password.length * Math.log2(poolSize);
  const unique = new Set(password).size;
  bits *= 0.6 + 0.4 * (unique / password.length);
  if (/(.)\1{2,}/.test(password)) bits -= 8;
  bits = Math.max(0, Math.round(bits));

  if (bits < 40) return { score: 1, label: "Weak", bits };
  if (bits < 60) return { score: 2, label: "Fair", bits };
  if (bits < 90) return { score: 3, label: "Strong", bits };
  return { score: 4, label: "Excellent", bits };
}

export const FIELD_LIMITS = {
  title: 120,
  short: 200,
  notes: MAX_NOTE_CHARS,
} as const;
