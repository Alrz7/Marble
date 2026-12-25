import { User } from "@internal/intrCmnTypes";
import { getUserByMasterKey, getUserByWrappingKey } from "@db/dbUsers.ts";
import { GetMasterKeyFromMasterString, GetWrappingKey } from "@enc/encMain.ts";
import { err, ok, Result } from "@internal/golog";
import { getUserSaltArray } from "@db/dbAuthHelpers";

export async function loadConfigWithPassphrase(
  user_id: number,
  passPhrase: string,
): Promise<Result<User | null>> {
  const wrappingKey = await GetWrappingKey(passPhrase);
  if (!wrappingKey.ok) {
    return err(wrappingKey.error);
  }
  const currentUser = await getUserByWrappingKey(wrappingKey.value, user_id);
  if (!currentUser.ok) {
    return err(currentUser.error);
  }
  return ok(currentUser.value);
}

export async function loadConfigByMasterPhrase(
  user_id: number,
  masterPassPhrase: string,
): Promise<Result<User | null>> {
  const master_salt = await getUserSaltArray(user_id, null);
  if (!master_salt.ok) return err(master_salt.error);

  const master = await GetMasterKeyFromMasterString(
    masterPassPhrase,
    master_salt.value,
  );
  if (!master.ok) {
    return err(master.error);
  }

  const currentUser = await getUserByMasterKey(
    master.value.localKey,
    user_id,
    null,
  );
  if (!currentUser.ok) {
    return err(currentUser.error);
  }

  return ok(currentUser.value);
}
