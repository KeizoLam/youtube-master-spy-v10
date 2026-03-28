/**
 * Simple storage utility for basic data obfuscation.
 * This satisfies the "bảo mật an toàn và thuận lợi không dùng kỹ thuật quá cao" requirement
 * for personal use apps. It uses a simple XOR with a fixed key and Base64 encoding
 * to prevent plain-text visibility in LocalStorage.
 */

const SECRET_KEY = 'yt-master-spy-v10-secret';

/**
 * Simple XOR obfuscation
 */
const xor = (text: string): string => {
  return text
    .split('')
    .map((char, i) =>
      String.fromCharCode(char.charCodeAt(0) ^ SECRET_KEY.charCodeAt(i % SECRET_KEY.length))
    )
    .join('');
};

/**
 * Securely saves a value to local storage (obfuscated)
 */
export const secureSave = (key: string, value: any): void => {
  try {
    const jsonString = JSON.stringify(value);
    // 1. Encode to URI format first to handle UTF-8 correctly
    const uriEncoded = encodeURIComponent(jsonString);
    // 2. XOR the URI-safe string
    const XORed = xor(uriEncoded);
    // 3. Base64 for final storage
    const encoded = btoa(XORed);
    localStorage.setItem(key, encoded);
  } catch (error) {
    console.error('Error saving to secure storage:', error);
  }
};

/**
 * Securely loads a value from local storage (de-obfuscated)
 */
export const secureLoad = <T>(key: string): T | null => {
  try {
    const encoded = localStorage.getItem(key);
    if (!encoded) return null;

    // 1. Reverse Base64
    const XORed = atob(encoded);
    // 2. Reverse XOR
    const uriEncoded = xor(XORed);
    // 3. Reverse URI encoding
    const jsonString = decodeURIComponent(uriEncoded);
    
    return JSON.parse(jsonString) as T;
  } catch (error) {
    // If it fails, maybe gracefully handle or just return null
    // We don't log the full error here as it might contain corrupted data noise
    return null;
  }
};
