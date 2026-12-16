const t = require('../test-lib/test.js');
const assert = require('node:assert/strict');

// Requests limited by `publicApiProjection` must not be able to ask for an
// unbounded `perPage`, while users with full API access (such as the admin
// UI selecting every piece) keep the ability to.
describe('Pieces public API perPage limit', function() {

  this.timeout(t.timeout);

  let apos;
  let adminJar;
  const total = 120;

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        thing: {
          extend: '@apostrophecms/piece-type',
          options: {
            publicApiProjection: {
              title: 1
            }
          }
        },
        widget: {
          extend: '@apostrophecms/piece-type',
          options: {
            publicApiProjection: {
              title: 1
            },
            publicApiMaxPerPage: 5
          }
        }
      }
    });
    const req = apos.task.getReq({ mode: 'published' });
    for (const type of [ 'thing', 'widget' ]) {
      for (let i = 0; i < total; i++) {
        await apos.modules[type].insert(req, {
          ...apos.modules[type].newInstance(),
          title: `${type} ${i}`
        });
      }
    }
    await t.createAdmin(apos, { username: 'per-page-admin' });
    adminJar = await t.loginAs(apos, 'per-page-admin');
  });

  after(async function() {
    return t.destroy(apos);
  });

  it('should cap perPage at 100 by default for public API requests', async function() {
    const res = await apos.http.get('/api/v1/thing', {
      qs: {
        perPage: 50000
      }
    });
    assert.equal(res.results.length, 100);
    assert.equal(res.pages, 2);
  });

  it('should honor a perPage within the limit for public API requests', async function() {
    const res = await apos.http.get('/api/v1/thing', {
      qs: {
        perPage: 30
      }
    });
    assert.equal(res.results.length, 30);
    assert.equal(res.pages, 4);
  });

  it('should still use the default perPage for public API requests', async function() {
    const res = await apos.http.get('/api/v1/thing', {});
    assert.equal(res.results.length, 50);
  });

  it('should honor the publicApiMaxPerPage option', async function() {
    const res = await apos.http.get('/api/v1/widget', {
      qs: {
        perPage: 50000
      }
    });
    assert.equal(res.results.length, 5);
    assert.equal(res.pages, total / 5);
  });

  it('should not cap perPage for users with full API access', async function() {
    const res = await apos.http.get('/api/v1/thing', {
      jar: adminJar,
      qs: {
        aposMode: 'published',
        perPage: 50000
      }
    });
    assert.equal(res.results.length, total);
  });

});
