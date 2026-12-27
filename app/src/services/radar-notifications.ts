import { AppError, object } from "../contracts";
import type { Store } from "../storage/database";
import type { Transport } from "../acquisition/http";

const settingsId = "radar-notifications";
type Preference = { id: string; telegram_enabled: boolean; [key: string]: unknown };
type Delivery = { id: string; status: "sent" | "failed"; at: string; [key: string]: unknown };

export class RadarNotifications {
  constructor(private store: Store, private transport: Transport = fetch,
    private env = process.env, private clock = Date.now) {}

  private telegram() {
    const token = this.env.JOBSEARCH_RADAR_TELEGRAM_TOKEN, chat = this.env.JOBSEARCH_RADAR_TELEGRAM_CHAT_ID;
    return token && chat && /^\d+:[\w-]+$/.test(token) && /^-?\d+$/.test(chat) ? { token, chat } : null;
  }

  settings() {
    return { telegram_enabled: this.store.get<Preference>("radar_setting", settingsId)?.telegram_enabled ?? false,
      telegram_configured: Boolean(this.telegram()), last_delivery: this.store.get<Delivery>("radar_delivery", "radar-telegram") };
  }

  save(value: unknown) {
    const input = object(value), enabled = input.telegram_enabled;
    if (typeof enabled !== "boolean" || Object.keys(input).some(key => key !== "telegram_enabled")) {
      throw new AppError("INVALID_RADAR_SETTINGS", "Revisa la preferencia de Telegram.");
    }
    const row = { id: settingsId, telegram_enabled: enabled };
    if (this.store.get("radar_setting", settingsId)) this.store.update("radar_setting", row);
    else this.store.insert("radar_setting", row);
    return this.settings();
  }

  async send(count: number) {
    const target = this.telegram();
    if (count === 0 || !target || !this.settings().telegram_enabled) return;
    let status: Delivery["status"] = "failed";
    try {
      const response = await this.transport(`https://api.telegram.org/bot${target.token}/sendMessage`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(5_000),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: target.chat, text: `Radar de vacantes: ${count} aviso(s). Revisa Empresas vigiladas en la app local.` }),
      });
      if (response.ok && (await response.json() as { ok?: boolean }).ok === true) status = "sent";
    } catch {
      // Never store or log upstream errors, which can contain the token.
    }
    const row: Delivery = { id: "radar-telegram", status, at: new Date(this.clock()).toISOString() };
    if (this.store.get("radar_delivery", row.id)) this.store.update("radar_delivery", row);
    else this.store.insert("radar_delivery", row);
  }
}
