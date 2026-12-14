// The cross-site form check Astro runs for on-demand routes
// (`security.checkOrigin`), done by this integration instead, so that the
// OAuth endpoints Apostrophe serves to outside tools can be left out of it.
//
// Astro can't leave out a single route, and its check runs before any
// integration's middleware, so the integration turns Astro's check off and
// runs this one (see lib/aposOriginCheckMiddleware.js). The rules are Astro
// 7's, on every Astro version, so a site behaves the same on 5, 6 and 7:
//
// - Only an unsafe method (POST, PUT, ...) with a content type an HTML form
//   can send, or no content type, is checked. Any other content type makes
//   a browser send a CORS preflight first.
// - `Sec-Fetch-Site` decides when the browser sent it.
// - Otherwise the `Origin` header must be the site's own. A request with
//   neither header comes from no browser, so there is no visitor's session
//   to ride on, and it passes. Astro 5 and 6 refuse it, and with it the
//   token request ChatGPT sends from its servers.

// https://developer.mozilla.org/en-US/docs/Web/API/HTMLFormElement/enctype
const FORM_CONTENT_TYPES = [
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain'
];

const SAFE_METHODS = [ 'GET', 'HEAD', 'OPTIONS' ];

// Called by outside tools (an AI client such as ChatGPT or Cursor), which
// send form posts from another origin, or none, by design (RFC 6749 and RFC
// 7009 require form encoding). None of them takes an identity from a
// session or a cookie, so a cross-site request has nothing to borrow.
// Apostrophe skips its own CSRF check for them too. The approval form
// (`authorize`) does use the session, and stays checked
const OAUTH_CLIENT_ENDPOINTS = [ 'token', 'revoke', 'register' ];

export function hasFormContentType(contentType) {
  const type = contentType.toLowerCase();
  return FORM_CONTENT_TYPES.some((formType) => type.includes(formType));
}

/**
 * Whether a request is a cross-site form submission that must be refused.
 *
 * @param {Request} request
 * @param {URL} url - The request's URL as Astro sees it (`context.url`)
 * @returns {boolean}
 */
export function isForbiddenCrossSiteRequest(request, url) {
  if (SAFE_METHODS.includes(request.method)) {
    return false;
  }
  const contentType = request.headers.get('content-type');
  if (contentType && !hasFormContentType(contentType)) {
    return false;
  }
  switch (request.headers.get('sec-fetch-site')) {
    case null:
    case '':
      break;
    case 'same-origin':
    case 'none':
      return false;
    default:
      return true;
  }
  const origin = request.headers.get('origin');
  if (!origin) {
    return false;
  }
  return origin !== url.origin;
}

/**
 * Whether `pathname` is one of the OAuth endpoints outside tools post to.
 *
 * @param {string} pathname
 * @param {string} [prefix] - The Apostrophe prefix (`aposPrefix`), if any
 * @returns {boolean}
 */
export function isOauthClientEndpoint(pathname, prefix = '') {
  const base = `${prefix}/api/v1/@apostrophecms/oauth/`;
  if (!pathname.startsWith(base)) {
    return false;
  }
  // Express, behind the proxy, takes a trailing slash too
  const name = pathname.slice(base.length).replace(/\/$/, '');
  return OAUTH_CLIENT_ENDPOINTS.includes(name);
}
