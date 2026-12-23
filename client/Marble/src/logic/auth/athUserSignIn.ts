import { fetch } from "@tauri-apps/plugin-http";
import { Token, User } from "@internal/intrCmnTypes";
import { openConnection } from "@active/actWsRouter";
import {
  dbFindUserByDisplayId,
  getUserByMasterKey,
  SetActiveUserId,
  setUserServerUrl,
} from "@db/dbUsers";
import { GetMasterKeyFromMasterString } from "@enc/encMain";
import { ResetStates } from "@states/stateMain";
import {
  commonErrors,
  err,
  errEdtMessage,
  fromPromiseErr,
  ok,
  Result,
} from "@internal/golog";
import { bytesToHex } from "@enc/encAuth";
import { getUserSaltArray, setUserTokens } from "@db/dbAuthHelpers";
import { AppUser } from "../user/stateUser";
import { AppState } from "@states/stateCommon";
import { settingState } from "@states/stateSettings";
import { buildApiUrl } from "@internal/intrHelperfuncs";

export async function onUserSignIn(
  newServerUrl: string,
  DisplayId: string,
  masterPassPhrase: string,
): Promise<Result<User | null>> {
  const existingUser_id = await dbFindUserByDisplayId(DisplayId);
  if (!existingUser_id.ok) return err(existingUser_id.error);
  if (existingUser_id.value == -1) return err(commonErrors.userNotFound);

  const master_salt = await getUserSaltArray(existingUser_id.value, null);
  if (!master_salt.ok) return err(master_salt.error);

  const master = await GetMasterKeyFromMasterString(
    masterPassPhrase,
    master_salt.value,
  );
  if (!master.ok) {
    return err(master.error);
  }

  const existingUser = await getUserByMasterKey(
    master.value.localKey,
    existingUser_id.value,
    null,
  );
  if (!existingUser.ok) {
    return err(existingUser.error);
  }

  const { serverUrl, setServerUrl } = AppState.getState();
  const { setSettingServerUrl } = settingState.getState();
  if (serverUrl !== newServerUrl) {
    const res = await setUserServerUrl(
      existingUser.value.config.id,
      newServerUrl,
      existingUser.value.MasterKey,
    );
    if (!res.ok) return err(res.error);
    setServerUrl(newServerUrl);
    setSettingServerUrl(newServerUrl);
  }

  const res = await onSendUserSignInReq(
    existingUser.value.config.id,
    master.value.localKey,
    DisplayId,
    bytesToHex(master.value.serverHash),
  );
  if (!res.ok) return err(res.error);

  SetActiveUserId(existingUser.value.config.id);
  return ok(existingUser.value);
}

export async function onLogOut() {
  await ResetStates();
  SetActiveUserId(-1);
}
export async function onSendUserSignInReq(
  user_id: number,
  masterKey: CryptoKey,
  DisplayId: string,
  password: string,
): Promise<Result<Token>> {
  const { serverUrl } = AppState.getState();
  if (!serverUrl)
    return err(
      errEdtMessage(commonErrors.connectionFailed, "serverUrl is not valid"),
    );
  const fetchResult = await fromPromiseErr(
    fetch(buildApiUrl(serverUrl, "/auth/login"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username: DisplayId,
        password: password,
      }),
    }),
    commonErrors.connectionFailed,
  );

  if (!fetchResult.ok) {
    0;
    return err(fetchResult.error);
  }

  const response = fetchResult.value;
  if (!response.ok) {
    return err(commonErrors.connectionFailed);
  }

  const rawResult = await fromPromiseErr(
    response.json() as Promise<{
      accessToken: Token;
      refreshToken: Token;
      error?: string;
    }>,
    commonErrors.conversionFailed,
  );

  if (!rawResult.ok) {
    return err(rawResult.error);
  }

  if (rawResult.value.error) {
    return err(commonErrors.notAuthorized);
  }
  if (!rawResult.value.accessToken || !rawResult.value.refreshToken) {
    return err(
      errEdtMessage(
        commonErrors.failedTofetchData,
        "failed to fetch access-token from server: returned Null for acessToken",
      ),
    );
  }

  const accessToken: Token = {
    ...rawResult.value.accessToken,
    expiry: new Date(rawResult.value.accessToken.expiry),
  };

  const refreshTokenObj: Token = {
    ...rawResult.value.refreshToken,
    expiry: new Date(rawResult.value.refreshToken.expiry),
  };

  const { setAccessToken } = AppUser.getState();
  setAccessToken(accessToken);
  
  const resAccess = await setUserTokens(user_id, masterKey, accessToken);
  if (!resAccess.ok) return err(resAccess.error);

  const resRefresh = await setUserTokens(user_id, masterKey, refreshTokenObj);
  if (!resRefresh.ok) return err(resRefresh.error);

  openConnection();

  return ok(rawResult.value.accessToken);
}
