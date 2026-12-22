import { KEYCHAIN_USER } from "@internal/intrCmnTypes";
import { fromPromiseErr, newAppErr, Result } from "@internal/golog";

// Browser has no OS keychain: the "keychain" simply lives in localStorage.
const storageKey = (service: string) => `keychain:${KEYCHAIN_USER}:${service}`;

export async function setKeychainObject(
  service: string,
  password: string,
): Promise<Result<void>> {
  return await fromPromiseErr(
    Promise.resolve().then(() => {
      localStorage.setItem(storageKey(service), password);
    }),
    newAppErr("KyChainFailedToSetObj", "keychain: failed to set Object"),
  );
}

export async function getKeychainObject(
  service: string,
): Promise<Result<string | null>> {
  return await fromPromiseErr(
    Promise.resolve(localStorage.getItem(storageKey(service))),
    newAppErr("KyChainFailedToGetObj", "keychain: failed to get Object"),
  );
}

export async function deleteKeychainObject(
  service: string,
): Promise<Result<void>> {
  return await fromPromiseErr(
    Promise.resolve().then(() => {
      localStorage.removeItem(storageKey(service));
    }),
    newAppErr("KyChainFailedToDelObj", "keychain: failed to delete Object"),
  );
}
