import { createSign } from "node:crypto";

export type AppCredentials = { appId: string; installationId: string; privateKey: string };

/** Reads the three variables. Returns null unless all are present and well formed. */
export function readCredentials(env: Record<string, string | undefined>): AppCredentials | null {
  const appId = env.GITHUB_APP_ID?.trim() ?? "";
  const installationId = env.GITHUB_APP_INSTALLATION_ID?.trim() ?? "";
  let privateKey = env.GITHUB_APP_PRIVATE_KEY?.trim() ?? "";
  // Env files and dashboards differ in how they hold line breaks; base64 avoids the question.
  if (privateKey && !privateKey.includes("-----BEGIN")) privateKey = Buffer.from(privateKey, "base64").toString("utf8");
  privateKey = privateKey.replace(/\\n/g, "\n");
  if (!/^[\w.-]+$/.test(appId) || !/^\d+$/.test(installationId) || !privateKey.includes("-----BEGIN")) return null;
  return { appId, installationId, privateKey };
}

const base64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

export function signJwt({ appId, privateKey }: AppCredentials, nowMs: number): string {
  const now = Math.floor(nowMs / 1000);
  // Issued a minute ago to tolerate clock drift; GitHub allows at most ten minutes.
  const body = `${base64url('{"alg":"RS256","typ":"JWT"}')}.${base64url(JSON.stringify({ iat: now - 60, exp: now + 480, iss: appId }))}`;
  return `${body}.${base64url(createSign("RSA-SHA256").update(body).sign(privateKey))}`;
}

export type TokenSource = { get(): Promise<string>; reset(): void };

/**
 * One-hour installation tokens, limited to reading repository metadata even if the App is later
 * granted more. Concurrent callers share one request.
 */
export function installationTokens(
  credentials: AppCredentials, request: typeof fetch = fetch, now: () => number = Date.now,
): TokenSource {
  let current: { token: string; expires: number } | undefined;
  let pending: Promise<string> | undefined;

  async function mint(): Promise<string> {
    // One quick retry covers a dropped connection or a brief outage. Refusals are final.
    let response = await ask().catch(() => null);
    if (!response || response.status >= 500) response = await ask();
    // The status is safe to report. The body is not: it could echo parts of the request.
    if (!response.ok) throw new Error(`GitHub refused an installation token (HTTP ${response.status}).`);
    const body = await response.json() as { token?: unknown; expires_at?: unknown };
    const expires = Date.parse(String(body.expires_at));
    if (typeof body.token !== "string" || !Number.isFinite(expires)) throw new Error("GitHub returned an unexpected installation token.");
    current = { token: body.token, expires };
    return body.token;
  }

  function ask(): Promise<Response> {
    return request(`https://api.github.com/app/installations/${credentials.installationId}/access_tokens`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + signJwt(credentials, now()),
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "CommitCity",
      },
      body: JSON.stringify({ permissions: { metadata: "read" } }),
      signal: AbortSignal.timeout(5000),
    });
  }

  return {
    async get() {
      if (current && current.expires - now() > 5 * 60_000) return current.token;
      pending ??= mint().finally(() => { pending = undefined; });
      return pending;
    },
    reset() { current = undefined; },
  };
}
