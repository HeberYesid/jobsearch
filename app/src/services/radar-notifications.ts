import { AppError, object } from "../contracts";
import type { Store } from "../storage/database";
import type { Transport } from "../acquisition/http";

const settingsId = "radar-notifications";
const keys = ["telegram_enabled", "telegram_details", "email_enabled"] as const;
type Preference = { id: string } & Partial<Record<typeof keys[number], boolean>>;
type Delivery = { id: string; status: "sent" | "failed"; at: string };
export type PublicAlert = { title: string; company: string | null; salary: string | null; link: string | null };
export const alertLine = (alert: PublicAlert) => [alert.title, alert.company, alert.salary].filter(Boolean).join(" · ");

export class RadarNotifications {
  constructor(private store: Store, private transport: Transport = fetch,
    private env = process.env, private clock = Date.now) {}

  private telegram() {
    const token = this.env.JOBSEARCH_RADAR_TELEGRAM_TOKEN, chat = this.env.JOBSEARCH_RADAR_TELEGRAM_CHAT_ID;
    return token && chat && /^\d+:[\w-]+$/.test(token) && /^-?\d+$/.test(chat) ? { token, chat } : null;
  }

  private email() {
    const key = this.env.JOBSEARCH_RADAR_RESEND_KEY;
    const from = this.env.JOBSEARCH_RADAR_EMAIL_FROM, to = this.env.JOBSEARCH_RADAR_EMAIL_TO;
    const validAddress = (value: string) => {
      const domain = value.slice(value.indexOf("@") + 1);
      return /^[^\s,@<>]+@[^\s,@<>]+$/.test(value) && domain.slice(1, -1).includes(".");
    };
    return key && /^[\w-]+$/.test(key) && from && to && validAddress(from) && validAddress(to) ? { key, from, to } : null;
  }

  settings() {
    const row = this.store.get<Preference>("radar_setting", settingsId);
    return { telegram_enabled: row?.telegram_enabled ?? false, telegram_details: row?.telegram_details ?? false,
      email_enabled: row?.email_enabled ?? false, telegram_configured: Boolean(this.telegram()),
      email_configured: Boolean(this.email()), last_delivery: this.store.get<Delivery>("radar_delivery", "radar-telegram"),
      email_last_delivery: this.store.get<Delivery>("radar_delivery", "radar-email") };
  }

  save(value: unknown) {
    const input = object(value);
    if (!Object.keys(input).length || Object.entries(input).some(([key, enabled]) =>
      !keys.some(allowed => allowed === key) || typeof enabled !== "boolean")) {
      throw new AppError("INVALID_RADAR_SETTINGS", "Revisa las preferencias de entrega.");
    }
    const previous = this.store.get<Preference>("radar_setting", settingsId);
    const row = { ...previous, ...input, id: settingsId };
    if (previous) this.store.update("radar_setting", row);
    else this.store.insert("radar_setting", row);
    return this.settings();
  }

  private async deliver(channel: string, url: string, payload: unknown, headers: Record<string, string>, success: (data: Record<string, unknown>) => boolean) {
    let status: Delivery["status"] = "failed";
    try {
      const response = await this.transport(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(5_000),
        headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(payload) });
      if (response.ok && success(object(await response.json()))) status = "sent";
    } catch {
      // Upstream errors may contain credentials.
    }
    const row: Delivery = { id: `radar-${channel}`, status, at: new Date(this.clock()).toISOString() };
    if (this.store.get("radar_delivery", row.id)) this.store.update("radar_delivery", row);
    else this.store.insert("radar_delivery", row);
  }

  async send(alerts: PublicAlert[]) {
    if (!alerts.length) return;
    const settings = this.settings(), telegram = this.telegram(), email = this.email();
    const summary = `Radar de vacantes: ${alerts.length} aviso(s). Revisa Empresas vigiladas en la app local.`;
    const details = alerts.map(alert => [alertLine(alert), alert.link].filter(Boolean).join("\n"));
    if (telegram && settings.telegram_enabled) {
      let message = summary;
      if (settings.telegram_details) {
        for (const detail of details) {
          if (message.length + detail.length + 2 > 4000) break;
          message += "\n\n" + detail;
        }
      }
      await this.deliver("telegram", `https://api.telegram.org/bot${telegram.token}/sendMessage`, {
        chat_id: telegram.chat, text: message,
        ...(settings.telegram_details ? { link_preview_options: { is_disabled: true } } : {}),
      }, {}, data => data.ok === true);
    }
    if (email && this.settings().email_enabled) {
      await this.deliver("email", "https://api.resend.com/emails", {
        from: email.from, to: [email.to], subject: "Radar de vacantes", text: [summary, ...details].join("\n\n"),
      }, { authorization: `Bearer ${email.key}` }, data => typeof data.id === "string");
    }
  }
}
