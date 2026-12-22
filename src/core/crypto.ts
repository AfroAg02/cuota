/**
 * Cifrado de la sincronización. No hay TLS ni certificados (no se monta ningún servidor), así que cada mensaje
 * viaja cifrado y autenticado con AES-256-GCM:
 *   · al vincular, con una clave derivada del código de 16 caracteres que muestra el PC (80 bits);
 *   · después, con un secreto de 256 bits propio de cada dispositivo.
 * Los datos autenticados adicionales (AAD) atan cada mensaje a su propósito, al dispositivo y, en la respuesta,
 * a la petición concreta: no se puede reutilizar una respuesta en otra petición ni un mensaje en otro contexto.
 */
const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  return a;
}

export async function deriveKey(secret: Uint8Array, info: string): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('cuota-v1'), info: enc.encode(info) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function seal(key: CryptoKey, obj: unknown, aad: string): Promise<string> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: enc.encode(aad) as BufferSource }, key, enc.encode(JSON.stringify(obj)) as BufferSource),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return b64(out);
}

/** Lanza si el mensaje fue alterado, viene de otra clave o de otro contexto. */
export async function open<T>(key: CryptoKey, sealed: string, aad: string): Promise<T> {
  const all = unb64(sealed);
  if (all.length < 28) throw new Error('mensaje demasiado corto');
  const pt = await subtle().decrypt(
    { name: 'AES-GCM', iv: all.slice(0, 12) as BufferSource, additionalData: enc.encode(aad) as BufferSource },
    key,
    all.slice(12) as BufferSource,
  );
  return JSON.parse(dec.decode(pt)) as T;
}

// ───────── Código de vinculación ─────────
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: sin I, L, O ni U
export const CODE_LEN = 16;

export function generateCode(): string {
  const bytes = randomBytes(CODE_LEN);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % 32]; // 256 es múltiplo de 32: sin sesgo
  return out;
}

export const formatCode = (code: string): string => code.replace(/(.{4})(?=.)/g, '$1-');

/** Lee lo que escribe una persona ("abcd efgh…", con o sin guiones). Devuelve null si no es un código. */
export function parseCode(input: string): string | null {
  const s = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return s.length === CODE_LEN && [...s].every((c) => ALPHABET.includes(c)) ? s : null;
}

export const pairKey = (code: string) => deriveKey(enc.encode(code), 'pair');
export const deviceKey = (secretB64: string) => deriveKey(unb64(secretB64), 'sync');

export const aadPair = () => 'cuota|1|pair';
export const aadPairRes = (deviceId: string) => `cuota|1|pair-r|${deviceId}`;
export const aadSync = (deviceId: string) => `cuota|1|sync|${deviceId}`;
export const aadSyncRes = (deviceId: string, nonce: string) => `cuota|1|sync-r|${deviceId}|${nonce}`;
