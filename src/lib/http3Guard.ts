// Keeps Cloudflare's HTTP/3 (QUIC) and Encrypted Client Hello (ECH) off
// unless the admin turned them on in Speed.
//
// Why off: both make some visitors' networks cut the connection while the site
// is up. HTTP/3 runs over UDP, which some routers, ISPs, VPNs and antivirus
// drop (ERR_QUIC_PROTOCOL_ERROR / ERR_CONNECTION_RESET, seen on every BMS site
// 2026-11-27). ECH sends "cloudflare-ech.com" in the handshake, which some ISPs
// reset (ERR_CONNECTION_RESET in Chrome only, curl fine, 2026-12-08).
//
// `cf_http3` / `cf_ech` = "on" means the admin chose it in Speed, and BMS
// leaves it alone. Anything else (the default) means BMS keeps it off: the
// publish cron checks the zone once a day and switches it off if it finds it
// on (Cloudflare turns both on for new zones and can turn them back on).
// The only difference between the Cloudflare and MariaDB copies of this file
// is the upsert SQL.
import { rawQuery } from "@/lib/db/raw";
import { invalidateSiteSettings } from "@/lib/settings";
import { cloudflareEch, cloudflareEchState, cloudflareHttp3, cloudflareHttp3State } from "@/lib/cloudflare";

const CHECKED = "cf_http3_checked";
const UPSERT = "INSERT INTO site_settings (`key`, value) VALUES (?, ?) ON CONFLICT(`key`) DO UPDATE SET value = excluded.value";

async function put(key: string, value: string): Promise<void> {
  await rawQuery(UPSERT, [key, value]);
}

/** Remembers the admin's choice from the Speed screen switch. */
export async function setHttp3Preference(on: boolean): Promise<void> {
  await put("cf_http3", on ? "on" : "off");
  invalidateSiteSettings();
}

export async function setEchPreference(on: boolean): Promise<void> {
  await put("cf_ech", on ? "on" : "off");
  invalidateSiteSettings();
}

type Outcome = "turned off" | "already off" | "failed" | "left on";

async function keepOff(chosenOn: boolean, state: () => Promise<"on" | "off" | undefined>, turnOff: () => Promise<{ ok: boolean }>): Promise<Outcome> {
  if (chosenOn) return "left on";
  const now = await state();
  if (now === "off") return "already off";
  if (now !== "on") return "failed"; // token without Zone Settings, or Cloudflare unreachable: try again tomorrow
  return (await turnOff()).ok ? "turned off" : "failed";
}

/** Once a day: switch HTTP/3 and ECH off at Cloudflare unless the admin chose them. Returns what happened, or null when skipped. */
export async function keepHttp3Off(settings: Record<string, string>, now = new Date()): Promise<{ http3: Outcome; ech: Outcome } | null> {
  if (!settings.cf_zone_id?.trim() || !settings.cf_api_token?.trim()) return null;
  if (settings.cf_http3 === "on" && settings.cf_ech === "on") return null;
  const last = (await rawQuery<{ value: string }>("SELECT value FROM site_settings WHERE `key` = ?", [CHECKED]).catch(() => []))[0]?.value;
  if (last && now.getTime() - Date.parse(last) < 24 * 3600 * 1000) return null;
  await put(CHECKED, now.toISOString());
  return {
    http3: await keepOff(settings.cf_http3 === "on", () => cloudflareHttp3State(settings), () => cloudflareHttp3(settings, false)),
    ech: await keepOff(settings.cf_ech === "on", () => cloudflareEchState(settings), () => cloudflareEch(settings, false)),
  };
}
