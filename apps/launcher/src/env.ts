/** Settings the services may receive. Everything else in the caller's environment (tokens, dev identities) stays behind. */
export const PASS = ["PATH", "Path", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "SystemRoot", "TEMP", "TMP", "TMPDIR", "LANG", "TZ", "XDG_DATA_HOME"];
export const SETTINGS = ["SINKUR_SUPPORT_EMAIL", "SINKUR_TIME_ZONE", "SINKUR_CREDENTIAL_STORE", "SINKUR_GOOGLE_CLIENT_ID", "SINKUR_GOOGLE_CLIENT_SECRET", "SINKUR_MICROSOFT_CLIENT_ID", "SINKUR_MICROSOFT_AUTHORITY_TENANT", "SINKUR_MAIL_SCHEDULER", "SINKUR_MAIL_TICK_MS", "SINKUR_MAIL_BATCH", "SINKUR_BRIEFING_MODEL", "SINKUR_RELEASE_PUBLIC_KEY", "SINKUR_LICENSE_SERVER", "SINKUR_LICENSE_PUBLIC_KEY"];

/** Publisher settings shipped with a release (apps/launcher/build.env), e.g. OAuth client IDs. Only SETTINGS keys are read. */
export function parseBuildEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && SETTINGS.includes(m[1]!)) out[m[1]!] = m[2]!.replace(/^"(.*)"$/, "$1");
  }
  return out;
}

