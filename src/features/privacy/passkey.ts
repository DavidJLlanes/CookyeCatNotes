/**
 * Device-owner check with the platform authenticator (Face ID, Touch ID,
 * fingerprint, Windows Hello) through WebAuthn. A credential is created
 * once per device; afterwards each unlock asks the OS to verify the user.
 *
 * This is a privacy curtain on this device (like a locked notes folder),
 * not encryption: the note data itself is unchanged in local storage.
 */
const b64url = {
  encode(buf: ArrayBuffer): string {
    return btoa(String.fromCharCode(...new Uint8Array(buf)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  },
  decode(s: string): Uint8Array<ArrayBuffer> {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  },
};

const challenge = (): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(32));

export async function platformAuthAvailable(): Promise<boolean> {
  try {
    return (
      typeof PublicKeyCredential !== 'undefined' &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch {
    return false;
  }
}

/** Creates the device credential (the OS verifies the user while doing so). Returns its id. */
export async function registerPasskey(displayName: string): Promise<string> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: challenge(),
      rp: { name: 'CookyeCat Notes', id: window.location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'cookyecat-notes', displayName },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('cancelled');
  return b64url.encode(cred.rawId);
}

/** Asks the OS to verify the user with the device credential. */
export async function verifyPasskey(id: string): Promise<boolean> {
  try {
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: challenge(),
        rpId: window.location.hostname,
        allowCredentials: [{ type: 'public-key', id: b64url.decode(id) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    return res !== null;
  } catch {
    return false;
  }
}
