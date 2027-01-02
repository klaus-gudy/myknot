/** Stands in for the browser's cookies during tests. */
export const cookieJar = new Map<string, string>();
/** And for what else the browser, or the server before it, sends along. */
export const requestHeaders = new Headers();
