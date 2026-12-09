import assert from 'node:assert/strict';
import esmock from 'esmock';

const SITE = 'https://example.com';

async function load(configOverrides = {}) {
  const mod = await esmock('../../lib/aposOriginCheckMiddleware.js', {
    'astro:middleware': { defineMiddleware: (fn) => fn },
    'apostrophe-astro-config/config': {
      default: {
        aposHost: 'http://localhost:3000',
        aposPrefix: '',
        ...configOverrides
      }
    }
  }, {}, { isModuleNotFoundError: false });
  return mod.onRequest;
}

// Runs the middleware for a cross-site form post to `path`. Resolves to the
// response, or to 'next' when the request was passed on
async function crossSitePost(onRequest, path, { isPrerendered = false, headers = {} } = {}) {
  const url = new URL(path, SITE);
  const request = new Request(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      origin: 'https://chatgpt.com',
      ...headers
    },
    body: 'grant_type=authorization_code'
  });
  const result = await onRequest({
    request,
    url,
    isPrerendered
  }, () => 'next');
  return result;
}

describe('aposOriginCheckMiddleware', function () {
  it('refuses a cross-site form post, with Astro\'s own answer', async function () {
    const onRequest = await load();
    const response = await crossSitePost(onRequest, '/contact');
    assert.equal(response.status, 403);
    assert.equal(await response.text(), 'Cross-site POST form submissions are forbidden');
  });

  it('refuses a cross-site form post to an Astro Action', async function () {
    const onRequest = await load();
    assert.equal((await crossSitePost(onRequest, '/_actions/subscribe')).status, 403);
    assert.equal((await crossSitePost(onRequest, '/signup?_action=subscribe')).status, 403);
  });

  it('refuses a cross-site form post to the OAuth approval form', async function () {
    const onRequest = await load();
    const response = await crossSitePost(onRequest, '/api/v1/@apostrophecms/oauth/authorize');
    assert.equal(response.status, 403);
  });

  it('passes on a cross-site form post to the OAuth endpoints tools call', async function () {
    const onRequest = await load();
    for (const name of [ 'token', 'revoke', 'register' ]) {
      assert.equal(await crossSitePost(onRequest, `/api/v1/@apostrophecms/oauth/${name}`), 'next', name);
      assert.equal(await crossSitePost(onRequest, `/api/v1/@apostrophecms/oauth/${name}`, {
        headers: { 'sec-fetch-site': 'cross-site' }
      }), 'next', `${name}, Sec-Fetch-Site`);
    }
  });

  it('uses the Apostrophe prefix for the OAuth endpoints', async function () {
    const onRequest = await load({ aposPrefix: '/site' });
    assert.equal(await crossSitePost(onRequest, '/site/api/v1/@apostrophecms/oauth/token'), 'next');
    assert.equal((await crossSitePost(onRequest, '/api/v1/@apostrophecms/oauth/token')).status, 403);
  });

  it('passes on a prerendered page', async function () {
    const onRequest = await load();
    assert.equal(await crossSitePost(onRequest, '/contact', { isPrerendered: true }), 'next');
  });

  it('passes on a form post from the site itself', async function () {
    const onRequest = await load();
    assert.equal(await crossSitePost(onRequest, '/contact', { headers: { origin: SITE } }), 'next');
  });
});
