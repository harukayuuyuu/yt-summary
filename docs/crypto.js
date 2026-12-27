// データに鍵をかける・開ける部品。
// ブラウザ（ページ）と GitHub Actions（Node.js）の両方が、この同じファイルを使う。
// 方式：パスワード → PBKDF2-SHA256 で鍵を作る → AES-256-GCM で暗号化

export const ITERATIONS = 600000;

const toB64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
};
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export const newSalt = () => toB64(crypto.getRandomValues(new Uint8Array(16)));

// パスワードから鍵を作る。戻り値は base64 の文字列。
export async function deriveKey(password, salt, iterations = ITERATIONS) {
  const base = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(salt), iterations }, base, 256);
  return toB64(new Uint8Array(bits));
}

const aesKey = (key, usage) =>
  crypto.subtle.importKey('raw', fromB64(key), 'AES-GCM', false, [usage]);

// salt は毎回同じものを使い続ける（変えると、端末が覚えた鍵が使えなくなる）。
// iv は暗号化のたびに必ず新しくする。
export async function encrypt(value, key, salt, iterations = ITERATIONS) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, await aesKey(key, 'encrypt'),
    new TextEncoder().encode(JSON.stringify(value)));
  return { v: 1, iterations, salt, iv: toB64(iv), data: toB64(new Uint8Array(data)) };
}

// 鍵が違う、またはデータが壊れていると、エラーになる。
export async function decrypt(box, key) {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(box.iv) }, await aesKey(key, 'decrypt'), fromB64(box.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
