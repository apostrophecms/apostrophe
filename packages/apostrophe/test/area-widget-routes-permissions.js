const t = require('../test-lib/test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');

const jpg = fs.readFileSync(`${__dirname}/public/test-image.jpg`);

// The widget validation and rendering routes exist for the editing UI, so
// they are only available to users who can view drafts. Their sanitization
// can do expensive work, such as fetching images for rich text HTML import.
describe('Area widget routes: permissions', function() {

  this.timeout(t.timeout);

  let apos;
  let server;
  let port;
  const requests = [];
  let areaFieldId;
  let originalConsoleError;

  before(async function() {
    // The sanitize method console.errors thrown errors, silence that noise
    // eslint-disable-next-line no-console
    originalConsoleError = console.error;
    // eslint-disable-next-line no-console
    console.error = () => {};

    server = http.createServer((req, res) => {
      requests.push(req.url);
      res.writeHead(200, { 'content-type': 'image/jpeg' });
      res.end(jpg);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;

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
    await t.createUser(apos, 'contributor');
  });

  after(async function() {
    // eslint-disable-next-line no-console
    console.error = originalConsoleError;
    await new Promise(resolve => server.close(resolve));
    return t.destroy(apos);
  });

  afterEach(function() {
    requests.length = 0;
  });

  function plainWidget() {
    return {
      type: '@apostrophecms/rich-text',
      content: '<p>Hello</p>'
    };
  }

  function importWidget() {
    return {
      type: '@apostrophecms/rich-text',
      content: '<p>seed</p>',
      import: {
        baseUrl: `http://127.0.0.1:${port}/`,
        html: `<img src="http://127.0.0.1:${port}/image.jpg">`
      }
    };
  }

  async function loggedOutJar() {
    const jar = apos.http.jar();
    await apos.http.get('/', { jar });
    return jar;
  }

  function post(route, jar, widget) {
    return apos.http.post(`/api/v1/@apostrophecms/area/${route}`, {
      jar,
      body: {
        areaFieldId,
        type: '@apostrophecms/rich-text',
        widget
      }
    });
  }

  it('should refuse validate-widget for a logged out visitor', async function() {
    const jar = await loggedOutJar();
    await assert.rejects(
      post('validate-widget', jar, plainWidget()),
      err => err.status === 403
    );
  });

  it('should refuse render-widget for a logged out visitor', async function() {
    const jar = await loggedOutJar();
    await assert.rejects(
      post('render-widget', jar, plainWidget()),
      err => err.status === 403
    );
  });

  it('should not fetch images for a logged out validate-widget request', async function() {
    const jar = await loggedOutJar();
    await assert.rejects(
      post('validate-widget', jar, importWidget()),
      err => err.status === 403
    );
    assert.deepEqual(requests, []);
  });

  it('should validate a widget for a user who can view drafts', async function() {
    const jar = await t.loginAs(apos, 'contributor');
    // Pick up the CSRF cookie
    await apos.http.get('/', { jar });
    const { widget } = await post('validate-widget', jar, plainWidget());
    assert.match(widget.content, /Hello/);
  });

  it('should still import images for a user who can upload them', async function() {
    const manager = apos.modules['@apostrophecms/rich-text-widget'];
    const output = await manager.sanitize(apos.task.getReq(), importWidget(), {});
    assert.deepEqual(requests, [ '/image.jpg' ]);
    assert.equal(output.imageIds.length, 1);
  });

});
