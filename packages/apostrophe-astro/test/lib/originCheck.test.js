import assert from 'node:assert/strict';
import {
  isForbiddenCrossSiteRequest,
  isOauthClientEndpoint
} from '../../lib/originCheck.js';

const SITE = 'https://example.com';
const FORM = 'application/x-www-form-urlencoded';

function check({ method = 'POST', headers = {}, path = '/contact' } = {}) {
  const url = new URL(path, SITE);
  return isForbiddenCrossSiteRequest(new Request(url, {
    method,
    headers,
    ...(([ 'GET', 'HEAD' ].includes(method)) ? {} : { body: 'a=1' })
  }), url);
}

describe('originCheck', function () {
  describe('isForbiddenCrossSiteRequest', function () {
    it('lets safe methods through, whatever their origin', function () {
      for (const method of [ 'GET', 'HEAD', 'OPTIONS' ]) {
        assert.equal(check({
          method,
          headers: {
            origin: 'https://evil.example',
            'sec-fetch-site': 'cross-site'
          }
        }), false, method);
      }
    });

    it('refuses a form post from another origin', function () {
      for (const type of [ FORM, 'multipart/form-data; boundary=x', 'text/plain;charset=UTF-8' ]) {
        assert.equal(check({
          headers: {
            'content-type': type,
            origin: 'https://evil.example'
          }
        }), true, type);
      }
    });

    it('refuses a form post the browser marks cross-site or same-site', function () {
      for (const site of [ 'cross-site', 'same-site' ]) {
        assert.equal(check({
          headers: {
            'content-type': FORM,
            'sec-fetch-site': site
          }
        }), true, site);
      }
    });

    it('refuses other unsafe methods from another origin', function () {
      for (const method of [ 'PUT', 'PATCH', 'DELETE' ]) {
        assert.equal(check({
          method,
          headers: {
            'content-type': FORM,
            origin: 'https://evil.example'
          }
        }), true, method);
      }
    });

    it('refuses a post with no content type from another origin', function () {
      assert.equal(check({ headers: { origin: 'https://evil.example' } }), true);
    });

    it('lets a form post from the site itself through', function () {
      assert.equal(check({
        headers: {
          'content-type': FORM,
          origin: SITE
        }
      }), false);
      assert.equal(check({
        headers: {
          'content-type': FORM,
          'sec-fetch-site': 'same-origin'
        }
      }), false);
      assert.equal(check({
        headers: {
          'content-type': FORM,
          'sec-fetch-site': 'none'
        }
      }), false);
    });

    it('decides by Sec-Fetch-Site before Origin', function () {
      assert.equal(check({
        headers: {
          'content-type': FORM,
          'sec-fetch-site': 'same-origin',
          origin: 'https://evil.example'
        }
      }), false);
      assert.equal(check({
        headers: {
          'content-type': FORM,
          'sec-fetch-site': 'cross-site',
          origin: SITE
        }
      }), true);
    });

    it('lets a form post with neither header through (no browser sent it)', function () {
      assert.equal(check({ headers: { 'content-type': FORM } }), false);
    });

    it('lets a post with a content type no form can send through (CORS covers it)', function () {
      assert.equal(check({
        headers: {
          'content-type': 'application/json',
          origin: 'https://evil.example',
          'sec-fetch-site': 'cross-site'
        }
      }), false);
    });
  });

  describe('isOauthClientEndpoint', function () {
    it('matches the token, revoke and register endpoints', function () {
      for (const name of [ 'token', 'revoke', 'register' ]) {
        assert.equal(isOauthClientEndpoint(`/api/v1/@apostrophecms/oauth/${name}`), true, name);
        assert.equal(isOauthClientEndpoint(`/api/v1/@apostrophecms/oauth/${name}/`), true, `${name}/`);
      }
    });

    it('leaves out the approval form and everything else', function () {
      for (const path of [
        '/api/v1/@apostrophecms/oauth/authorize',
        '/api/v1/@apostrophecms/oauth/connections',
        '/api/v1/@apostrophecms/oauth/token/extra',
        '/api/v1/@apostrophecms/oauth/tokens',
        '/api/v1/@apostrophecms/oauth/',
        '/api/v1/@apostrophecms/login/login',
        '/fr/api/v1/@apostrophecms/oauth/token',
        '/x/api/v1/@apostrophecms/oauth/token',
        '/token'
      ]) {
        assert.equal(isOauthClientEndpoint(path), false, path);
      }
    });

    it('takes the prefix into account', function () {
      assert.equal(isOauthClientEndpoint('/site/api/v1/@apostrophecms/oauth/token', '/site'), true);
      assert.equal(isOauthClientEndpoint('/api/v1/@apostrophecms/oauth/token', '/site'), false);
    });
  });
});
