import type { AlertDetail } from "../services/watched-boards";

const preference = "jobsearch.radar.desktop";
const seenKey = "jobsearch.radar.desktop.seen";
const maxAge = 10 * 60_000;
type Alert = Pick<AlertDetail, "id" | "detected_at" | "read_at" | "kind" | "title" | "company" | "salary" | "link">;

export const desktopAvailable = () => typeof Notification !== "undefined";
export const desktopEnabled = () => desktopAvailable() && Notification.permission === "granted" && localStorage.getItem(preference) !== null;

export async function toggleDesktop() {
  if (desktopEnabled()) {
    localStorage.removeItem(preference);
    return false;
  }
  if (!desktopAvailable() || await Notification.requestPermission() !== "granted") return false;
  localStorage.setItem(preference, String(Date.now()));
  localStorage.removeItem(seenKey);
  return true;
}

export function startDesktopRadar(load: () => Promise<Alert[]>) {
  let running = false;
  setInterval(async () => {
    if (running || !desktopEnabled()) return;
    running = true;
    try {
      const alerts = await load();
      const notify = () => {
        if (!desktopEnabled()) return;
        const since = Math.max(Number(localStorage.getItem(preference)), Date.now() - maxAge);
        const seen = new Map<string, number>(JSON.parse(localStorage.getItem(seenKey) ?? "[]"));
        for (const [key, time] of seen) if (time <= since) seen.delete(key);
        for (const alert of alerts) {
          const key = `${alert.id}:${alert.detected_at}`, time = Date.parse(alert.detected_at);
          if (alert.read_at || time <= since || seen.has(key)) continue;
          const notification = new Notification(alert.kind === "reopened" ? "Vacante reaparecida" : "Nueva vacante vigilada", {
            body: [alert.title, alert.company, alert.salary, alert.link].filter(Boolean).join("\n"), tag: key,
          });
          if (alert.link?.startsWith("https://")) notification.onclick = () => {
            window.open(alert.link!, "_blank", "noopener,noreferrer");
            notification.close();
          };
          seen.set(key, time);
        }
        localStorage.setItem(seenKey, JSON.stringify([...seen]));
      };
      if (navigator.locks) await navigator.locks.request(preference, notify);
      else notify();
    } catch {
      // The durable inbox remains available when browser notifications fail.
    } finally { running = false; }
  }, 15_000);
}
