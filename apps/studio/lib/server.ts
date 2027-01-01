import "server-only";
import { createCommitsHandler } from "./commits.ts";
import { installationTokens, readCredentials } from "./github-app.ts";

const credentials = readCredentials(process.env);

/** The only thing about the credentials that ever reaches the browser. */
export const liveDataConfigured = credentials !== null;

export const handleCommits = createCommitsHandler({ tokens: credentials && installationTokens(credentials) });
