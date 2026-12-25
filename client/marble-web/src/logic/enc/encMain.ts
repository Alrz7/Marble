import { DefEncoder } from "@internal/intrCmnTypes";
import { GetKeyFromRawData } from "./encMaster";
import { commonErrors, err, errEdtMessage, ok } from "@internal/golog";
import { deriveRawKeyFromPassword } from "./encAuth";

export async function GetMasterKeyFromMasterString(
  masterString: string,
  saltBuffer: Uint8Array,
) {
  const MasterHash = await deriveRawKeyFromPassword(
    masterString,
    saltBuffer,
    64,
  );
  if (!MasterHash.ok) {
    return err(MasterHash.error);
  }
  const localHash = MasterHash.value.slice(0, 32);
  const serverHash = MasterHash.value.slice(32);

  const localMasterKey = await GetKeyFromRawData(localHash);
  if (!localMasterKey.ok) {
    return err(localMasterKey.error);
  }

  return ok({
    localKey: localMasterKey.value,
    serverHash: serverHash,
  });
}

// Daily Passphrase is the only unlock mode: the wrapping key is derived from
// the passphrase itself and never stored anywhere.
export async function GetWrappingKey(passPhrase?: string) {
  if (!passPhrase)
    return err(
      errEdtMessage(
        commonErrors.unexpectedInput,
        "error while getting Wrapping key: passPhrase is expected",
      ),
    );

  const salt = DefEncoder.encode("passphrase-wrapping-salt");
  const passPhraseHash = await deriveRawKeyFromPassword(passPhrase, salt);
  if (!passPhraseHash.ok) return err(passPhraseHash.error);

  return await GetKeyFromRawData(passPhraseHash.value);
}
