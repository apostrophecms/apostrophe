const t = require('../test-lib/test.js');
const assert = require('node:assert/strict');

// A logged out visitor must never reach a locale marked `private: true`,
// whether it is selected by a URL prefix, the `aposLocale` query parameter,
// the locale suffix of a document `_id`, or learned from the locales API.
describe('i18n - private locales for logged out visitors', function() {

  this.timeout(t.timeout);

  let apos;
  let product;
  let page;
  let adminJar;

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/i18n': {
          options: {
            locales: {
              en: {},
              secret: {
                prefix: '/secret',
                private: true
              }
            }
          }
        },
        '@apostrophecms/page': {
          options: {
            publicApiProjection: {
              title: 1,
              slug: 1,
              _url: 1
            }
          }
        },
        product: {
          extend: '@apostrophecms/piece-type',
          options: {
            publicApiProjection: {
              title: 1,
              slug: 1,
              _url: 1
            }
          }
        },
        'product-page': {
          extend: '@apostrophecms/piece-page-type'
        }
      }
    });

    const req = apos.task.getReq();
    const secretReq = apos.task.getReq({ locale: 'secret' });

    const publicProduct = await apos.modules.product.insert(req, {
      ...apos.modules.product.newInstance(),
      title: 'Public product'
    });
    await apos.modules.product.publish(req, publicProduct);
    const secretProduct = await apos.modules.product.localize(req, publicProduct, 'secret');
    secretProduct.title = 'Secret product';
    await apos.modules.product.update(secretReq, secretProduct);
    await apos.modules.product.publish(secretReq, secretProduct);
    product = publicProduct;

    const publicPage = await apos.page.insert(req, '_home', 'lastChild', {
      type: 'product-page',
      title: 'Public page',
      slug: '/public-page'
    });
    await apos.page.publish(req, publicPage);
    const secretPage = await apos.page.localize(req, publicPage, 'secret');
    secretPage.title = 'Secret page';
    await apos.page.update(secretReq, secretPage);
    await apos.page.publish(secretReq, secretPage);
    page = publicPage;

    for (const locale of [ 'en', 'secret' ]) {
      await apos.doc.db.updateOne({
        type: '@apostrophecms/global',
        aposLocale: `${locale}:published`
      }, {
        $set: {
          stylesStylesheet: `.marker-${locale} {}`
        }
      });
    }

    await t.createAdmin(apos, { username: 'private-locales-admin' });
    adminJar = await t.loginAs(apos, 'private-locales-admin');
  });

  after(async function() {
    return t.destroy(apos);
  });

  async function capture(promise) {
    try {
      return {
        status: 200,
        body: await promise
      };
    } catch (e) {
      return {
        status: e.status,
        body: e.body
      };
    }
  }

  function published(doc, locale) {
    return `${doc.aposDocId}:${locale}:published`;
  }

  it('should serve the public locale of a piece by _id', async function() {
    const res = await apos.http.get(`/api/v1/product/${published(product, 'en')}`, {});
    assert.equal(res.title, 'Public product');
  });

  it('should not serve the private locale of a piece by _id when logged out', async function() {
    const res = await capture(apos.http.get(`/api/v1/product/${published(product, 'secret')}`, {}));
    assert.equal(res.status, 404);
    assert.doesNotMatch(JSON.stringify(res.body || ''), /Secret product/);
  });

  it('should serve the private locale of a piece by _id when logged in', async function() {
    const res = await apos.http.get(`/api/v1/product/${published(product, 'secret')}`, { jar: adminJar });
    assert.equal(res.title, 'Secret product');
  });

  it('should not serve the private locale of a page by _id when logged out', async function() {
    const res = await capture(apos.http.get(`/api/v1/@apostrophecms/page/${published(page, 'secret')}`, {}));
    assert.equal(res.status, 404);
    assert.doesNotMatch(JSON.stringify(res.body || ''), /Secret page/);
  });

  it('should serve the private locale of a page by _id when logged in', async function() {
    const res = await apos.http.get(`/api/v1/@apostrophecms/page/${published(page, 'secret')}`, { jar: adminJar });
    assert.equal(res.title, 'Secret page');
  });

  it('should not serve the private locale of a piece through _ids when logged out', async function() {
    const res = await capture(apos.http.get('/api/v1/product', {
      qs: {
        _ids: [ published(product, 'secret') ]
      }
    }));
    assert.doesNotMatch(JSON.stringify(res.body || ''), /Secret product/);
  });

  it('should redirect a logged in user to the private locale of a piece', async function() {
    const res = await apos.http.get(`/api/v1/product/${published(product, 'en')}/locale/secret`, {
      redirect: 'manual',
      fullResponse: true,
      jar: adminJar
    });
    assert.equal(res.status, 302);
    assert.match(res.headers.location, /\/secret\//);
  });

  it('should not redirect a logged out visitor to the private locale of a piece', async function() {
    const res = await capture(apos.http.get(`/api/v1/product/${published(product, 'en')}/locale/secret`, {
      redirect: 'manual',
      fullResponse: true
    }));
    const status = res.body?.status || res.status;
    assert.notEqual(status, 302);
    assert.equal(res.body?.headers?.location, undefined);
  });

  it('should not switch a logged out visitor to a private locale', async function() {
    const jar = apos.http.jar();
    await apos.http.get('/', { jar });
    const res = await capture(apos.http.post('/api/v1/@apostrophecms/i18n/locale', {
      jar,
      body: {
        locale: 'secret',
        contextDocId: published(page, 'en')
      }
    }));
    assert.equal(res.status, 400);
    assert.doesNotMatch(JSON.stringify(res.body || ''), /\/secret/);
  });

  it('should treat aposLocale set to a private locale as an unknown locale when logged out', async function() {
    const res = await capture(apos.http.get('/api/v1/product', {
      qs: {
        aposLocale: 'secret'
      }
    }));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.results.map(doc => doc.title), [ 'Public product' ]);
  });

  it('should not list private locales to logged out visitors', async function() {
    const locales = await apos.http.get('/api/v1/@apostrophecms/i18n/locales', {});
    assert.deepEqual(Object.keys(locales), [ 'en' ]);
  });

  it('should list private locales to logged in users', async function() {
    const locales = await apos.http.get('/api/v1/@apostrophecms/i18n/locales', { jar: adminJar });
    assert.deepEqual(Object.keys(locales), [ 'en', 'secret' ]);
  });

  it('should serve the public locale stylesheet when logged out', async function() {
    const css = await apos.http.get('/api/v1/@apostrophecms/styles/stylesheet/locale/en/published', {});
    assert.equal(css, '.marker-en {}');
  });

  it('should not serve the private locale stylesheet when logged out', async function() {
    const res = await capture(apos.http.get('/api/v1/@apostrophecms/styles/stylesheet/locale/secret/published', {}));
    assert.equal(res.status, 400);
    assert.doesNotMatch(String(res.body || ''), /marker-secret/);
  });

  it('should serve the private locale stylesheet when logged in', async function() {
    const css = await apos.http.get('/api/v1/@apostrophecms/styles/stylesheet/locale/secret/published', { jar: adminJar });
    assert.equal(css, '.marker-secret {}');
  });

});
