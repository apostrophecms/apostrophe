// The context bar inserts the refreshed page as HTML, so it only accepts an
// HTML page from the site itself. A redirect could otherwise lead the
// request to an uploaded file or to another site.
export function isPageResponse({ url, headers }, origin) {
  return (new URL(url, origin).origin === origin) &&
    /^text\/html(;|$)/i.test(headers['content-type'] || '');
}
