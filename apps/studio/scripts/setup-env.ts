/**
 * Writes .env.local from the App's client ID, installation ID and downloaded key, so the key never
 * has to be opened, copied or converted by hand. Prints no values.
 *   node scripts/setup-env.ts CLIENT_ID INSTALLATION_ID PATH_TO_KEY.pem
 */
import { createPrivateKey } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readCredentials } from "../lib/github-app.ts";

const target = fileURLToPath(new URL("../.env.local", import.meta.url));

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const [appId, installationId, keyPath, ...rest] = process.argv.slice(2);
if (!appId || !installationId || !keyPath || rest.length) fail("Usage: node scripts/setup-env.ts CLIENT_ID INSTALLATION_ID PATH_TO_KEY.pem");
if (existsSync(target)) fail(".env.local already exists. Delete or rename it first; it is never overwritten.");
if (!/^\d+$/.test(installationId)) fail("The installation ID is the number at the end of the installation page's address.");

let pem = "";
try { pem = readFileSync(keyPath, "utf8"); } catch { fail("The key file could not be read. Check the path."); }
try {
  if (createPrivateKey(pem).asymmetricKeyType !== "rsa") throw new Error();
} catch { fail("That file is not an RSA private key. Use the .pem file GitHub downloaded."); }

const env = { GITHUB_APP_ID: appId, GITHUB_APP_INSTALLATION_ID: installationId, GITHUB_APP_PRIVATE_KEY: Buffer.from(pem).toString("base64") };
if (!readCredentials(env)) fail("The client ID has unexpected characters. Copy it again from the App's page.");
writeFileSync(target, Object.entries(env).map(([name, value]) => `${name}=${value}\n`).join(""), { mode: 0o600, flag: "wx" });
console.log("Wrote apps/studio/.env.local. Git ignores it.\nNext: node --env-file=.env.local scripts/verify-github.ts YOUR_USERNAME ANOTHER_USERNAME");
