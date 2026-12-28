import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { saveSettings, settingsSchema } from "@/server/settings";

export const PUT = route({ auth: "admin", body: settingsSchema }, async ({ user, body }) => {
  const saved = await saveSettings(body);
  await audit(user, "settings.update", undefined, saved);
});
