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
    const XORed = xor(jsonString);
    const encoded = btoa(unescape(encodeURIComponent(XORed)));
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

    const XORed = decodeURIComponent(escape(atob(encoded)));
    const jsonString = xor(XORed);
    return JSON.parse(jsonString) as T;
  } catch (error) {
    console.error('Error loading from secure storage:', error);
    return null;
  }
};
