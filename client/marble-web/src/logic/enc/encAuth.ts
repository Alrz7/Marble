import { argon2id } from "hash-wasm";
import { commonErrors, fromPromiseErr, Result } from "@internal/golog";

// same params as the old Rust backend (Argon2id, v0x13, m=65536, t=3, p=1)
export async function deriveRawKeyFromPassword(
  password: string,
  saltBuffer: Uint8Array,
  hashLength = 32,
): Promise<Result<Uint8Array>> {
  const promise = argon2id({
    password,
    salt: saltBuffer,
    parallelism: 1,
    iterations: 3,
    memorySize: 65536,
    hashLength,
    outputType: "binary",
  });

  return await fromPromiseErr(promise, commonErrors.faildToHashPassword);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}
