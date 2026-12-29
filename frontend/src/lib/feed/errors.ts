/*
 * What a member reads when a feed request fails. The API's own wording is shown only when it tells them something
 * they can act on; anything technical becomes a plain sentence, and the real error goes to the server log.
 */

export const FEED_ERRORS = {
  generic: "Something went wrong. Please try again.",
  feed: "We couldn't load the feed right now. Please try again in a moment.",
  post: "We couldn't load this post right now. Please try again in a moment.",
  comments: "We couldn't load the comments right now. Please try again in a moment.",
  reports: "We couldn't load the feed reports right now. Please try again in a moment.",
  tooFast: "You're doing that too fast. Please wait a minute.",
  signedOut: "Your session has ended. Please sign in again.",
} as const;

/** Refusals the API words for people: what is wrong with the input, what is not allowed, what is gone. */
const READABLE_STATUSES = new Set([400, 403, 404, 409, 413]);
/** Framework wording that can arrive with those statuses (a missing route, request validation). */
const TECHNICAL = /^Cannot [A-Z]+ |^Validation failed|should not exist|must be an? (string|UUID|number|array)|must be shorter|Unexpected field|Request failed with status/;

export function feedError(res: { error?: string; statusCode?: number }, fallback: string = FEED_ERRORS.generic): string {
  const { error, statusCode } = res;
  if (statusCode === 401) return FEED_ERRORS.signedOut;
  if (statusCode === 429) return FEED_ERRORS.tooFast;
  if (statusCode && READABLE_STATUSES.has(statusCode) && error && !TECHNICAL.test(error)) return error;
  console.error(`Feed request failed (${statusCode ?? "no response"}): ${error ?? "no message"}`);
  return fallback;
}
