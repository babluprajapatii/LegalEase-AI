import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export interface EncryptedTextEnvelope {
  algorithm: 'aes-256-gcm';
  keyId: string;
  iv: string; // base64, 12 bytes (96-bit nonce)
  authTag: string; // base64, 16 bytes
  ciphertext: string; // base64
}

export interface TextEncryptionKeyring {
  primaryKeyId: string;
  primaryKey: Buffer;
  keysById: Map<string, Buffer>;
}

const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const HEX_KEY_REGEX = /^[0-9a-fA-F]{64}$/;
const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Parses a 32-byte AES-256 key encoded as 64-char hex or standard base64.
 * Never includes the raw key value in thrown error messages.
 */
export function parseEncryptionKey(rawKey: string | undefined): Buffer {
  const trimmed = (rawKey || '').trim();
  if (!trimmed) {
    throw new Error(
      'encryption_config_error: EXTRACTED_TEXT_ENCRYPTION_KEY is required in firestore_text_only mode',
    );
  }

  let keyBuf: Buffer;
  if (HEX_KEY_REGEX.test(trimmed)) {
    keyBuf = Buffer.from(trimmed, 'hex');
  } else if (trimmed.length % 4 === 0 && BASE64_REGEX.test(trimmed)) {
    keyBuf = Buffer.from(trimmed, 'base64');
  } else {
    throw new Error(
      'encryption_config_error: EXTRACTED_TEXT_ENCRYPTION_KEY must be a 32-byte hex or base64 key',
    );
  }

  if (keyBuf.length !== KEY_BYTES) {
    throw new Error(
      'encryption_config_error: EXTRACTED_TEXT_ENCRYPTION_KEY must decode to exactly 32 bytes',
    );
  }

  return keyBuf;
}

/**
 * Resolves the active encryption keyring (supporting zero-downtime key rotation
 * via EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS JSON map of { keyId: key }).
 */
export function resolveEncryptionKeyring(
  sourceEnv: Record<string, string | undefined> = process.env,
): TextEncryptionKeyring {
  const primaryKeyId = (sourceEnv.EXTRACTED_TEXT_ENCRYPTION_KEY_ID || 'v1').trim();
  if (!primaryKeyId || !/^[a-zA-Z0-9._-]{1,32}$/.test(primaryKeyId)) {
    throw new Error(
      'encryption_config_error: EXTRACTED_TEXT_ENCRYPTION_KEY_ID must be 1-32 safe characters',
    );
  }

  const primaryKey = parseEncryptionKey(sourceEnv.EXTRACTED_TEXT_ENCRYPTION_KEY);
  const keysById = new Map<string, Buffer>();
  keysById.set(primaryKeyId, primaryKey);

  const previousRaw = (sourceEnv.EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS || '').trim();
  if (previousRaw) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(previousRaw);
    } catch {
      throw new Error(
        'encryption_config_error: EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS must be valid JSON',
      );
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(
        'encryption_config_error: EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS must be a JSON object',
      );
    }
    for (const [id, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof val !== 'string' || !/^[a-zA-Z0-9._-]{1,32}$/.test(id)) {
        throw new Error(
          'encryption_config_error: Invalid entry in EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS',
        );
      }
      if (!keysById.has(id)) {
        keysById.set(id, parseEncryptionKey(val));
      }
    }
  }

  return { primaryKeyId, primaryKey, keysById };
}

/**
 * Builds deterministic Additional Authenticated Data (AAD) binding each
 * encrypted chunk to its exact owner, document, and chunk index.
 */
export function buildChunkAad(userId: string, documentId: string, chunkIndex: number): string {
  return `${userId}:${documentId}:${chunkIndex}`;
}

export function encryptTextChunk(
  plaintext: string,
  options: { key: Buffer; keyId: string; aad: string },
): EncryptedTextEnvelope {
  if (options.key.length !== KEY_BYTES) {
    throw new Error('encryption_config_error: Encryption key must be 32 bytes');
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', options.key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  cipher.setAAD(Buffer.from(options.aad, 'utf-8'));

  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    algorithm: 'aes-256-gcm',
    keyId: options.keyId,
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

export function decryptTextChunk(
  envelope: EncryptedTextEnvelope,
  options: { keyring: TextEncryptionKeyring; aad: string },
): string {
  if (!envelope || envelope.algorithm !== 'aes-256-gcm') {
    throw new Error('decryption_failed: Unsupported encryption algorithm');
  }

  const key = options.keyring.keysById.get(envelope.keyId);
  if (!key) {
    throw new Error(`decryption_failed: Unknown encryption key ID "${envelope.keyId}"`);
  }

  const iv = Buffer.from(envelope.iv, 'base64');
  const authTag = Buffer.from(envelope.authTag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');

  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) {
    throw new Error('decryption_failed: Invalid IV or authentication tag length');
  }

  const decipher = createDecipheriv('aes-256-gcm', key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  decipher.setAAD(Buffer.from(options.aad, 'utf-8'));
  decipher.setAuthTag(authTag);

  try {
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString('utf-8');
  } catch {
    throw new Error('decryption_failed: Encrypted text authentication check failed');
  }
}
