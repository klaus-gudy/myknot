// What a function with "use cache" that reads contributions starts with:
//
//   cacheTag(contributionsTag(eventId));
//   cacheLife(CONTRIBUTIONS_LIFE);
//
// Give it the event and the scope, so they are part of what is cached, and check
// access before calling it. Never cache who someone is or what they may do.

/** The label on everything cached about an event's contributions. `contributionsChanged` clears it. */
export const contributionsTag = (eventId: string) => `contributions:${eventId}`;

/** In seconds. A change made outside the app, like by a script, shows after about a minute. */
export const CONTRIBUTIONS_LIFE = { stale: 30, revalidate: 60, expire: 60 * 60 };
