const assert = require('assert').strict;
const t = require('apostrophe/test-lib/util.js');

describe('@apostrophecms/redirect', function () {
  let apos;
  let redirectModule;
  let server;

  this.timeout(t.timeout);

  after(async function() {
    await t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module,
      testModule: true,
      modules: getAppConfig()
    });

    redirectModule = apos.modules['@apostrophecms/redirect'];
    server = apos.modules['@apostrophecms/express'].server;
    await insertPages(apos);
  });

  this.afterEach(async function() {
    await apos.doc.db.deleteMany({ type: '@apostrophecms/redirect' });
  });

  it('requires the admin role to create or publish redirects by default', function() {
    const editorReq = apos.task.getReq({ role: 'editor' });
    const adminReq = apos.task.getReq({ role: 'admin' });
    const type = '@apostrophecms/redirect';

    assert.equal(apos.permission.can(editorReq, 'create', type, 'draft'), false);
    assert.equal(apos.permission.can(editorReq, 'publish', type), false);
    assert.equal(apos.permission.can(adminReq, 'create', type, 'draft'), true);
    assert.equal(apos.permission.can(adminReq, 'publish', type), true);
  });

  it('should allow to redirect to external URLs', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    await redirectModule.insert(req, {
      ...instance,
      title: 'external redirect',
      urlType: 'external',
      redirectSlug: '/page-1',
      externalUrl: `http://localhost:${server.address().port}/page-2`
    });
    const redirected = await apos.http.get(`http://localhost:${server.address().port}/page-1`);

    assert.equal(redirected, '<title>page 2</title>\n');
  });

  it('should allow to redirect to external URLs when the initial slug is UTF8', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    await redirectModule.insert(req, {
      ...instance,
      title: 'external redirect',
      urlType: 'external',
      redirectSlug: '/page-✅',
      externalUrl: `http://localhost:${server.address().port}/page-2`
    });
    const redirected = await apos.http.get(`http://localhost:${server.address().port}/page-✅`);

    assert.equal(redirected, '<title>page 2</title>\n');
  });

  it('should prevent insertion of infinite redirects to external URLs', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    const actual = async () => redirectModule.insert(req, {
      ...instance,
      title: 'infinite redirect',
      urlType: 'external',
      redirectSlug: '/page-1',
      externalUrl: '/page-1'
    });
    const expected = {
      name: 'invalid',
      message: 'Infinite redirect: Old URL cannot be the same as URL'
    };

    await assert.rejects(actual, expected);
  });

  it('should prevent insertion of infinite redirects to external URLs including UTF8', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    const actual = async () => redirectModule.insert(req, {
      ...instance,
      title: 'infinite redirect',
      urlType: 'external',
      redirectSlug: '/page-✅',
      externalUrl: '/page-✅'
    });
    const expected = {
      name: 'invalid',
      message: 'Infinite redirect: Old URL cannot be the same as URL'
    };

    await assert.rejects(actual, expected);
  });

  it('should prevent update if infinite redirect to external URLs is detected', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    const { _id } = await redirectModule.insert(req, {
      ...instance,
      title: 'infinite redirect',
      urlType: 'external',
      redirectSlug: '/page-1',
      externalUrl: '/new-page-1'
    });

    const previousDraft = await redirectModule.findOneForEditing(
      apos.task.getReq({ mode: 'draft' }),
      { _id }
    );

    const actual = async () => redirectModule.update(req, {
      ...previousDraft,
      // redirectSlug: '/page-1',
      externalUrl: '/page-1'
    });
    const expected = {
      name: 'invalid',
      message: 'Infinite redirect: Old URL cannot be the same as URL'
    };

    await assert.rejects(actual, expected);
  });

  it('should prevent insertion of infinite redirects to external URLs including UTF8', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    const { _id } = await redirectModule.insert(req, {
      ...instance,
      title: 'infinite redirect',
      urlType: 'external',
      redirectSlug: '/page-✅',
      externalUrl: '/new-page-✅'
    });

    const previousDraft = await redirectModule.findOneForEditing(
      apos.task.getReq({ mode: 'draft' }),
      { _id }
    );

    const actual = async () => redirectModule.update(req, {
      ...previousDraft,
      // redirectSlug: '/page-✅',
      externalUrl: '/page-✅'
    });
    const expected = {
      name: 'invalid',
      message: 'Infinite redirect: Old URL cannot be the same as URL'
    };

    await assert.rejects(actual, expected);
  });

  it('query string matters by default', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    await redirectModule.insert(req, {
      ...instance,
      title: 'external redirect',
      urlType: 'external',
      redirectSlug: '/page-✅',
      externalUrl: `http://localhost:${server.address().port}/page-2`
    });
    try {
      await apos.http.get(`http://localhost:${server.address().port}/page-✅?whatever`);
      assert(false);
    } catch (e) {
      // good, should 404
    }
  });

  it('query string can optionally be ignored', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    await redirectModule.insert(req, {
      ...instance,
      title: 'external redirect',
      urlType: 'external',
      redirectSlug: '/page-✅',
      externalUrl: `http://localhost:${server.address().port}/page-2`,
      ignoreQueryString: true
    });
    const redirected = await apos.http.get(`http://localhost:${server.address().port}/page-✅?whatever`);
    assert.equal(redirected, '<title>page 2</title>\n');
  });

  it('should allow to redirect to internal pages', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    const page2 = await apos.page.find(req, { title: 'page 2' }).toObject();
    await redirectModule.insert(req, {
      ...instance,
      title: 'internal redirect',
      urlType: 'internal',
      redirectSlug: '/page-1',
      _newPage: [ page2 ]
    });
    const redirected = await apos.http.get(`http://localhost:${server.address().port}/page-1`);

    assert.equal(redirected, '<title>page 2</title>\n');
  });

  it('should allow to redirect to internal pages in other locales', async function() {
    const req = apos.task.getReq();
    const reqFr = apos.task.getReq({ locale: 'fr' });
    const instance = redirectModule.newInstance();
    const pageFr = await apos.page.find(reqFr, { title: 'page fr' }).toObject();
    const inserted = await redirectModule.insert(req, {
      ...instance,
      title: 'internal redirect',
      urlType: 'internal',
      redirectSlug: '/page-1',
      _newPage: [ pageFr ]
    });
    assert.strictEqual(inserted.targetLocale, 'fr');
    const redirected = await apos.http.get(`http://localhost:${server.address().port}/page-1`);
    assert.equal(redirected, '<title>page fr</title>\n');
  });

  it('regex should accept only permissible slugs (some edge cases are handled separately)', function() {
    const goodSlugs = [ '/auto/*', '/automotive', '/auto/cl600/*' ];
    const badSlugs = [ '/*', '/*/something/*' ];
    const pattern = apos.redirect.schema.find(field => field.name === 'redirectSlug').pattern;
    const regexp = new RegExp(pattern);
    for (const slug of goodSlugs) {
      assert(regexp.test(slug));
    }
    for (const slug of badSlugs) {
      assert(!regexp.test(slug));
    }
  });

  it('should not accept /* as redirectSlug', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    await assert.rejects(
      redirectModule.insert(req, {
        ...instance,
        title: 'wildcard redirect',
        urlType: 'external',
        redirectSlug: '/*',
        externalUrl: '/page-2'
      })
    );
  });

  it('should not accept /api/v1/* as redirectSlug', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    await assert.rejects(
      redirectModule.insert(req, {
        ...instance,
        title: 'wildcard redirect',
        urlType: 'external',
        redirectSlug: '/api/v1/*',
        externalUrl: '/page-2'
      })
    );
  });

  it('should make a simple wildcard redirection', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    await redirectModule.insert(req, {
      ...instance,
      title: 'wildcard redirect',
      urlType: 'external',
      redirectSlug: '/manufacturers/*',
      externalUrl: '/auto/manufacturers'
    });

    const redirected = await apos.http.get(`http://localhost:${server.address().port}/manufacturers/bmw/k-1100-lt`);
    assert.equal(redirected, '<title>manufacturers</title>\n');
  });

  it('should match the wildcard from the external url', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    await redirectModule.insert(req, {
      ...instance,
      title: 'wildcard redirect',
      urlType: 'external',
      redirectSlug: '/manufacturers/mercedes-benz/*',
      externalUrl: '/auto/manufacturers/mercedes-benz/*'
    });

    const redirected = await apos.http.get(`http://localhost:${server.address().port}/manufacturers/mercedes-benz/cl600`);
    assert.equal(redirected, '<title>cl600</title>\n');
  });

  it('should keep special characters of the wildcard match in the external url', async function() {
    const req = apos.task.getReq();
    await redirectModule.insert(req, {
      ...redirectModule.newInstance(),
      title: 'wildcard redirect',
      urlType: 'external',
      redirectSlug: '/old/*',
      externalUrl: 'https://example.com/new/*'
    });

    const paths = [
      'what-is-apostrophe%3F',
      'c%23/intro',
      '50%25-off',
      'escaped%2523',
      'caf%C3%A9%20menu',
      'a$$b',
      'a$&b'
    ];
    for (const path of paths) {
      const response = await fetch(
        `http://localhost:${server.address().port}/old/${path}`,
        { redirect: 'manual' }
      );
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('location'), `https://example.com/new/${path}`);
    }
  });

  it('should stay on the site when a wildcard redirects to the site root', async function() {
    const req = apos.task.getReq();
    await redirectModule.insert(req, {
      ...redirectModule.newInstance(),
      title: 'wildcard redirect',
      urlType: 'external',
      redirectSlug: '/old/*',
      externalUrl: '/*'
    });

    const expected = {
      'example.com': '/example.com',
      '/example.com': '/example.com',
      '//example.com/a//b': '/example.com/a//b',
      '%2Fexample.com': '/example.com',
      '%5Cexample.com': '/example.com',
      '/%5C%2Fexample.com': '/example.com'
    };
    for (const [ path, location ] of Object.entries(expected)) {
      const response = await fetch(
        `http://localhost:${server.address().port}/old/${path}`,
        { redirect: 'manual' }
      );
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('location'), location);
    }
  });

  it('should not alter a protocol-relative wildcard destination', async function() {
    const req = apos.task.getReq();
    await redirectModule.insert(req, {
      ...redirectModule.newInstance(),
      title: 'wildcard redirect',
      urlType: 'external',
      redirectSlug: '/old/*',
      externalUrl: '//example.com/*'
    });

    const response = await fetch(
      `http://localhost:${server.address().port}/old/page`,
      { redirect: 'manual' }
    );
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '//example.com/page');
  });

  it('should prioritize exact matches over wildcard matches', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    await redirectModule.insert(req, {
      ...instance,
      title: 'wildcard redirect',
      urlType: 'external',
      redirectSlug: '/manufacturers/*',
      externalUrl: '/auto/manufacturers'
    });

    await redirectModule.insert(req, {
      ...instance,
      title: 'specific redirect',
      urlType: 'external',
      redirectSlug: '/manufacturers/mercedes-benz/cl600',
      externalUrl: '/auto/manufacturers/mercedes-benz/cl600'
    });

    const redirected = await apos.http.get(`http://localhost:${server.address().port}/manufacturers/mercedes-benz/cl600`);
    assert.equal(redirected, '<title>cl600</title>\n');
  });

  it('should prioritize specific wildcard redirects over wider ones', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();

    await redirectModule.insert(req, {
      ...instance,
      title: 'wildcard redirect',
      urlType: 'external',
      redirectSlug: '/manufacturers/*',
      externalUrl: '/auto/manufacturers'
    });

    await redirectModule.insert(req, {
      ...instance,
      title: 'specific redirect',
      urlType: 'external',
      redirectSlug: '/manufacturers/mercedes-benz/*',
      externalUrl: '/auto/manufacturers/mercedes-benz/*'
    });

    const redirected = await apos.http.get(`http://localhost:${server.address().port}/manufacturers/mercedes-benz/cl600`);
    assert.equal(redirected, '<title>cl600</title>\n');
  });

  it('should require exact case by default', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    await redirectModule.insert(req, {
      ...instance,
      title: 'mixed case redirect',
      urlType: 'external',
      redirectSlug: '/Page-1',
      externalUrl: `http://localhost:${server.address().port}/page-2`
    });

    try {
      await apos.http.get(`http://localhost:${server.address().port}/page-1`);
      assert(false, 'should not have matched a differently-cased slug');
    } catch (e) {
      // good, should 404
    }
  });
});

describe('@apostrophecms/redirect (caseInsensitive option)', function () {
  let apos;
  let redirectModule;
  let server;

  this.timeout(t.timeout);

  after(async function() {
    await t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module,
      testModule: true,
      modules: getAppConfig({ caseInsensitive: true })
    });

    redirectModule = apos.modules['@apostrophecms/redirect'];
    server = apos.modules['@apostrophecms/express'].server;
    await insertPages(apos);
  });

  this.afterEach(async function() {
    await apos.doc.db.deleteMany({ type: '@apostrophecms/redirect' });
  });

  it('should lowercase the redirectSlug on save', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    const inserted = await redirectModule.insert(req, {
      ...instance,
      title: 'mixed case redirect',
      urlType: 'external',
      redirectSlug: '/Page-1',
      externalUrl: `http://localhost:${server.address().port}/page-2`
    });

    assert.equal(inserted.redirectSlug, '/page-1');
  });

  it('should match a mixed-case stored slug against a differently-cased request', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    await redirectModule.insert(req, {
      ...instance,
      title: 'mixed case redirect',
      urlType: 'external',
      redirectSlug: '/Page-1',
      externalUrl: `http://localhost:${server.address().port}/page-2`
    });

    const redirected = await apos.http.get(`http://localhost:${server.address().port}/PAGE-1`);
    assert.equal(redirected, '<title>page 2</title>\n');
  });

  it('should match multi-segment mixed-case slugs case-insensitively', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    await redirectModule.insert(req, {
      ...instance,
      title: 'multi-segment redirect',
      urlType: 'external',
      redirectSlug: '/Krescent/About-Us/Partners',
      externalUrl: `http://localhost:${server.address().port}/page-2`
    });

    const redirected = await apos.http.get(`http://localhost:${server.address().port}/KRESCENT/About-Us/PARTNERS`);
    assert.equal(redirected, '<title>page 2</title>\n');
  });

  it('should match wildcard prefixes case-insensitively', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    await redirectModule.insert(req, {
      ...instance,
      title: 'wildcard redirect',
      urlType: 'external',
      redirectSlug: '/Manufacturers/*',
      externalUrl: '/auto/manufacturers'
    });

    const redirected = await apos.http.get(`http://localhost:${server.address().port}/MANUFACTURERS/bmw/k-1100-lt`);
    assert.equal(redirected, '<title>manufacturers</title>\n');
  });

  it('should match wildcard captures case-insensitively while preserving the request casing in the substitution', async function() {
    const req = apos.task.getReq();
    const instance = redirectModule.newInstance();
    await redirectModule.insert(req, {
      ...instance,
      title: 'wildcard capture redirect',
      urlType: 'external',
      redirectSlug: '/Manufacturers/Mercedes-Benz/*',
      externalUrl: '/auto/manufacturers/mercedes-benz/*'
    });

    const redirected = await apos.http.get(`http://localhost:${server.address().port}/MANUFACTURERS/Mercedes-Benz/cl600`);
    assert.equal(redirected, '<title>cl600</title>\n');
  });

  it('should lowercase existing mixed-case slugs via the migration', async function() {
    const migration = apos.migration.migrations.find(
      m => m.name === '@apostrophecms/redirect:caseInsensitive'
    );
    assert(migration, 'expected the caseInsensitive migration to be registered');

    await apos.doc.db.insertOne({
      _id: 'legacyRedirect:en:published',
      aposDocId: 'legacyRedirect',
      aposLocale: 'en:published',
      aposMode: 'published',
      type: '@apostrophecms/redirect',
      title: '/Legacy-Slug',
      slug: 'redirect-/Legacy-Slug',
      visibility: 'public',
      redirectSlug: '/Legacy-Slug',
      redirectSlugPrefix: null,
      urlType: 'external',
      externalUrl: `http://localhost:${server.address().port}/page-2`,
      ignoreQueryString: false,
      forwardQueryString: false,
      statusCode: '302',
      targetLocale: null
    });

    await migration.fn();

    const migrated = await apos.doc.db.findOne({ _id: 'legacyRedirect:en:published' });
    assert.equal(migrated.redirectSlug, '/legacy-slug');
  });
});

async function insertPages(apos) {
  const req = apos.task.getReq();
  const frReq = apos.task.getReq({ locale: 'fr' });
  const defaultPageModule = apos.modules['default-page'];
  const pageInstance = defaultPageModule.newInstance();

  await apos.page.insert(req, '_home', 'lastChild', {
    ...pageInstance,
    title: 'page 1',
    slug: '/page-1'
  });
  await apos.page.insert(req, '_home', 'lastChild', {
    ...pageInstance,
    title: 'page 2',
    slug: '/page-2'
  });
  await apos.page.insert(frReq, '_home', 'lastChild', {
    ...pageInstance,
    title: 'page fr',
    slug: '/page-fr'
  });
  await apos.page.insert(req, '_home', 'lastChild', {
    ...pageInstance,
    title: 'cl600',
    slug: '/auto/manufacturers/mercedes-benz/cl600'
  });
  await apos.page.insert(req, '_home', 'lastChild', {
    ...pageInstance,
    title: 'manufacturers',
    slug: '/auto/manufacturers'
  });
}

function getAppConfig(redirectOptions = {}) {
  return {
    '@apostrophecms/express': {
      options: {
        session: { secret: 'supersecret' }
      }
    },
    '@apostrophecms/i18n': {
      options: {
        defaultLocale: 'en',
        locales: {
          en: { label: 'English' },
          fr: {
            label: 'French',
            prefix: '/fr'
          }
        }
      }
    },
    '@apostrophecms/redirect': {
      options: {
        alias: 'redirect',
        ...redirectOptions
      }
    },
    'default-page': {},
    article: {
      extend: '@apostrophecms/piece-type',
      options: {
        alias: 'article'
      }
    },
    topic: {
      extend: '@apostrophecms/piece-type',
      options: {
        alias: 'topic'
      },
      fields: {
        add: {
          description: {
            label: 'Description',
            type: 'string'
          }
        }
      }
    }
  };
}
