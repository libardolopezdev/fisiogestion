import CryptoJS from "crypto-js";

const KEY_STORAGE = "fg_clave_cifrado";

/** Local AES key. Created on first use; needed to read restored backups. */
export function getKey(): string {
  let k = localStorage.getItem(KEY_STORAGE);
  if (!k) {
    k = CryptoJS.lib.WordArray.random(32).toString();
    localStorage.setItem(KEY_STORAGE, k);
  }
  return k;
}
export function setKey(k: string) {
  localStorage.setItem(KEY_STORAGE, k);
}

export function encryptWith(obj: unknown, key: string) {
  return CryptoJS.AES.encrypt(JSON.stringify(obj), key).toString();
}
export function decryptWith<T>(cipher: string, key: string): T {
  const txt = CryptoJS.AES.decrypt(cipher, key).toString(CryptoJS.enc.Utf8);
  if (!txt) throw new Error("No se pudo descifrar: clave incorrecta");
  return JSON.parse(txt) as T;
}
export const encrypt = (obj: unknown) => encryptWith(obj, getKey());
export const decrypt = <T,>(c: string) => decryptWith<T>(c, getKey());
