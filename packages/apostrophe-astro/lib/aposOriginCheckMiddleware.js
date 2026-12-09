// Astro SSR middleware that refuses cross-site form submissions, as Astro's
// own `security.checkOrigin` does, except to the OAuth endpoints outside
// tools post to. The integration turns Astro's check off when it adds this
// one, and adds this one first, where Astro's would run. See
// lib/originCheck.js for the rules.
import { defineMiddleware } from 'astro:middleware';
import config from 'apostrophe-astro-config/config';
import {
  isForbiddenCrossSiteRequest,
  isOauthClientEndpoint
} from './originCheck.js';

export const onRequest = defineMiddleware((context, next) => {
  const { request, url, isPrerendered } = context;
  // A prerendered page takes no request at runtime
  if (isPrerendered || isOauthClientEndpoint(url.pathname, config.aposPrefix || '')) {
    return next();
  }
  if (isForbiddenCrossSiteRequest(request, url)) {
    // Astro's own answer, word for word
    return new Response(`Cross-site ${request.method} form submissions are forbidden`, {
      status: 403
    });
  }
  return next();
});
