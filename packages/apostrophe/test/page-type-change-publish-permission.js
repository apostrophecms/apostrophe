// Regression tests for GHSA-j233-vh8c-gvw2: changing the type of a page must
// not let a user escape the `publishRole` of its current type.

const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('Page type change: publish permission (GHSA-j233-vh8c-gvw2)', function() {
  let apos;
  const jars = {};

  this.timeout(t.timeout);

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/i18n': {
          options: {
            locales: {
              en: {
                label: 'English'
              },
              fr: {
                label: 'French',
                prefix: '/fr'
              }
            }
          }
        },
        '@apostrophecms/page': {
          options: {
            park: [],
            types: [
              {
                name: '@apostrophecms/home-page',
                label: 'Home'
              },
              {
                name: 'default-page',
                label: 'Default Page'
              },
              {
                name: 'restricted-page',
                label: 'Restricted Page'
              },
              {
                name: 'review-page',
                label: 'Review Page'
              },
              {
                name: 'plain-page',
                label: 'Plain Page'
              }
            ]
          }
        },
        'default-page': {
          extend: '@apostrophecms/page-type'
        },
        'plain-page': {
          extend: '@apostrophecms/page-type'
        },
        'restricted-page': {
          extend: '@apostrophecms/page-type',
          options: {
            editRole: 'editor',
            publishRole: 'admin'
          }
        },
        'review-page': {
          extend: 'default-page',
          options: {
            editRole: 'editor',
            publishRole: 'editor'
          }
        }
      }
    });

    for (const role of [ 'admin', 'editor', 'contributor' ]) {
      await t.createUser(apos, role);
      jars[role] = await t.loginAs(apos, role);
      // CSRF cookie
      await apos.http.get('/', { jar: jars[role] });
    }
  });

  after(async function() {
    return t.destroy(apos);
  });

  async function insertPage(type, { publish = false } = {}) {
    const req = apos.task.getReq({ mode: 'draft' });
    const page = await apos.page.insert(req, '_home', 'lastChild', {
      title: 'Original Title',
      type
    });
    if (publish) {
      await apos.page.publish(req, page);
    }
    return page;
  }

  function pageUrl(_id) {
    return `/api/v1/@apostrophecms/page/${_id}`;
  }

  async function putPage(role, _id, body) {
    const page = await apos.http.get(pageUrl(_id), { jar: jars[role] });
    return apos.http.put(pageUrl(_id), {
      jar: jars[role],
      body: {
        ...page,
        ...body
      }
    });
  }

  function patchPage(role, _id, body) {
    return apos.http.patch(pageUrl(_id), {
      jar: jars[role],
      body
    });
  }

  function publishPage(role, _id) {
    return apos.http.post(`${pageUrl(_id)}/publish`, {
      jar: jars[role],
      body: {}
    });
  }

  async function assertStatus(promise, status) {
    await assert.rejects(promise, err => {
      assert.equal(err.status, status);
      return true;
    });
  }

  function findDoc(_id) {
    return apos.doc.db.findOne({ _id });
  }

  it('editor: cannot PUT a new type on an unpublished restricted draft, then publish it', async function() {
    const page = await insertPage('restricted-page');
    await assertStatus(putPage('editor', page._id, {
      type: 'review-page',
      title: 'Editor Title'
    }), 403);
    await assertStatus(publishPage('editor', page._id), 403);
    const draft = await findDoc(page._id);
    assert.equal(draft.type, 'restricted-page');
    assert.equal(draft.title, 'Original Title');
    assert.equal(await findDoc(page._id.replace(':draft', ':published')), null);
  });

  it('editor: cannot PATCH a new type on an unpublished restricted draft', async function() {
    const page = await insertPage('restricted-page');
    await assertStatus(patchPage('editor', page._id, {
      type: 'review-page'
    }), 403);
    assert.equal((await findDoc(page._id)).type, 'restricted-page');
  });

  it('editor: cannot change the type of a published restricted page to replace it', async function() {
    const page = await insertPage('restricted-page', { publish: true });
    await assertStatus(putPage('editor', page._id, {
      type: 'review-page',
      title: 'Editor Title'
    }), 403);
    await assertStatus(patchPage('editor', page._id, {
      _patches: [ { title: 'Editor Title' }, { type: 'review-page' } ]
    }), 403);
    await assertStatus(publishPage('editor', page._id), 403);
    const published = await findDoc(page._id.replace(':draft', ':published'));
    assert.equal(published.type, 'restricted-page');
    assert.equal(published.title, 'Original Title');
  });

  it('editor: cannot change the type through localization', async function() {
    const adminReq = apos.task.getReq({ mode: 'draft' });
    const page = await insertPage('restricted-page');
    await apos.page.localize(adminReq, page, 'fr');
    await apos.page.update(adminReq, {
      ...page,
      type: 'review-page'
    });
    await assertStatus(apos.http.post(`${pageUrl(page._id)}/localize`, {
      jar: jars.editor,
      body: {
        toLocale: 'fr',
        update: true
      }
    }), 403);
    const frId = page._id.replace(':en:', ':fr:');
    assert.equal((await findDoc(frId)).type, 'restricted-page');
  });

  it('editor: can still edit a restricted draft without changing its type', async function() {
    const page = await insertPage('restricted-page');
    const updated = await putPage('editor', page._id, { title: 'Editor Title' });
    assert.equal(updated.type, 'restricted-page');
    assert.equal(updated.title, 'Editor Title');
    const patched = await patchPage('editor', page._id, {
      type: 'restricted-page',
      title: 'Editor Title 2'
    });
    assert.equal(patched.title, 'Editor Title 2');
  });

  it('editor: can change the type of a page they can publish, then publish it', async function() {
    const page = await insertPage('default-page', { publish: true });
    const updated = await putPage('editor', page._id, { type: 'review-page' });
    assert.equal(updated.type, 'review-page');
    const patched = await patchPage('editor', page._id, { type: 'default-page' });
    assert.equal(patched.type, 'default-page');
    await patchPage('editor', page._id, { type: 'review-page' });
    await publishPage('editor', page._id);
    const published = await findDoc(page._id.replace(':draft', ':published'));
    assert.equal(published.type, 'review-page');
  });

  it('admin: can change the type of a restricted page, then publish it', async function() {
    const page = await insertPage('restricted-page', { publish: true });
    const updated = await putPage('admin', page._id, { type: 'review-page' });
    assert.equal(updated.type, 'review-page');
    await publishPage('admin', page._id);
    const published = await findDoc(page._id.replace(':draft', ':published'));
    assert.equal(published.type, 'review-page');
  });

  it('contributor: can still change a page between ordinary types', async function() {
    const page = await insertPage('default-page');
    const patched = await patchPage('contributor', page._id, { type: 'plain-page' });
    assert.equal(patched.type, 'plain-page');
    const updated = await putPage('contributor', page._id, {
      type: 'default-page',
      title: 'Contributor Title'
    });
    assert.equal(updated.type, 'default-page');
    assert.equal(updated.title, 'Contributor Title');
  });
});
