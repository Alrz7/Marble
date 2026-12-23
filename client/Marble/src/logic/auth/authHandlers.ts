import { fetch } from "@tauri-apps/plugin-http";
import {
  getUserTokens,
  setUserTokens,
  updateEncryptedMasterKey,
  updateUserAuthMethod,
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
import { AuthMethod, Token, UserId } from "@internal/intrCmnTypes";
import { AppUser } from "../user/stateUser";
import { AppState } from "@states/stateCommon";
import { GetWrappingKeyByMethod } from "@enc/encMain";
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
  const { serverUrl } = AppState.getState();
  if (!serverUrl)
    return err(
      errEdtMessage(commonErrors.connectionFailed, "serverUrl is not valid"),
    );
  const response = await fromPromiseErr(
    fetch(buildApiUrl(serverUrl, "/auth/refresh"), {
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

export async function updateUserAuthentication(
  method: AuthMethod,
  newPassPhrase?: string,
) {
  const { currentUser } = AppUser.getState();
  if (!currentUser?.config) return err(commonErrors.userNotValid);
  const WrappingKey = await GetWrappingKeyByMethod(method, newPassPhrase);
  if (!WrappingKey.ok) {
    return err(WrappingKey.error);
  }
  const updKey = await updateEncryptedMasterKey(
    currentUser.config.id,
    currentUser.MasterKey,
    WrappingKey.value,
  );
  if (!updKey.ok) return err(updKey.error);

  const updMethod = await updateUserAuthMethod(currentUser.config.id, method);
  if (!updMethod.ok) return err(updMethod.error);
  currentUser.authMethod = method;
  return ok(undefined);
}
