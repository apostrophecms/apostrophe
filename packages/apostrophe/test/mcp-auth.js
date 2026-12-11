const assert = require('assert').strict;
const t = require('../test-lib/test.js');
const {
  BASE_URL, PATH, USERNAME, createMcpApos, getToken, getUrl, initializeMessage, post
} = require('./utils/mcp.js');

// An MCP request acts as its bearer token's user and nothing else: the
// express module's login-token check skips the route, the session cookie is
// dropped, and the token is read from the `Authorization` header only. These
// tests use an OAuth token; test/mcp-oauth.js covers OAuth's tokens
// further, and test/mcp-api-keys.js the `apiKeys` option.

// The OAuth server's 401 for the route: it points the tool at the route's
// metadata. `error` only when a token was sent (RFC 6750)
function challenge(error) {
  return [
    `Bearer resource_metadata="${BASE_URL}/.well-known/oauth-protected-resource${PATH}"`,
    'scope="content"',
    ...(error ? [ `error="${error}"` ] : [])
  ].join(', ');
}

describe('MCP: bearer tokens', function () {
  this.timeout(t.timeout);

  let apos;
  // The `req.user` of each request that reached the SDK's server factory
  let seen;

  before(async function () {
    apos = await createMcpApos(module);
    const createServer = apos.modules['@apostrophecms/mcp'].createServer;
    apos.modules['@apostrophecms/mcp'].createServer = (req) => {
      seen.push(req.user);
      return createServer(req);
    };
  });

  beforeEach(function () {
    seen = [];
  });

  after(async function () {
    await t.destroy(apos);
  });

  it('acts as the token\'s user', async function () {
    const response = await post(apos);
    assert.equal(response.status, 200);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].username, USERNAME);
  });

  it('refuses any other bearer token with a 401 the route answers', async function () {
    const response = await post(apos, { authorization: 'Bearer some-oauth-access-token' });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('www-authenticate'), challenge('invalid_token'));
    assert.deepEqual(seen, []);
  });

  it('refuses a request with no bearer token', async function () {
    const response = await post(apos, { authorization: null });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('www-authenticate'), challenge());
    assert.deepEqual(seen, []);
  });

  it('takes no identity from a login session', async function () {
    const jar = await t.loginAs(apos, USERNAME);
    const cookie = jar.getCookieStringSync(getUrl(apos, '/'));
    const response = await post(apos, {
      authorization: null,
      cookie
    });
    assert.equal(response.status, 401);
    assert.deepEqual(seen, []);
  });

  it('takes no token from the query string', async function () {
    const response = await post(
      apos,
      { authorization: null },
      initializeMessage(),
      `${PATH}?access_token=${getToken(apos)}`
    );
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('www-authenticate'), challenge());
    assert.deepEqual(seen, []);
  });

  it('takes no token from the body', async function () {
    const response = await post(apos, { authorization: null }, {
      ...initializeMessage(),
      access_token: getToken(apos)
    });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('www-authenticate'), challenge());
    assert.deepEqual(seen, []);
  });

  it('takes a lowercase "bearer" scheme', async function () {
    const response = await post(apos, { authorization: `bearer ${getToken(apos)}` });
    assert.equal(response.status, 200);
    assert.equal(seen[0].username, USERNAME);
  });

  it('leaves other routes to the express module\'s login-token check', async function () {
    const response = await fetch(getUrl(apos, '/api/v1/@apostrophecms/page'), {
      headers: { authorization: `Bearer ${getToken(apos)}` }
    });
    assert.equal(response.status, 401);
  });
});

// A site may have express-bearer-token read login tokens from a cookie. The
// browser sends that cookie by itself, so the route, exempt from the CSRF check, must not
// take it as identity.
describe('MCP: bearer tokens on a site that reads them from a cookie', function () {
  this.timeout(t.timeout);

  let apos;

  before(async function () {
    apos = await createMcpApos(module, {
      modules: {
        '@apostrophecms/express': {
          options: {
            expressBearerToken: { cookie: { key: 'access_token' } }
          }
        }
      }
    });
  });

  after(async function () {
    await t.destroy(apos);
  });

  it('takes no token from the cookie', async function () {
    const response = await post(apos, {
      authorization: null,
      cookie: `access_token=${getToken(apos)}`
    });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('www-authenticate'), challenge());
  });
});

// A valid token is not enough: the route serves those who work on content
describe('MCP: a guest\'s bearer token', function () {
  this.timeout(t.timeout);

  let apos;

  before(async function () {
    apos = await createMcpApos(module, { role: 'guest' });
  });

  after(async function () {
    await t.destroy(apos);
  });

  it('is refused with a 403: a user who can\'t view drafts may not use the server', async function () {
    const created = [];
    const createServer = apos.modules['@apostrophecms/mcp'].createServer;
    apos.modules['@apostrophecms/mcp'].createServer = (req) => {
      created.push(req.user);
      return createServer(req);
    };
    const response = await post(apos);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).name, 'forbidden');
    assert.deepEqual(created, []);
  });
});
