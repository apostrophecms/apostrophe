const t = require('../test-lib/test.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
// rawGet (raw node:http) lets this suite send a spoofed `Host` header, which
// the built-in fetch used by apos.http would drop as a forbidden header.
const { rawGet } = t;

// With no `baseUrl` and no locale hostname configured, `req.baseUrl` falls
// back to the request host. The pretty file URL route must never let that
// untrusted `Host` header choose where the server fetches the file from.
describe('Host header and the pretty file URL route', function() {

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
    assert.equal(response.body, attachmentData);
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

  it('should still serve the pretty file URL with a legitimate Host header', async function() {
    process.env.NODE_ENV = 'development';
    const response = await rawGet(apos, prettyUrl(), {
      Host: new URL(apos.http.getBase()).host
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers['content-type'], 'application/pdf');
    assert.equal(response.body, attachmentData);
  });

  it('should respond 404 when the upload is missing', async function() {
    fs.unlinkSync(attachmentPath);
    try {
      const response = await rawGet(apos, prettyUrl());
      assert.equal(response.status, 404);
    } finally {
      fs.writeFileSync(attachmentPath, attachmentData);
    }
  });

});
