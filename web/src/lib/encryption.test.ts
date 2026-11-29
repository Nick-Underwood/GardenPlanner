import { describe, it, expect } from 'vitest';
import { encryptJSON, decryptJSON, isEncrypted } from './encryption.js';

describe('encryption (AES-GCM)', () => {
  const sample = { plants: [{ id: 1, name: 'Tomato' }], note: 'SHTF backup' };

  it('round-trips a JSON value with the correct passphrase', async () => {
    const env = await encryptJSON(sample, 'correct horse battery staple');
    expect(isEncrypted(env)).toBe(true);
    const back = await decryptJSON(env, 'correct horse battery staple');
    expect(back).toEqual(sample);
  });

  it('fails to decrypt with the wrong passphrase', async () => {
    const env = await encryptJSON(sample, 'right');
    await expect(decryptJSON(env, 'wrong')).rejects.toThrow();
  });

  it('produces a different ciphertext each time (random IV/salt)', async () => {
    const a = await encryptJSON(sample, 'p');
    const b = await encryptJSON(sample, 'p');
    expect(a.data).not.toBe(b.data);
    expect(a.iv).not.toBe(b.iv);
  });
});
