export const ENCRYPTION_VERSION = 1;
export const PBKDF2_ITERATIONS = 600000;
export const LINK_KEY = /^[A-Za-z0-9_-]{22}$/;

export function isEncryptedProfile(profile) {
  return profile?.version === ENCRYPTION_VERSION;
}

export function validateEncryptedProfile(profile) {
  if (
    !profile ||
    typeof profile !== "object" ||
    Array.isArray(profile) ||
    Object.keys(profile).length !== 4 ||
    !isEncryptedProfile(profile) ||
    typeof profile.salt !== "string" ||
    !LINK_KEY.test(profile.salt) ||
    typeof profile.iv !== "string" ||
    !/^[A-Za-z0-9_-]{16}$/.test(profile.iv) ||
    typeof profile.ciphertext !== "string" ||
    profile.ciphertext.length < 22 ||
    profile.ciphertext.length > 87403 ||
    !/^[A-Za-z0-9_-]+$/.test(profile.ciphertext)
  ) {
    throw new Error("A supported encrypted profile is required.");
  }
  return profile;
}
