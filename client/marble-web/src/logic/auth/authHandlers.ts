import {
  getUserTokens,
  setUserTokens,
  updateEncryptedMasterKey,
} from "@db/dbAuthHelpers";
import {
  addAppErrNotif,
  commonErrors,
  err,
  errEdtMessage,
  fromPromiseErr,
  ok,
  Result,
} from "@internal/golog";
import { Token, UserId } from "@internal/intrCmnTypes";
import { AppUser } from "../user/stateUser";
import { GetWrappingKey } from "@enc/encMain";
import { buildApiUrl } from "@internal/intrHelperfuncs";
import { TokenScopes, TokenTypes } from "@internal/intrCmnVars";
import { addNewNotification } from "@states/stateNotif";

export function isTokenExpiered(token: Token): boolean {
  if (!token || !token.expiry) return true;
  const expTime = new Date(token.expiry).getTime();
  return isNaN(expTime) || expTime <= Date.now();
}

export async function onGetUserAccessToken(): Promise<Token | null> {
  var { currentUser, accessToken, setAccessToken } = AppUser.getState();
  if (!currentUser?.config) {
    addAppErrNotif(commonErrors.userNotValid);
    return null;
  }

  if (accessToken != null && !isTokenExpiered(accessToken)) {
    return accessToken;
  } else {
    const dbAccessToken = await getUserTokens(
      currentUser.config.id,
      TokenScopes.TK_Authentication,
      TokenTypes.TK_Temporary,
      currentUser.MasterKey,
    );
    if (
      !dbAccessToken.ok &&
      dbAccessToken.error.reason !== commonErrors.noRecordFound.reason
    ) {
      addAppErrNotif(dbAccessToken.error);
      return null;
    } else if (!dbAccessToken.ok || isTokenExpiered(dbAccessToken.value)) {
      const refreshToken = await getUserTokens(
        currentUser.config.id,
        TokenScopes.TK_Authentication,
        TokenTypes.TK_Refresh,
        currentUser.MasterKey,
      );
      if (
        !refreshToken.ok &&
        refreshToken.error.reason !== commonErrors.noRecordFound.reason
      ) {
        addAppErrNotif(refreshToken.error);
        return null;
      } else if (!refreshToken.ok || isTokenExpiered(refreshToken.value)) {
        addNewNotification(
          "error",
          "tokenExpired",
          "Refresh Token is expired, please log out and sign in again...",
        );
        return null;
      }

      const newAccessToken = await onRefreshUserTokens(
        currentUser.config.userId,
        currentUser.config.id,
        refreshToken.value,
        currentUser.MasterKey,
      );
      if (!newAccessToken.ok) {
        addAppErrNotif(newAccessToken.error);
        return null;
      }
      setAccessToken(newAccessToken.value);
      return newAccessToken.value;
    }
    setAccessToken(dbAccessToken.value);
    return dbAccessToken.value;
  }
}

export async function onRefreshUserTokens(
  userId: UserId, // this is user's Global Id
  user_id: number, // this is User's local (client-db) Id
  refreshToken: Token,
  masterkey: CryptoKey,
): Promise<Result<Token>> {
  const body = JSON.stringify({
    userId: userId,
    refreshToken: refreshToken.plainText,
  });
  const response = await fromPromiseErr(
    fetch(buildApiUrl("/auth/refresh"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
    }),
    commonErrors.failedTofetchData,
  );

  if (!response.ok) return err(response.error);
  const rawResult = await response.value.json();
  if (rawResult.error && rawResult.message)
    return err(
      errEdtMessage(commonErrors.failedTofetchData, rawResult.message),
    );

  if (!rawResult.accessToken || !rawResult.refreshToken) {
    return err(
      errEdtMessage(
        commonErrors.failedTofetchData,
        "failed to fetch access-token from server: returned Null for acessToken",
      ),
    );
  }

  const accessToken: Token = {
    ...rawResult.accessToken,
    expiry: new Date(rawResult.accessToken.expiry),
  };

  const refreshTokenObj: Token = {
    ...rawResult.refreshToken,
    expiry: new Date(rawResult.refreshToken.expiry),
  };

  const resAccess = await setUserTokens(user_id, masterkey, accessToken);
  if (!resAccess.ok) return err(resAccess.error);

  const resRefresh = await setUserTokens(user_id, masterkey, refreshTokenObj);
  if (!resRefresh.ok) return err(resRefresh.error);

  return ok(accessToken);
}

// Daily Passphrase is the only unlock mode, so this just re-wraps the master
// key with the new passphrase.
export async function updateUserAuthentication(newPassPhrase?: string) {
  const { currentUser } = AppUser.getState();
  if (!currentUser?.config) return err(commonErrors.userNotValid);
  const WrappingKey = await GetWrappingKey(newPassPhrase);
  if (!WrappingKey.ok) {
    return err(WrappingKey.error);
  }
  return await updateEncryptedMasterKey(
    currentUser.config.id,
    currentUser.MasterKey,
    WrappingKey.value,
  );
}
