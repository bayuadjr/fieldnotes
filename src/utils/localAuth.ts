import type { ResearcherProfile } from '../types/fieldnotes';

const PBKDF2_ITERATIONS = 100_000;
const KEY_LENGTH_BITS = 256;

// Local sandbox demo passphrase (replaces insecure 'password123')
export const DEMO_LOCAL_PASSPHRASE = 'fieldnotes-demo-2026';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Derives a PBKDF2-SHA256 hex digest using Web Crypto (`crypto.subtle`).
 */
export async function hashPassword(
  password: string,
  saltHex: string
): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const saltBytes = hexToBytes(saltHex);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    KEY_LENGTH_BITS
  );

  return bytesToHex(new Uint8Array(derivedBits));
}

export async function createHashedPasswordFields(password: string): Promise<{
  password_hash: string;
  password_salt: string;
  password: undefined;
}> {
  const password_salt = generateSaltHex();
  const password_hash = await hashPassword(password, password_salt);
  return {
    password_hash,
    password_salt,
    password: undefined,
  };
}

/**
 * Verifies a password against a ResearcherProfile.
 * Supports smooth migration of legacy plaintext passwords stored in older IndexedDB snapshots,
 * while never falling back to a hardcoded default password.
 */
export async function verifyPassword(
  inputPassword: string,
  profile: ResearcherProfile
): Promise<{ valid: boolean; needsMigration: boolean }> {
  if (!inputPassword) {
    return { valid: false, needsMigration: false };
  }

  if (profile.password_hash && profile.password_salt) {
    const computed = await hashPassword(inputPassword, profile.password_salt);
    return {
      valid: constantTimeEqual(computed, profile.password_hash),
      needsMigration: false,
    };
  }

  // Legacy plaintext migration path (only if an explicit legacy password existed)
  if (typeof profile.password === 'string' && profile.password.length > 0) {
    const valid = constantTimeEqual(inputPassword, profile.password);
    return { valid, needsMigration: valid };
  }

  return { valid: false, needsMigration: false };
}
