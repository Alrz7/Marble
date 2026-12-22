import { AuthMethod, TknScope, TknType, Token } from "@internal/intrCmnTypes";
import { db } from "./dbCore";
import { blobFromDb } from "@internal/intrHelperfuncs";
import {
  commonErrors,
  err,
  errEdtMessage,
  fromPromiseAllErr,
  fromPromiseErr,
  ok,
  Result,
} from "@internal/golog";
import {
  decryptDataFromDb,
  encryptData,
  encryptMasterKey,
} from "@enc/encMaster";

export async function getUserSaltArray(
  id: number | null,
  display_id: ArrayBuffer | null,
) {
  if (!db) return err(commonErrors.dbNotConnected);
  let selectBy: string;
  let targetVal: number | ArrayBuffer;

  if (id !== null) {
    selectBy = "id";
    targetVal = id;
  } else if (display_id !== null) {
    selectBy = "hmac_display_id";
    targetVal = display_id;
  } else {
    return err(
      errEdtMessage(
        commonErrors.unexpectedInput,
        "error while geting user from db: either id or display_id is expected",
      ),
    );
  }
  const res = await fromPromiseErr(
    db.select<{ master_salt: number[] }[]>(
      `SELECT master_salt FROM users WHERE ${selectBy} = $1`,
      [targetVal],
    ),
    errEdtMessage(
      commonErrors.dbfailedToGetData,
      "err while fetching user from db",
    ),
  );
  if (!res.ok) return err(res.error);

  if (res.value.length === 0 || !res.value[0]) {
    return err(commonErrors.noRecordFound);
  }
  return blobFromDb(res.value[0].master_salt);
}

export async function updateUserAuthMethod(user_id: number, newMethod: string) {
  if (!db) return err(commonErrors.dbNotConnected);
  const res = await fromPromiseErr(
    db.execute(`UPDATE users SET auth_method = $2 WHERE id = $1`, [
      user_id,
      newMethod,
    ]),
    commonErrors.dbfailedToInsertData,
  );
  if (!res.ok) return err(res.error);
  return ok(undefined);
}

export async function updateEncryptedMasterKey(
  user_id: number,
  masterKey: CryptoKey,
  wrappingKey: CryptoKey,
) {
  if (!db) return err(commonErrors.dbNotConnected);
  const encrypted = await encryptMasterKey(masterKey, wrappingKey);
  if (!encrypted.ok) return err(encrypted.error);

  const res = await fromPromiseErr(
    db.execute(`UPDATE users SET encrypted_master_key = $2 WHERE id = $1`, [
      user_id,
      encrypted.value,
    ]),
    commonErrors.dbfailedToInsertData,
  );
  if (!res.ok) return err(res.error);
  return ok(undefined);
}

export async function GetUserAuthMethod(
  id: number,
): Promise<Result<AuthMethod>> {
  if (!db) return err(commonErrors.dbNotConnected);
  const res = await fromPromiseErr(
    db.select<
      {
        auth_method: string;
      }[]
    >(`SELECT auth_method FROM users WHERE id = $1`, [id]),
    errEdtMessage(
      commonErrors.dbfailedToGetData,
      "err while fetching user from db",
    ),
  );
  if (!res.ok) return err(res.error);

  if (res.value.length === 0 || !res.value[0]) {
    return err(commonErrors.noRecordFound);
  }
  return ok(res.value[0].auth_method as AuthMethod);
}

export async function setUserTokens(
  id: number,
  masterKey: CryptoKey,
  token: Token,
) {
  if (!db) return err(commonErrors.dbNotConnected);

  const lst = [
    encryptData(token.plainText, masterKey),
    encryptData(token.expiry, masterKey),
  ];
  const encrypted = await fromPromiseAllErr(
    lst,
    errEdtMessage(
      commonErrors.encryptionFailed,
      "err while encrypting user's Token",
    ),
  );
  if (!encrypted.ok) return err(encrypted.error);

  const query = `INSERT OR REPLACE INTO tokens (user_id, token, expiry, scope, type) VALUES($1, $2, $3, $4, $5)`;
  const res = await fromPromiseErr(
    db.execute(query, [id, ...encrypted.value, token.scope, token.type]),
    commonErrors.dbfailedToUpdateData,
  );
  return res;
}

export async function getUserTokens(
  id: number,
  scope: TknScope,
  type: TknType,
  MasterKey: CryptoKey,
) {
  if (!db) return err(commonErrors.dbNotConnected);
  const res = await fromPromiseErr(
    db.select<
      {
        token: number[] | null;
        expiry: number[] | null;
      }[]
    >(
      `SELECT token, expiry FROM tokens WHERE user_id = $1 AND scope = $2 AND type = $3`,
      [id, scope, type],
    ),
    errEdtMessage(
      commonErrors.dbfailedToGetData,
      "err while fetching user from db",
    ),
  );
  if (!res.ok) return err(res.error);

  const tk = res.value.at(0);

  if (res.value.length === 0 || !tk) {
    return err(commonErrors.noRecordFound);
  }

  const plaintext = await decryptDataFromDb<string>(tk.token, MasterKey);
  const expiry = await decryptDataFromDb<Date>(tk.expiry, MasterKey);

  if (!plaintext.ok) return err(plaintext.error);
  if (!expiry.ok) return err(expiry.error);

  const resToken: Token = {
    userId: id,
    plainText: plaintext.value,
    expiry: expiry.value,
    scope: scope,
    type: type,
  };

  return ok(resToken);
}

export async function deleteUserTokens(
  id: number,
  scope: TknScope,
  type: TknType,
) {
  if (!db) return err(commonErrors.dbNotConnected);

  const query = `
    DELETE FROM tokens
    WHERE user_id = $1
      AND scope = $2
      AND type = $3
  `;

  const res = await fromPromiseErr(
    db.execute(query, [id, scope, type]),
    errEdtMessage(
      commonErrors.dbfailedToUpdateData,
      "err while deleting user's tokens",
    ),
  );

  return res;
}
