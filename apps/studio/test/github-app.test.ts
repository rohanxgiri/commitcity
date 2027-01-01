import test from "node:test";
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { installationTokens, readCredentials, signJwt } from "../lib/github-app.ts";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" },
});
const credentials = { appId: "Iv1.test", installationId: "42", privateKey };

test("credentials accept PEM, escaped and base64 keys, and must be complete", () => {
  const env = { GITHUB_APP_ID: "Iv1.test", GITHUB_APP_INSTALLATION_ID: "42" };
  for (const key of [privateKey, privateKey.replace(/\n/g, "\\n"), Buffer.from(privateKey).toString("base64")]) {
    assert.equal(readCredentials({ ...env, GITHUB_APP_PRIVATE_KEY: key })?.privateKey.trim(), privateKey.trim());
  }
  assert.equal(readCredentials({}), null);
  assert.equal(readCredentials(env), null);
  assert.equal(readCredentials({ ...env, GITHUB_APP_PRIVATE_KEY: "base64-encoded-private-key" }), null);
  assert.equal(readCredentials({ ...env, GITHUB_APP_INSTALLATION_ID: "../x", GITHUB_APP_PRIVATE_KEY: privateKey }), null);
});

test("the JWT is signed by the App key and short lived", () => {
  const now = Date.UTC(2027, 0, 1);
  const [head, body, signature] = signJwt(credentials, now).split(".") as [string, string, string];
  assert.ok(createVerify("RSA-SHA256").update(`${head}.${body}`).verify(publicKey, signature, "base64url"));
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  assert.equal(claims.iss, "Iv1.test");
  assert.ok(claims.exp - claims.iat <= 600 && claims.iat * 1000 < now);
});

test("tokens are minimal, shared, reused and renewed before they expire", async () => {
  let now = Date.UTC(2027, 0, 1), minted = 0;
  const calls: { url: string; init: RequestInit }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Response.json({ token: "ghs_" + ++minted, expires_at: new Date(now + 3_600_000).toISOString() }, { status: 201 });
  }) as unknown as typeof fetch;
  const source = installationTokens(credentials, request, () => now);
  assert.deepEqual(await Promise.all([source.get(), source.get()]), ["ghs_1", "ghs_1"]);
  assert.equal(calls[0]!.url, "https://api.github.com/app/installations/42/access_tokens");
  assert.deepEqual(JSON.parse(String(calls[0]!.init.body)), { permissions: { metadata: "read" } });
  now += 54 * 60_000;
  assert.equal(await source.get(), "ghs_1");
  now += 2 * 60_000;
  assert.equal(await source.get(), "ghs_2");
  source.reset();
  assert.equal(await source.get(), "ghs_3");
});

test("minting survives one dropped connection or outage", async () => {
  for (const failure of [() => { throw new TypeError("fetch failed"); }, () => new Response("", { status: 503 })]) {
    let calls = 0;
    const request = (async () => ++calls === 1 ? failure() : Response.json({ token: "ghs_ok", expires_at: "2027-01-01T01:00:00Z" })) as unknown as typeof fetch;
    assert.equal(await installationTokens(credentials, request, () => Date.UTC(2027, 0, 1)).get(), "ghs_ok");
    assert.equal(calls, 2);
  }
});

test("a refused token reports the status and nothing else", async () => {
  const source = installationTokens(credentials, (async () => new Response("secret detail", { status: 401 })) as unknown as typeof fetch);
  await assert.rejects(source.get(), (e: Error) => /HTTP 401/.test(e.message) && !/secret/.test(e.message));
});
