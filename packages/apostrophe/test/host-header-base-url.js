const t = require('../test-lib/test.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
// rawGet (raw node:http) lets this suite send a spoofed `Host` header, which
// the built-in fetch used by apos.http would drop as a forbidden header.
const { rawGet } = t;

// With no `baseUrl` and no locale hostname configured, `req.baseUrl` falls
// back to the request host. That fallback must only ever be a host and
// optional port: a `Host` header carrying a path or query must not reach
// it, otherwise self-requests such as the pretty file URL proxy can be
// steered at an arbitrary path on another server.
describe('Host header in the base URL fallback', function() {

  this.timeout(t.timeout);

  let apos;
  let internal;
  let internalPort;
  const internalRequests = [];
  const nodeEnv = process.env.NODE_ENV;
  const attachment = {
    type: 'attachment',
    _id: 'host-header-base-url',
    name: 'public-file',
    extension: 'pdf'
  };
  const attachmentData = 'PUBLIC_ATTACHMENT_BODY';
  const attachmentPath = `${__dirname}/public/uploads/attachments/${attachment._id}-${attachment.name}.${attachment.extension}`;

  before(async function() {
    internal = http.createServer((req, res) => {
      internalRequests.push(req.url);
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('INTERNAL_SECRET');
    });
    await new Promise(resolve => internal.listen(0, '127.0.0.1', resolve));
    internalPort = internal.address().port;

    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/file': {
          options: {
            prettyUrls: true
          }
        },
        'base-url-echo': {
          apiRoutes(self) {
            return {
              get: {
                echo(req) {
                  return {
                    baseUrl: req.baseUrl
                  };
                }
              }
            };
          }
        }
      }
    });
    assert(!apos.baseUrl);

    fs.mkdirSync(`${__dirname}/public/uploads/attachments`, { recursive: true });
    fs.writeFileSync(attachmentPath, attachmentData);
    await apos.file.insert(apos.task.getReq(), {
      type: '@apostrophecms/file',
      slug: 'file-host-header-base-url',
      visibility: 'public',
      attachment
    });
  });

  after(async function() {
    process.env.NODE_ENV = nodeEnv;
    try {
      fs.unlinkSync(attachmentPath);
    } catch (e) {
      // Already gone
    }
    await new Promise(resolve => internal.close(resolve));
    return t.destroy(apos);
  });

  afterEach(function() {
    process.env.NODE_ENV = nodeEnv;
    internalRequests.length = 0;
  });

  async function baseUrlFor(host) {
    const response = await rawGet(apos, '/api/v1/base-url-echo/echo', { Host: host });
    assert.equal(response.status, 200);
    return JSON.parse(response.body).baseUrl;
  }

  function prettyUrl() {
    return `/files/host-header-base-url.${attachment.extension}`;
  }

  it('should not let a Host header path steer the pretty file URL proxy', async function() {
    process.env.NODE_ENV = 'development';
    const response = await rawGet(apos, prettyUrl(), {
      Host: `127.0.0.1:${internalPort}/internal/secret?`
    });
    assert.deepEqual(internalRequests, []);
    assert.doesNotMatch(response.body, /INTERNAL_SECRET/);
  });

  it('should not let a well-formed Host header choose the pretty file URL upstream', async function() {
    for (const env of [ 'development', 'production' ]) {
      process.env.NODE_ENV = env;
      const response = await rawGet(apos, prettyUrl(), {
        Host: `127.0.0.1:${internalPort}`
      });
      assert.deepEqual(internalRequests, [], `in ${env}`);
      assert.equal(response.status, 200, `in ${env}`);
      assert.equal(response.body, attachmentData, `in ${env}`);
    }
  });

  it('should not put a Host header path or query in the base URL (development)', async function() {
    process.env.NODE_ENV = 'development';
    for (const host of [
      'example.com/internal/secret?',
      'example.com?x=',
      'example.com#x',
      'example.com:3000/x',
      'user@example.com',
      'example.com\\x'
    ]) {
      const baseUrl = await baseUrlFor(host);
      assert.doesNotMatch(baseUrl, /example\.com/, `for Host ${host}`);
    }
  });

  it('should not put a Host header path or query in the base URL (production)', async function() {
    process.env.NODE_ENV = 'production';
    for (const host of [
      'example.com/internal/secret?',
      'example.com?x=',
      'example.com#x',
      'user@example.com'
    ]) {
      const baseUrl = await baseUrlFor(host);
      assert.doesNotMatch(baseUrl, /example\.com/, `for Host ${host}`);
    }
  });

  it('should keep legitimate hosts in the base URL (development)', async function() {
    process.env.NODE_ENV = 'development';
    for (const host of [
      'example.com',
      'example.com:3000',
      'xn--bcher-kva.example:8080',
      '127.0.0.1:3000',
      '[::1]:3000',
      '[2001:db8::1]'
    ]) {
      assert.equal(await baseUrlFor(host), `http://${host}`);
    }
  });

  it('should keep legitimate hosts in the base URL (production)', async function() {
    process.env.NODE_ENV = 'production';
    assert.equal(await baseUrlFor('example.com:3000'), 'http://example.com');
    assert.equal(await baseUrlFor('xn--bcher-kva.example'), 'http://xn--bcher-kva.example');
    assert.equal(await baseUrlFor('[::1]:3000'), 'http://[::1]');
  });

  it('should still serve the pretty file URL with a legitimate Host header', async function() {
    process.env.NODE_ENV = 'development';
    const response = await rawGet(apos, prettyUrl(), {
      Host: new URL(apos.http.getBase()).host
    });
    assert.equal(response.status, 200);
    assert.equal(response.body, attachmentData);
  });

});
