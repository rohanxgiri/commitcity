import { handleCommits } from "../../../lib/server.ts";

export const dynamic = "force-dynamic";
/** Seconds. The handler gives up on GitHub after 25. */
export const maxDuration = 45;

export const GET = handleCommits;
