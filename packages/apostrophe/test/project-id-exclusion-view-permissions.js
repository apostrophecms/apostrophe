// Regression tests for GHSA-xv69-2mq2-qrx2: an inclusive `project` that also
// excludes `_id` (e.g. `{ _id: 0, secret: 1 }`, which MongoDB accepts) must
// still be treated as an inclusion projection, so that `type` and `metaType`
// are fetched and the fields the caller may not view (`viewPermission`) are
// removed from REST API responses.

const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('Project builder: _id exclusion and viewPermission (GHSA-xv69-2mq2-qrx2)', function() {
  let apos;
  let article;
  let page;
  const jars = {};

  this.timeout(t.timeout);

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/page': {
          options: {
            park: [],
            types: [
              {
                name: '@apostrophecms/home-page',
                label: 'Home'
              },
              {
                name: 'secret-page',
                label: 'Secret Page'
              }
            ]
          }
        },
        'secret-page': {
          extend: '@apostrophecms/page-type',
          fields: {
            add: {
              confidentialMarker: {
                type: 'string',
                label: 'Confidential',
                viewPermission: {
                  action: 'publish',
                  type: '@apostrophecms/any-page-type'
                }
              }
            }
          }
        },
        article: {
          extend: '@apostrophecms/piece-type',
          fields: {
            add: {
              confidentialMarker: {
                type: 'string',
                label: 'Confidential',
                viewPermission: {
                  action: 'publish',
                  type: 'article'
                }
              }
            }
          }
        }
      }
    });

    for (const role of [ 'admin', 'contributor' ]) {
      await t.createUser(apos, role);
      jars[role] = await t.loginAs(apos, role);
    }

    const req = apos.task.getReq({ mode: 'draft' });
    article = await apos.modules.article.insert(req, {
      ...apos.modules.article.newInstance(),
      title: 'Article',
      confidentialMarker: 'ARTICLE-SECRET'
    });
    page = await apos.page.insert(req, '_home', 'lastChild', {
      title: 'Page',
      type: 'secret-page',
      confidentialMarker: 'PAGE-SECRET'
    });
  });

  after(async function() {
    return t.destroy(apos);
  });

  function get(role, url, project) {
    return apos.http.get(url, {
      jar: jars[role],
      qs: {
        aposMode: 'draft',
        project
      }
    });
  }

  const project = {
    _id: 0,
    confidentialMarker: 1
  };

  it('does not send a piece field the contributor may not view with _id excluded', async function() {
    const { results } = await get('contributor', '/api/v1/article', project);
    assert.equal(results.length, 1);
    assert.equal(results[0].confidentialMarker, undefined);
    assert.equal(results[0]._id, undefined);
  });

  it('does not send it from the piece GET one route either', async function() {
    const result = await get('contributor', `/api/v1/article/${article._id}`, project);
    assert.equal(result.confidentialMarker, undefined);
  });

  it('does not send a page field the contributor may not view with _id excluded', async function() {
    const tree = await get('contributor', '/api/v1/@apostrophecms/page', project);
    assert.ok(!JSON.stringify(tree).includes('PAGE-SECRET'));
    const typed = await apos.http.get('/api/v1/@apostrophecms/page', {
      jar: jars.contributor,
      qs: {
        aposMode: 'draft',
        type: 'secret-page',
        project
      }
    });
    assert.equal(typed.results.length, 1);
    assert.equal(typed.results[0].confidentialMarker, undefined);
    const one = await get('contributor', `/api/v1/@apostrophecms/page/${page._id}`, project);
    assert.equal(one.confidentialMarker, undefined);
  });

  it('still sends the field to a user who may view it', async function() {
    const { results } = await get('admin', '/api/v1/article', project);
    assert.equal(results[0].confidentialMarker, 'ARTICLE-SECRET');
    assert.equal(results[0]._id, undefined);
  });

  it('still treats a projection excluding only _id as an exclusion projection', async function() {
    const { results } = await get('admin', '/api/v1/article', { _id: 0 });
    assert.equal(results[0]._id, undefined);
    assert.equal(results[0].title, 'Article');
    assert.equal(results[0].confidentialMarker, 'ARTICLE-SECRET');
    const docs = await apos.modules.article.find(apos.task.getReq({ mode: 'draft' }))
      .project({ _id: 0 })
      .toArray();
    assert.equal(docs[0]._id, undefined);
    assert.equal(docs[0].title, 'Article');
  });
});
