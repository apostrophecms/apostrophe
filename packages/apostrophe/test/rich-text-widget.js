const assert = require('assert/strict');
const fs = require('fs');
const http = require('node:http');
const path = require('path');
const t = require('../test-lib/test.js');

describe('Rich Text Widget', function () {
  let apos;
  this.timeout(t.timeout);

  afterEach(function() {
    return t.destroy(apos);
  });

  it('should have rich text link types by default', async function () {
    apos = await t.create({
      root: module,
      modules: {}
    });

    const richText = apos.modules['@apostrophecms/rich-text-widget'];

    assert(richText.linkFields);
    assert(richText.linkFields.linkTo);
    assert.equal(richText.linkFields.linkTo.choices.length, 2);
    assert.deepEqual(richText.linkFields.linkTo.choices[0], {
      label: 'apostrophe:page',
      value: '@apostrophecms/any-page-type'
    });
    assert.deepEqual(richText.linkFields.linkTo.choices[1], {
      label: 'apostrophe:url',
      value: '_url'
    });
  });

  it('should support custom rich text link types', async function () {
    apos = await t.create({
      root: module,
      modules: {
        article: {
          extend: '@apostrophecms/piece-type',
          options: {
            label: 'Article'
          }
        },
        '@apostrophecms/rich-text-widget': {
          options: {
            linkWithType: [ '@apostrophecms/any-page-type', 'article' ]
          }
        }
      }
    });

    const richText = apos.modules['@apostrophecms/rich-text-widget'];

    assert(apos.modules.article);
    assert(richText.linkFields);
    assert(richText.linkFields.linkTo);
    assert.equal(richText.linkFields.linkTo.choices.length, 3);
    assert.deepEqual(richText.linkFields.linkTo.choices[0], {
      label: 'apostrophe:page',
      value: '@apostrophecms/any-page-type'
    });
    assert.deepEqual(richText.linkFields.linkTo.choices[1], {
      label: 'Article',
      value: 'article'
    });
    assert.deepEqual(richText.linkFields.linkTo.choices[2], {
      label: 'apostrophe:url',
      value: '_url'
    });
    // Shouls allow the HTML attributes in the schema
    const attributes = richText
      .toolbarToAllowedAttributes(richText.options.defaultOptions);

    assert(attributes.a.includes('target'));
  });

  it('should support link schema management and html attributes', async function () {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/rich-text-widget': {
          linkFields: {
            add: {
              notAnAttribute: {
                label: 'Not An Attribute',
                type: 'string'
              },
              ariaLabel: {
                label: 'Aria Label',
                type: 'string',
                htmlAttribute: 'aria-label'
              },
              dataFoo: {
                label: 'Data Foo',
                type: 'select',
                htmlAttribute: 'data-foo',
                choices: [
                  {
                    label: 'Foo',
                    value: 'foo'
                  },
                  {
                    label: 'Bar',
                    value: 'bar'
                  }
                ]
              },
              dataBool: {
                label: 'Data Bar',
                type: 'boolean',
                htmlAttribute: 'data-bool'
              },
              dataSingleChoice: {
                label: 'Data Choice',
                type: 'checkboxes',
                htmlAttribute: 'data-single-choice',
                choices: [
                  {
                    label: 'Foo',
                    value: 'foo'
                  }
                ]
              }
            },
            remove: [ 'target' ]
          }
        }
      }
    });

    const richText = apos.modules['@apostrophecms/rich-text-widget'];
    assert(richText.linkFields);
    assert(richText.linkFields.ariaLabel);
    assert(richText.linkFields.dataFoo);
    assert(richText.linkFields.dataBool);
    assert(richText.linkFields.dataSingleChoice);
    assert(richText.linkSchema.length > 0);

    const ariaLabel = richText.linkSchema.find(field => field.htmlAttribute === 'aria-label');
    const dataFoo = richText.linkSchema.find(field => field.htmlAttribute === 'data-foo');
    const dataBool = richText.linkSchema.find(field => field.htmlAttribute === 'data-bool');
    const dataSingleChoice = richText.linkSchema.find(field => field.htmlAttribute === 'data-single-choice');
    const target = richText.linkSchema.find(field => field.htmlAttribute === 'target');
    const notAttribute = richText.linkSchema.find(field => field.htmlAttribute === 'not-attribute');

    assert(ariaLabel);
    assert(dataFoo);
    assert(dataBool);
    assert(dataSingleChoice);
    assert.equal(typeof notAttribute, 'undefined');
    assert.equal(typeof target, 'undefined');

    // Allows the HTML attributes in the schema
    const attributes = richText
      .toolbarToAllowedAttributes(richText.options.defaultOptions);

    assert.equal(attributes.a.includes('target'), false);
    assert.equal(attributes.a.includes('aria-label'), true);
    assert.equal(attributes.a.includes('data-foo'), true);
    assert.equal(attributes.a.includes('data-bool'), true);
    assert.equal(attributes.a.includes('data-single-choice'), true);
  });

  it('should add images for testing', async function() {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/page': {
          options: {
            park: [
              {
                title: 'Test Page',
                type: 'rich-text-image-page',
                slug: '/rich-text-image-page',
                parkedId: 'rich-text-image-page'
              }
            ],
            types: [
              {
                name: 'rich-text-image-page',
                label: 'Rich Text Image Page'
              }
            ]
          }
        },
        'rich-text-image-page': {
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

    const req = apos.task.getReq();
    const base = apos.http.getBase();

    // add images with and without alt attributes:
    const image1 = await apos.image.insert(req, {
      _id: 'image-1:en:published',
      type: '@apostrophecms/image',
      slug: 'image-1',
      visibility: 'public',
      attachment: {
        _id: 'attachment-1',
        crop: null,
        group: 'images',
        name: 'attachment-1',
        title: 'Attachment 1',
        extension: 'jpg',
        type: 'attachment',
        archivedDocIds: [],
        length: 184317,
        md5: '816e2fe1190b7aa81ed26d8479e26181',
        width: 500,
        height: 400,
        landscape: true,
        used: true,
        utilized: true,
        archived: false
      },
      alt: 'Test Image 1'
    });
    const image2 = await apos.image.insert(req, {
      _id: 'image-2:en:published',
      type: '@apostrophecms/image',
      slug: 'image-2',
      visibility: 'public',
      attachment: {
        _id: 'attachment-2',
        crop: null,
        group: 'images',
        name: 'attachment-2',
        title: 'Attachment 2',
        extension: 'jpg',
        type: 'attachment',
        archivedDocIds: [],
        length: 184317,
        md5: '816e2fe1190b7aa81ed26d8479e26182',
        width: 500,
        height: 400,
        landscape: true,
        used: true,
        utilized: true,
        archived: false
      }
    });

    // update page with rich text widget containing images:
    const page = await apos.page.find(req, { slug: '/rich-text-image-page' }).toObject();
    page.main = {
      _id: 'area',
      metaType: 'area',
      items: [
        {
          _id: 'widget',
          metaType: 'widget',
          type: '@apostrophecms/rich-text',
          content: '<figure class="image-float-left"><img src="/api/v1/@apostrophecms/image/image-1/src" alt="Test Image 1"><figcaption></figcaption></figure><figure class="image-float-left"><img src="/api/v1/@apostrophecms/image/image-2/src" alt=""><figcaption></figcaption></figure>',
          imageIds: [ image1.aposDocId, image2.aposDocId ]
        }
      ]
    };
    await apos.page.update(req, page);

    // assert that alt attributes are present in the rendered HTML:
    const response1 = await fetch(`${base}/rich-text-image-page`, {
      method: 'GET'
    });
    const text1 = await response1.text();
    assert(text1.includes('src="/uploads/attachments/attachment-1-attachment-1.max.jpg" alt="Test Image 1"'));
    assert(text1.includes('src="/uploads/attachments/attachment-2-attachment-2.max.jpg" alt=""'));

    // update alt attributes:
    image1.alt = 'Updated Test Image 1';
    image2.alt = 'Updated Test Image 2';
    await apos.image.update(req, image1);
    await apos.image.update(req, image2);

    // re-fetch the page to check if the updated alt attributes are present:
    const response2 = await fetch(`${base}/rich-text-image-page`, {
      method: 'GET'
    });
    const text2 = await response2.text();
    assert(text2.includes('src="/uploads/attachments/attachment-1-attachment-1.max.jpg" alt="Updated Test Image 1"'));
    assert(text2.includes('src="/uploads/attachments/attachment-2-attachment-2.max.jpg" alt="Updated Test Image 2"'));
  });

  describe('sanitize-html warnings', function () {
    it('should log them as events, once each, rather than to the console', async function () {
      apos = await t.create({
        root: module,
        modules: {}
      });

      const manager = apos.modules['@apostrophecms/rich-text-widget'];
      const warnings = [];
      manager.logWarn = (...args) => warnings.push(args);

      const options = { allowedTags: [ 'style', 'p' ] };
      const html = manager.sanitizeHtml('<p>hello</p>', options);
      manager.sanitizeHtml('<p>again</p>', options);

      assert.equal(html, '<p>hello</p>');
      assert.equal(warnings.length, 1);
      const [ type, message ] = warnings[0];
      assert.equal(type, 'sanitize-html');
      assert(message.includes('`style`'));
    });
  });

  describe('image import allowlist (SSRF mitigation)', function () {
    let originalConsoleError;

    before(function () {
      // The sanitize method intentionally console.errors thrown errors to
      // surface stack traces during development; silence that noise during
      // these negative tests.
      // eslint-disable-next-line no-console
      originalConsoleError = console.error;
      // eslint-disable-next-line no-console
      console.error = () => {};
    });

    after(function () {
      // eslint-disable-next-line no-console
      console.error = originalConsoleError;
    });

    it('allows rich text HTML import without `<img>` tags even with no allowlist configured', async function () {
      apos = await t.create({
        root: module,
        modules: {}
      });

      const manager = apos.modules['@apostrophecms/rich-text-widget'];
      const req = apos.task.getReq();

      const output = await manager.sanitize(req, {
        type: '@apostrophecms/rich-text',
        content: '<p>seed</p>',
        import: {
          html: '<p>Hello <strong>world</strong></p>'
        }
      }, {});

      assert.match(output.content, /Hello/);
    });

    it('rejects an image fetch for a hostname not in the allowlist and never calls fetch', async function () {
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/rich-text-widget': {
            options: {
              imageImportAllowedHostnames: [ 'images.example.com' ]
            }
          }
        }
      });

      const manager = apos.modules['@apostrophecms/rich-text-widget'];
      const req = apos.task.getReq();

      const originalFetch = global.fetch;
      let fetchCalled = false;
      global.fetch = async () => {
        fetchCalled = true;
        throw new Error('fetch should not be called');
      };

      try {
        await assert.rejects(
          () => manager.sanitize(req, {
            type: '@apostrophecms/rich-text',
            content: '<p>seed</p>',
            import: {
              html: '<img src="http://127.0.0.1:7777/secret.png">',
              baseUrl: 'http://127.0.0.1:7777'
            }
          }, {}),
          (err) => {
            assert.equal(err.name, 'forbidden');
            assert.match(err.message, /127\.0\.0\.1/);
            assert.match(err.message, /imageImportAllowedHostnames/);
            return true;
          }
        );
      } finally {
        global.fetch = originalFetch;
      }

      assert.equal(fetchCalled, false);
    });

    it('rejects rich text HTML import for non-http(s) protocols even if hostname matches', async function () {
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/rich-text-widget': {
            options: {
              imageImportAllowedHostnames: [ 'localhost' ]
            }
          }
        }
      });

      const manager = apos.modules['@apostrophecms/rich-text-widget'];
      const req = apos.task.getReq();

      await assert.rejects(
        () => manager.sanitize(req, {
          type: '@apostrophecms/rich-text',
          content: '<p>seed</p>',
          import: {
            html: '<img src="file:///etc/passwd">',
            baseUrl: 'file://localhost'
          }
        }, {}),
        (err) => {
          assert.equal(err.name, 'forbidden');
          return true;
        }
      );
    });

    it('proceeds to fetch when import URL hostname is on the allowlist', async function () {
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/rich-text-widget': {
            options: {
              imageImportAllowedHostnames: [ 'images.example.com' ]
            }
          }
        }
      });

      const manager = apos.modules['@apostrophecms/rich-text-widget'];
      const req = apos.task.getReq();

      const originalFetch = global.fetch;
      const fetchedUrls = [];
      // Throw a unique marker error from inside fetch. If the allowlist
      // passes, the marker error propagates; if the allowlist rejects, we
      // would see a `forbidden` error instead.
      const marker = new Error('FETCH_REACHED');
      marker.name = 'FetchReached';
      global.fetch = async (url) => {
        fetchedUrls.push(url.toString());
        throw marker;
      };

      try {
        await assert.rejects(
          () => manager.sanitize(req, {
            type: '@apostrophecms/rich-text',
            content: '<p>seed</p>',
            import: {
              html: '<img src="https://images.example.com/foo.png">',
              baseUrl: 'https://images.example.com'
            }
          }, {}),
          (err) => err.name === 'FetchReached'
        );
      } finally {
        global.fetch = originalFetch;
      }

      assert.deepEqual(fetchedUrls, [ 'https://images.example.com/foo.png' ]);
    });

    it('helper methods reflect option configuration', async function () {
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/rich-text-widget': {
            options: {
              imageImportAllowedHostnames: [ 'Images.Example.com', '', null, 'cdn.example.com' ]
            }
          }
        }
      });

      const manager = apos.modules['@apostrophecms/rich-text-widget'];

      assert.deepEqual(
        manager.getImageImportAllowedHostnames(),
        [ 'images.example.com', 'cdn.example.com' ]
      );

      const allowed = manager.getImageImportAllowedHostnames();
      assert.equal(
        manager.isImageImportHostnameAllowed(new URL('https://images.example.com/foo.png'), allowed),
        true
      );
      assert.equal(
        manager.isImageImportHostnameAllowed(new URL('https://IMAGES.example.com/foo.png'), allowed),
        true
      );
      assert.equal(
        manager.isImageImportHostnameAllowed(new URL('https://attacker.example.com/foo.png'), allowed),
        false
      );
      assert.equal(
        manager.isImageImportHostnameAllowed(new URL('file:///etc/passwd'), allowed),
        false
      );
    });

    describe('redirects and permissions', function () {
      // `127.0.0.1` is on the allowlist, `localhost` is not, and both reach
      // the same test server, which counts the requests made to each path
      let server;
      let port;
      let hits;

      before(async function () {
        server = http.createServer((req, res) => {
          const { pathname } = new URL(req.url, 'http://127.0.0.1');
          hits[pathname] = (hits[pathname] || 0) + 1;
          const redirects = {
            '/to-disallowed.jpg': [ 302, `http://localhost:${port}/internal` ],
            '/chain.jpg': [ 307, '/to-disallowed.jpg' ],
            '/to-allowed.jpg': [ 301, '/image.jpg' ],
            '/loop.jpg': [ 302, '/loop.jpg' ],
            '/empty-location.jpg': [ 302, '' ],
            '/with-credentials.jpg': [ 308, `http://user:secret@127.0.0.1:${port}/image.jpg` ],
            // The raw UTF-8 bytes of `/café.jpg`, and the same path percent-encoded
            '/utf8-location.jpg': [ 302, Buffer.from('/café.jpg').toString('latin1') ],
            '/encoded-location.jpg': [ 302, '/caf%C3%A9.jpg' ]
          };
          // `/hops/<n>.jpg` takes n redirects to reach the image
          const hops = pathname.match(/^\/hops\/(\d+)\.jpg$/);
          if (hops && hops[1] !== '0') {
            redirects[pathname] = [ 302, `/hops/${hops[1] - 1}.jpg` ];
          }
          const image = () => fs.createReadStream(path.join(__dirname, 'public/test-image.jpg')).pipe(res);
          if (redirects[pathname]) {
            const [ status, location ] = redirects[pathname];
            res.writeHead(status, { Location: location });
            return res.end();
          }
          if ((pathname === '/image.jpg') || (pathname === '/caf%C3%A9.jpg') || hops) {
            res.writeHead(200, { 'Content-Type': 'image/jpeg' });
            return image();
          }
          if (pathname === '/multiple-choices.jpg') {
            // Not a redirect status for fetch, so this is the response
            res.writeHead(300, {
              Location: '/internal',
              'Content-Type': 'image/jpeg'
            });
            return image();
          }
          res.end('internal');
        });
        await new Promise(resolve => server.listen(0, resolve));
        port = server.address().port;
      });

      after(function () {
        server.close();
      });

      beforeEach(async function () {
        hits = {};
        apos = await t.create({
          root: module,
          modules: {
            '@apostrophecms/rich-text-widget': {
              options: {
                imageImportAllowedHostnames: [ '127.0.0.1' ]
              }
            }
          }
        });
      });

      function importImage(req, src) {
        return apos.modules['@apostrophecms/rich-text-widget'].sanitize(req, {
          type: '@apostrophecms/rich-text',
          content: '<p>seed</p>',
          import: {
            html: `<img src="${src}">`,
            baseUrl: `http://127.0.0.1:${port}`
          }
        }, {});
      }

      it('does not request a disallowed hostname an allowed one redirects to', async function () {
        await assert.rejects(
          () => importImage(apos.task.getReq(), '/to-disallowed.jpg'),
          (err) => {
            assert.equal(err.name, 'forbidden');
            assert.match(err.message, /disallowed hostname "localhost"/);
            return true;
          }
        );
        assert.equal(hits['/to-disallowed.jpg'], 1);
        assert.equal(hits['/internal'], undefined);
      });

      it('checks every redirect in a chain against the allowlist', async function () {
        await assert.rejects(
          () => importImage(apos.task.getReq(), '/chain.jpg'),
          (err) => err.name === 'forbidden'
        );
        assert.equal(hits['/chain.jpg'], 1);
        assert.equal(hits['/to-disallowed.jpg'], 1);
        assert.equal(hits['/internal'], undefined);
      });

      it('follows a redirect to an allowed hostname and imports the image', async function () {
        const output = await importImage(apos.task.getReq(), '/to-allowed.jpg');
        assert.equal(hits['/image.jpg'], 1);
        assert.equal(output.imageIds.length, 1);
      });

      it('follows up to 20 redirects, as fetch does', async function () {
        const output = await importImage(apos.task.getReq(), '/hops/20.jpg');
        assert.equal(hits['/hops/0.jpg'], 1);
        assert.equal(output.imageIds.length, 1);
      });

      it('stops following a redirect loop without logging the image URL', async function () {
        await assert.rejects(
          () => importImage(apos.task.getReq(), '/loop.jpg?token=secret'),
          (err) => {
            assert.equal(err.name, 'invalid');
            assert.match(err.message, /Too many redirects/);
            assert.doesNotMatch(err.message, /secret/);
            return true;
          }
        );
        assert.equal(hits['/loop.jpg'], 21);
      });

      it('treats an empty Location as a redirect to the same URL', async function () {
        await assert.rejects(
          () => importImage(apos.task.getReq(), '/empty-location.jpg'),
          (err) => err.name === 'invalid'
        );
        assert.equal(hits['/empty-location.jpg'], 21);
      });

      it('does not follow a Location on a status fetch does not redirect for', async function () {
        const output = await importImage(apos.task.getReq(), '/multiple-choices.jpg');
        assert.equal(hits['/internal'], undefined);
        assert.equal(output.imageIds.length, 1);
      });

      for (const kind of [ 'utf8', 'encoded' ]) {
        it(`follows a ${kind} Location to the path fetch would request`, async function () {
          const output = await importImage(apos.task.getReq(), `/${kind}-location.jpg`);
          assert.equal(hits['/caf%C3%A9.jpg'], 1);
          assert.equal(output.imageIds.length, 1);
        });
      }

      it('refuses a redirect to a URL with credentials without requesting it', async function () {
        await assert.rejects(
          () => importImage(apos.task.getReq(), '/with-credentials.jpg'),
          (err) => {
            assert.equal(err.name, 'forbidden');
            assert.doesNotMatch(err.message, /secret/);
            return true;
          }
        );
        assert.equal(hits['/image.jpg'], undefined);
      });

      it('fetches nothing for a user who may not upload attachments', async function () {
        await assert.rejects(
          () => importImage(apos.task.getAnonReq(), '/image.jpg'),
          (err) => err.name === 'forbidden'
        );
        assert.deepEqual(hits, {});
      });
    });
  });

  describe('permalinks', function () {
    let richText;

    beforeEach(async function () {
      apos = await t.create({
        root: module,
        modules: {}
      });
      richText = apos.modules['@apostrophecms/rich-text-widget'];
    });

    // `_relatedDocs` is what the widget carries for the docs its permalinks
    // point to, and what `linkPermalinks` reads
    const widget = (...docs) => ({ _relatedDocs: docs });
    const contact = {
      aposDocId: 'ctcttcttcttcttcttcttcttc',
      _url: '/contact',
      title: 'Contact Us'
    };
    const about = {
      aposDocId: 'abtabtabtabtabtabtabtabt',
      _url: '/about',
      title: 'About'
    };
    const permalink = (doc, updateTitle) =>
      `#apostrophe-permalink-${doc.aposDocId}?updateTitle=${updateTitle}`;

    it('should quote the href it substitutes for a permalink', function () {
      assert.equal(
        richText.linkPermalinks(
          widget(contact),
          `<p><a href="${permalink(contact, 0)}">Read this</a></p>`
        ),
        '<p><a href="/contact">Read this</a></p>'
      );
    });

    it('should quote the href when it updates the title too', function () {
      assert.equal(
        richText.linkPermalinks(
          widget(contact),
          `<p><a href="${permalink(contact, 1)}">Stale Title</a></p>`
        ),
        '<p><a href="/contact">Contact Us</a></p>'
      );
    });

    it('should quote every href when one document has several permalinks', function () {
      assert.equal(
        richText.linkPermalinks(
          widget(contact, about),
          `<p><a href="${permalink(contact, 0)}">One</a> and ` +
            `<a href="${permalink(about, 0)}">Two</a> and ` +
            `<a href="${permalink(contact, 1)}">Three</a></p>`
        ),
        '<p><a href="/contact">One</a> and ' +
          '<a href="/about">Two</a> and ' +
          '<a href="/contact">Contact Us</a></p>'
      );
    });

    it('should not let a url with a space break out of the attribute', function () {
      // Unquoted, `href=/a b` makes `b` an attribute of its own, which is how
      // an unquoted substitution stops being merely invalid and starts
      // changing the markup
      const spaced = {
        aposDocId: 'spcspcspcspcspcspcspcspc',
        _url: '/a b',
        title: 'Spaced'
      };
      assert.equal(
        richText.linkPermalinks(
          widget(spaced),
          `<p><a href="${permalink(spaced, 0)}">Link</a></p>`
        ),
        '<p><a href="/a b">Link</a></p>'
      );
    });

    it('should leave other attributes of the anchor alone', function () {
      assert.equal(
        richText.linkPermalinks(
          widget(contact),
          `<p><a href="${permalink(contact, 0)}" target="_blank" rel="noopener">Link</a></p>`
        ),
        '<p><a href="/contact" target="_blank" rel="noopener">Link</a></p>'
      );
    });

    it('should leave a permalink alone when its document is not related', function () {
      const content = `<p><a href="${permalink(contact, 0)}">Link</a></p>`;
      assert.equal(richText.linkPermalinks(widget(about), content), content);
    });

    it('should replace formatted link text entirely when updating the title', function () {
      assert.equal(
        richText.linkPermalinks(
          widget(contact),
          `<p><a href="${permalink(contact, 1)}"><strong>Stale</strong></a> after</p>`
        ),
        '<p><a href="/contact">Contact Us</a> after</p>'
      );
    });

    it('should replace partly formatted link text entirely when updating the title', function () {
      assert.equal(
        richText.linkPermalinks(
          widget(contact),
          `<p><a href="${permalink(contact, 1)}">Old <em>stale</em> text</a> after</p>`
        ),
        '<p><a href="/contact">Contact Us</a> after</p>'
      );
    });

    it('should keep formatted link text when not updating the title', function () {
      assert.equal(
        richText.linkPermalinks(
          widget(contact),
          `<p><a href="${permalink(contact, 0)}"><strong>Keep</strong> me</a></p>`
        ),
        '<p><a href="/contact"><strong>Keep</strong> me</a></p>'
      );
    });
  });
});
