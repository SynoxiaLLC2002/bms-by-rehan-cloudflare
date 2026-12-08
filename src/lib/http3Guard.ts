// Keeps Cloudflare's HTTP/3 (QUIC) off unless the admin turned it on in Speed.
//
// Why off: on networks that drop UDP, pages behind the zone fail with
// ERR_QUIC_PROTOCOL_ERROR (seen on every BMS site, every version, 2026-11-27);
// HTTP/2 over TCP does not. See cloudflareHttp3 in cloudflare.ts.
//
// `cf_http3` = "on" means the admin chose HTTP/3 in Speed, and BMS leaves the
// zone alone. Anything else (the default) means BMS keeps it off: the
// publish cron checks the zone once a day and switches HTTP/3 off if it finds
// it on (Cloudflare can turn it back on, for example when a zone is re-added).
// The only difference between the Cloudflare and MariaDB copies of this file
// is the upsert SQL.
import { rawQuery } from "@/lib/db/raw";
import { invalidateSiteSettings } from "@/lib/settings";
import { cloudflareHttp3, cloudflareHttp3State } from "@/lib/cloudflare";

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

/** Once a day: switch HTTP/3 off at Cloudflare unless the admin chose it. Returns what happened, or null when skipped. */
export async function keepHttp3Off(settings: Record<string, string>, now = new Date()): Promise<"turned off" | "already off" | "failed" | null> {
  if (settings.cf_http3 === "on" || !settings.cf_zone_id?.trim() || !settings.cf_api_token?.trim()) return null;
  const last = (await rawQuery<{ value: string }>("SELECT value FROM site_settings WHERE `key` = ?", [CHECKED]).catch(() => []))[0]?.value;
  if (last && now.getTime() - Date.parse(last) < 24 * 3600 * 1000) return null;
  await put(CHECKED, now.toISOString());
  const state = await cloudflareHttp3State(settings);
  if (state === "off") return "already off";
  if (state !== "on") return "failed"; // token without Zone Settings: Read, or Cloudflare unreachable: try again tomorrow
  return (await cloudflareHttp3(settings, false)).ok ? "turned off" : "failed";
}
