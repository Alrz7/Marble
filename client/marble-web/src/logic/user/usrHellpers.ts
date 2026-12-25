import { InitAndMigrate } from "@db/dbCore";
import { getActiveUserId } from "@db/dbUsers.ts";
import { err, ok, Result } from "@internal/golog";

export async function getActiveUserIdFromDb(): Promise<
  Result<number | null>
> {
  await InitAndMigrate();
  const actUser_id = await getActiveUserId();
  if (!actUser_id.ok) {
    return err(actUser_id.error);
  }
  if (actUser_id.value < 0) return ok(null);
  return ok(actUser_id.value);
}
