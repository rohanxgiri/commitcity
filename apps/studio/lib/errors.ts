export type ApiErrorCode =
  | "invalid_request" | "not_found" | "not_configured" | "too_many_requests"
  | "rate_limited" | "incomplete" | "timeout" | "unavailable";

export const STATUS: Record<ApiErrorCode, number> = {
  invalid_request: 400, not_found: 404, not_configured: 503, too_many_requests: 429,
  rate_limited: 503, incomplete: 502, timeout: 504, unavailable: 502,
};

/** What went wrong and what to do about it. Never includes upstream text. */
export const MESSAGES: Record<ApiErrorCode, { title: string; detail: string; retry: boolean }> = {
  invalid_request: { title: "That request is not valid", detail: "Check the username and dates.", retry: false },
  not_found: { title: "No such GitHub user", detail: "Check the spelling. Organizations have no commit history of their own, so use a personal username.", retry: false },
  not_configured: { title: "Live data is not connected", detail: "This copy of Studio has no GitHub App credentials yet. Demo data works without them.", retry: false },
  too_many_requests: { title: "Too many lookups", detail: "Wait a minute, then try again.", retry: true },
  rate_limited: { title: "GitHub’s hourly limit is reached", detail: "Studio shares one allowance between all visitors. Try again later.", retry: true },
  incomplete: { title: "GitHub returned an incomplete history", detail: "Some commits in this range could not be itemised, so no skyline is drawn. A shorter range usually works.", retry: true },
  timeout: { title: "GitHub took too long to answer", detail: "Try again, or choose a shorter range.", retry: true },
  unavailable: { title: "GitHub’s data could not be loaded", detail: "Check your connection and try again.", retry: true },
};

export const isApiErrorCode = (value: unknown): value is ApiErrorCode =>
  typeof value === "string" && Object.hasOwn(MESSAGES, value);
