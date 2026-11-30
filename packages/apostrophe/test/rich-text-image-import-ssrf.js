const t = require('../test-lib/test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');

const jpg = fs.readFileSync(`${__dirname}/public/test-image.jpg`);

// Rich text image import must only fetch from hosts in
// `imageImportAllowedHostnames`, including after redirects, and must not
// fetch anything for a request that is not allowed to upload.
describe('Rich text image import: permissions and redirects', function() {

  this.timeout(t.timeout);

  let apos;
  let allowed;
  let allowedPort;
  let internal;
  let internalPort;
  const allowedRequests = [];
  const internalRequests = [];
  let areaFieldId;
  let originalConsoleError;

  function listen(server, port, host) {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
  }

  before(async function() {
    // The sanitize method console.errors thrown errors, silence that noise
    // eslint-disable-next-line no-console
    originalConsoleError = console.error;
    // eslint-disable-next-line no-console
    console.error = () => {};

    // "Internal" server, reached by the name `localhost`, which is not on the
    // allowlist. Listen on both loopback addresses so `localhost` reaches it
    // whichever way it resolves.
    const internalHandler = (req, res) => {
      internalRequests.push(req.url);
      res.writeHead(200, { 'content-type': 'image/jpeg' });
      res.end(jpg);
    };
    internal = [ http.createServer(internalHandler) ];
    await listen(internal[0], 0, '127.0.0.1');
    internalPort = internal[0].address().port;
    const internal6 = http.createServer(internalHandler);
    try {
      await listen(internal6, internalPort, '::1');
      internal.push(internal6);
    } catch (e) {
      // No IPv6 loopback here, `localhost` resolves to 127.0.0.1
    }

    // Allowed server (`127.0.0.1` is on the allowlist)
    allowed = http.createServer((req, res) => {
      allowedRequests.push(req.url);
      if (req.url === '/to-internal.jpg') {
        res.writeHead(302, { location: `http://localhost:${internalPort}/secret.jpg` });
        return res.end();
      }
      if (req.url === '/to-allowed.jpg') {
        res.writeHead(302, { location: '/image.jpg' });
        return res.end();
      }
      if (req.url === '/loop.jpg') {
        res.writeHead(302, { location: '/loop.jpg' });
        return res.end();
      }
      res.writeHead(200, { 'content-type': 'image/jpeg' });
      res.end(jpg);
    });
    await listen(allowed, 0, '127.0.0.1');
    allowedPort = allowed.address().port;

    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/rich-text-widget': {
          options: {
            imageImportAllowedHostnames: [ '127.0.0.1' ]
          }
        },
        'import-page': {
          extend: '@apostrophecms/page-type',
          fields: {
            add: {
              main: {
                type: 'area',
                options: {
                  widgets: {
                    '@apostrophecms/rich-text': {}
                  }
                }
              }
            }
          }
        }
      }
    });
    areaFieldId = apos.modules['import-page'].schema
      .find(field => field.name === 'main')._id;
  });

  after(async function() {
    // eslint-disable-next-line no-console
    console.error = originalConsoleError;
    await Promise.all([ allowed, ...internal ].map(
      server => new Promise(resolve => server.close(resolve))
    ));
    return t.destroy(apos);
  });

  afterEach(function() {
    allowedRequests.length = 0;
    internalRequests.length = 0;
  });

  function widget(path) {
    return {
      type: '@apostrophecms/rich-text',
      content: '<p>seed</p>',
      import: {
        baseUrl: `http://127.0.0.1:${allowedPort}/`,
        html: `<img src="http://127.0.0.1:${allowedPort}${path}">`
      }
    };
  }

  function sanitize(path) {
    const manager = apos.modules['@apostrophecms/rich-text-widget'];
    return manager.sanitize(apos.task.getReq(), widget(path), {});
  }

  it('should not fetch anything for a logged out validate-widget request', async function() {
    const jar = apos.http.jar();
    await apos.http.get('/', { jar });
    await assert.rejects(
      apos.http.post('/api/v1/@apostrophecms/area/validate-widget', {
        jar,
        body: {
          areaFieldId,
          type: '@apostrophecms/rich-text',
          widget: widget('/image.jpg')
        }
      }),
      err => err.status === 403
    );
    assert.deepEqual(allowedRequests, []);
    assert.deepEqual(internalRequests, []);
  });

  it('should not follow a redirect to a host that is not on the allowlist', async function() {
    await assert.rejects(
      sanitize('/to-internal.jpg'),
      err => {
        assert.equal(err.name, 'forbidden');
        assert.match(err.message, /localhost/);
        return true;
      }
    );
    assert.deepEqual(allowedRequests, [ '/to-internal.jpg' ]);
    assert.deepEqual(internalRequests, []);
  });

  it('should follow a redirect to a host on the allowlist', async function() {
    const output = await sanitize('/to-allowed.jpg');
    assert.deepEqual(allowedRequests, [ '/to-allowed.jpg', '/image.jpg' ]);
    assert.equal(output.imageIds.length, 1);
  });

  it('should give up on a redirect loop', async function() {
    await assert.rejects(sanitize('/loop.jpg'));
    assert(allowedRequests.length > 1);
    assert(allowedRequests.length <= 21);
    assert.deepEqual(internalRequests, []);
  });

  it('should import an image from a host on the allowlist', async function() {
    const output = await sanitize('/image.jpg');
    assert.deepEqual(allowedRequests, [ '/image.jpg' ]);
    assert.equal(output.imageIds.length, 1);
  });

});
