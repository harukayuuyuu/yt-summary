// 暗号化の部品のテスト。パスワードもデータもテスト専用のもの（本物ではない）。
import { deriveKey, encrypt, decrypt, newSalt } from '../docs/crypto.js';

// ブラウザで鍵をかけたデータ。Node.js でも開けることを確かめる。
const FROM_BROWSER = {"v":1,"iterations":600000,"salt":"C0OPXbt6I/lrs5gVguOixQ==","iv":"82qCq9M4gtXJTROA","data":"Z/sXbPBzIlKPwfKosKrDY/iYcxYij3aT7h7fJwO6i7SbIdzrXxgIi8uPm1WB0xNCITxsEW2WgIVtSKBfYEncBhjM"};

let bad = 0;
const check = (name, ok) => { console.log(ok ? 'OK' : 'NG', name); if (!ok) bad++; };
const fails = async (promise) => { try { await promise; return false; } catch { return true; } };

const browserKey = await deriveKey('test-only-password-1', FROM_BROWSER.salt, FROM_BROWSER.iterations);
check('ブラウザで鍵をかけたデータが開く',
  (await decrypt(FROM_BROWSER, browserKey)).message === 'ブラウザで鍵をかけました');

const salt = newSalt();
const key = await deriveKey('test-only-password-1', salt);
const value = { title: '日本語と絵文字🎬', long: 'あ'.repeat(300000) };
const box = await encrypt(value, key, salt);
check('かけた鍵で開く', JSON.stringify(await decrypt(box, key)) === JSON.stringify(value));
check('違うパスワードでは開かない',
  await fails(decrypt(box, await deriveKey('test-only-password-2', salt))));
console.log('Node.js', process.version);
if (bad) process.exitCode = 1;
