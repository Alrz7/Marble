import { pgpProfile, Token, User, UserConfig } from "@internal/intrCmnTypes";
import { generateIdntKey, getKeyFromArmored } from "@enc/encOpenpgp";
import { InsertUser, SetActiveUserId } from "@db/dbUsers";
import {
  GetMasterKeyFromMasterString,
  GetWrappingKey,
} from "@enc/encMain";
import {
  AppError,
  commonErrors,
  err,
  errEdtMessage,
  fromPromiseErr,
  newAppErr,
  ok,
  Result,
} from "@internal/golog";
import { stateSignUp } from "@states/stateAuth";
import { bytesToHex } from "@enc/encAuth";
import { genCryptoRandomValue } from "@enc/encHelpers";
import { AppUser } from "../user/stateUser";
import { setUserTokens } from "@db/dbAuthHelpers";
import { getSettingsAsJson } from "@states/stateSettings";
import { buildApiUrl } from "@internal/intrHelperfuncs";

export async function onUserSignUp() {
  const {
    setIsLoading,
    passphrase,
    recoveryMode,
    name,
    email,
    customRecoveryKey,
    username,
    generatedRecoveryKey,
  } = stateSignUp.getState();
  setIsLoading(true);
  try {
    const finalRecoveryPhrase: string =
      recoveryMode == "custom" ? customRecoveryKey : generatedRecoveryKey;

    const randomSalt = genCryptoRandomValue(32);
    const Master = await GetMasterKeyFromMasterString(
      finalRecoveryPhrase,
      randomSalt,
    );
    if (!Master.ok) {
      return err(Master.error);
    }

    const openpgpKeyGroup = await generateIdntKey(name, email);
    if (!openpgpKeyGroup.ok) {
      return err(openpgpKeyGroup.error);
    }

    const serverReqResult = await onSendSignUpRequest(
      name,
      username,
      email,
      Master.value.serverHash,
      openpgpKeyGroup.value.publicKey,
    );
    if (!serverReqResult.ok) {
      return err(serverReqResult.error);
    }
    const newConfig: UserConfig = {
      id: -1,
      userId: serverReqResult.value.id,
      displayId: serverReqResult.value.display_id,
      name: name,
      email: email,
      profile_avatar: "NMG",
    };

    const actPrvKey = await getKeyFromArmored(
      openpgpKeyGroup.value.privateKey,
      null,
    );
    if (!actPrvKey.ok) {
      return err(actPrvKey.error);
    }

    const pgpProfile: pgpProfile = {
      PrivateKey: openpgpKeyGroup.value.privateKey,
      PublicKey: openpgpKeyGroup.value.publicKey,
      RevocationCertificate: openpgpKeyGroup.value.revocationCertificate,
      ActivePrvKey: actPrvKey.value,
    };

    const newUser: User = {
      MasterKey: Master.value.localKey,
      config: newConfig,
      Pgp: pgpProfile,
      authMethod: "passphrase",
    };

    const WrappingKey = await GetWrappingKey(passphrase);
    if (!WrappingKey.ok) {
      return err(WrappingKey.error);
    }

    const hmacSalt = genCryptoRandomValue(32);
    const jsonSettings = getSettingsAsJson();
    if (!jsonSettings.ok) return err(jsonSettings.error);
    const user_id = await InsertUser(
      newUser,
      Master.value.localKey,
      WrappingKey.value,
      randomSalt,
      hmacSalt,
      jsonSettings.value,
    );
    if (!user_id.ok) {
      return err(user_id.error);
    }
    newUser.config.id = user_id.value;
    await SetActiveUserId(newUser.config.id);

    if (
      !serverReqResult.value.accessToken ||
      !serverReqResult.value.refreshToken
    ) {
      return err(
        errEdtMessage(
          commonErrors.failedTofetchData,
          "failed to fetch access-token from server: returned Null for acessToken",
        ),
      );
    }

    const accessToken: Token = {
      ...serverReqResult.value.accessToken,
      expiry: new Date(serverReqResult.value.accessToken.expiry),
    };

    const refreshTokenObj: Token = {
      ...serverReqResult.value.refreshToken,
      expiry: new Date(serverReqResult.value.refreshToken.expiry),
    };

    const { setAccessToken } = AppUser.getState();
    setAccessToken(serverReqResult.value.accessToken);

    const resAccess = await setUserTokens(
      user_id.value,
      Master.value.localKey,
      accessToken,
    );
    if (!resAccess.ok) return err(resAccess.error);

    const resRefresh = await setUserTokens(
      user_id.value,
      Master.value.localKey,
      refreshTokenObj,
    );
    if (!resRefresh.ok) return err(resRefresh.error);

    return ok(newUser);
  } finally {
    setIsLoading(false);
  }
}

async function onSendSignUpRequest(
  name: string,
  username: string,
  email: string,
  serverAuthKey: Uint8Array<ArrayBufferLike>,
  pgpPublicKey: string,
) {
  const passInHex = bytesToHex(serverAuthKey);
  const response = await fromPromiseErr(
    fetch(buildApiUrl("/auth/signup"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: name,
        username: username,
        email: email,
        password: passInHex,
        pubIdentKey: pgpPublicKey,
      }),
    }),
    newAppErr("FailedToSignUp", "failed to send signup request"),
  );
  if (!response.ok) {
    return err(response.error);
  }
  if (!response.value.ok) {
    return err(newAppErr("signUpFailed", "server rejected the Signup Request"));
  }

  const result: Result<
    {
      id: number;
      display_id: string;
      accessToken: Token;
      refreshToken: Token;
    },
    AppError
  > = await fromPromiseErr(
    response.value.json(),
    errEdtMessage(
      commonErrors.conversionFailed,
      "failed to proccess signup response",
    ),
  );
  if (!result.ok) {
    return err(result.error);
  }
  return ok(result.value);
}
