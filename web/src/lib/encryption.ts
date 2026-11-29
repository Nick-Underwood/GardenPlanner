// Optional AES-GCM encryption of local data using the Web Crypto API.
// SHTF: protects sensitive garden data at rest in IndexedDB / exported files.
// Zero dependencies — uses SubtleCrypto, available in all modern browsers.

const enc = new TextEncoder();
const dec = new TextDecoder();

// Derive a 256-bit key from a user passphrase via PBKDF2.
async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase) as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-GCM';
  salt: string; // base64
  iv: string; // base64
  data: string; // base64 ciphertext
}

/** Encrypt a JSON-serializable value. Returns an envelope safe to store/export. */
export async function encryptJSON(value: unknown, passphrase: string): Promise<EncryptedEnvelope> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const plaintext = enc.encode(JSON.stringify(value));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    v: 1,
    alg: 'AES-GCM',
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(cipher)),
  };
}

/** Decrypt an envelope produced by encryptJSON. Throws on wrong passphrase. */
export async function decryptJSON<T = unknown>(env: EncryptedEnvelope, passphrase: string): Promise<T> {
  if (env.alg !== 'AES-GCM') throw new Error('Unsupported encryption algorithm');
  const salt = fromBase64(env.salt);
  const iv = fromBase64(env.iv);
  const key = await deriveKey(passphrase, salt);
  const cipher = fromBase64(env.data);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, cipher as BufferSource);
  return JSON.parse(dec.decode(plain)) as T;
}

export function isEncrypted(value: unknown): value is EncryptedEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<string, unknown>).alg === 'AES-GCM' &&
    typeof (value as Record<string, unknown>).data === 'string'
  );
}
