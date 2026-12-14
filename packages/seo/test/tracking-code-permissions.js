// Regression tests for GHSA-5rvg-vmhc-3w9w: the global fields that choose
// which remote tracking script runs on the site may be seen and changed only
// by admins.

const assert = require('assert').strict;
const t = require('apostrophe/test-lib/util.js');

describe('@apostrophecms/seo - tracking code field permissions', function () {
  let apos;
  const jars = {};

  this.timeout(t.timeout);

  before(async function () {
    apos = await t.create({
      root: module,
      testModule: true,
      modules: {
        '@apostrophecms/seo': {},
        '@apostrophecms/global': {
          options: {
            seoGoogleTagManager: true,
            seoGoogleAnalytics: true
          }
        },
        'default-page': {},
        '@apostrophecms/page': {
          options: {
            types: [
              {
                name: '@apostrophecms/home-page',
                label: 'Home'
              },
              {
                name: 'default-page',
                label: 'Default'
              }
            ]
          }
        }
      }
    });
    for (const role of [ 'contributor', 'editor', 'admin' ]) {
      await t.createUser(apos, role);
      jars[role] = await t.loginAs(apos, role);
    }
  });

  after(async function () {
    await t.destroy(apos);
  });

  async function getGlobalDraft() {
    const req = apos.task.getReq({ mode: 'draft' });
    return apos.global.findGlobal(req);
  }

  function globalUrl(_id) {
    return `/api/v1/@apostrophecms/global/${_id}`;
  }

  async function putGlobal(role, body) {
    const { _id } = await getGlobalDraft();
    const global = await apos.http.get(globalUrl(_id), { jar: jars[role] });
    return apos.http.put(globalUrl(_id), {
      jar: jars[role],
      body: {
        ...global,
        seoJsonLdOrganization: {
          name: 'Test Organization',
          type: 'Organization'
        },
        ...body
      }
    });
  }

  async function patchGlobal(role, body) {
    const { _id } = await getGlobalDraft();
    return apos.http.patch(globalUrl(_id), {
      jar: jars[role],
      body
    });
  }

  async function resetGlobal() {
    const { _id } = await getGlobalDraft();
    await apos.doc.db.updateOne({ _id }, {
      $set: {
        seoGoogleTagManager: '',
        seoGoogleTrackingId: '',
        seoSiteName: ''
      }
    });
  }

  function previewAs(role) {
    return apos.http.get('/?aposMode=draft', { jar: jars[role] });
  }

  it('contributor: PUT cannot set the tracking code fields of the global draft', async function () {
    await resetGlobal();
    await putGlobal('contributor', {
      seoGoogleTagManager: 'GTM-CONTRIB1',
      seoGoogleTrackingId: 'G-CONTRIB1',
      seoSiteName: 'Contributor Site Name'
    });
    const draft = await getGlobalDraft();
    assert.equal(draft.seoSiteName, 'Contributor Site Name');
    assert.equal(draft.seoGoogleTagManager || '', '');
    assert.equal(draft.seoGoogleTrackingId || '', '');
    const html = await previewAs('editor');
    assert(!html.includes('CONTRIB1'), 'Draft preview loads a contributor-chosen tracking script');
  });

  it('contributor: PATCH cannot set the tracking code fields of the global draft', async function () {
    await resetGlobal();
    await patchGlobal('contributor', {
      seoGoogleTagManager: 'GTM-CONTRIB2',
      seoGoogleTrackingId: 'G-CONTRIB2',
      seoSiteName: 'Contributor Site Name 2'
    });
    const draft = await getGlobalDraft();
    assert.equal(draft.seoSiteName, 'Contributor Site Name 2');
    assert.equal(draft.seoGoogleTagManager || '', '');
    assert.equal(draft.seoGoogleTrackingId || '', '');
  });

  it('editor: PUT cannot set the tracking code fields of the global draft', async function () {
    await resetGlobal();
    await putGlobal('editor', {
      seoGoogleTagManager: 'GTM-EDITOR1',
      seoGoogleTrackingId: 'G-EDITOR1',
      seoSiteName: 'Editor Site Name'
    });
    const draft = await getGlobalDraft();
    assert.equal(draft.seoSiteName, 'Editor Site Name');
    assert.equal(draft.seoGoogleTagManager || '', '');
    assert.equal(draft.seoGoogleTrackingId || '', '');
  });

  it('editor: PATCH cannot set the tracking code fields of the global draft', async function () {
    await resetGlobal();
    await patchGlobal('editor', {
      seoGoogleTagManager: 'GTM-EDITOR2',
      seoGoogleTrackingId: 'G-EDITOR2',
      seoSiteName: 'Editor Site Name 2'
    });
    const draft = await getGlobalDraft();
    assert.equal(draft.seoSiteName, 'Editor Site Name 2');
    assert.equal(draft.seoGoogleTagManager || '', '');
    assert.equal(draft.seoGoogleTrackingId || '', '');
  });

  it('admin: can set the tracking code fields, which editors and contributors can neither see nor change', async function () {
    await resetGlobal();
    await putGlobal('admin', {
      seoGoogleTagManager: 'GTM-ADMIN1',
      seoGoogleTrackingId: 'G-ADMIN1'
    });
    let draft = await getGlobalDraft();
    assert.equal(draft.seoGoogleTagManager, 'GTM-ADMIN1');
    assert.equal(draft.seoGoogleTrackingId, 'G-ADMIN1');
    const html = await previewAs('admin');
    assert(html.includes('googletagmanager.com/gtm.js'));
    assert(html.includes('GTM-ADMIN1'));
    assert(html.includes('G-ADMIN1'));

    for (const role of [ 'editor', 'contributor' ]) {
      const fetched = await apos.http.get(globalUrl(draft._id), { jar: jars[role] });
      assert.equal(fetched.seoGoogleTagManager, undefined, role);
      assert.equal(fetched.seoGoogleTrackingId, undefined, role);
      await putGlobal(role, {
        seoGoogleTagManager: `GTM-${role}`,
        seoGoogleTrackingId: `G-${role}`,
        seoSiteName: `Site Name by ${role}`
      });
      draft = await getGlobalDraft();
      assert.equal(draft.seoSiteName, `Site Name by ${role}`);
      assert.equal(draft.seoGoogleTagManager, 'GTM-ADMIN1', role);
      assert.equal(draft.seoGoogleTrackingId, 'G-ADMIN1', role);
    }
  });

  it('admin: published tracking code still runs for visitors and editors', async function () {
    await resetGlobal();
    await putGlobal('admin', {
      seoGoogleTagManager: 'GTM-ADMIN2',
      seoGoogleTrackingId: 'G-ADMIN2'
    });
    const req = apos.task.getReq({ mode: 'draft' });
    await apos.global.publish(req, await apos.global.findGlobal(req));
    const pages = {
      visitor: await apos.http.get('/'),
      editor: await apos.http.get('/', { jar: jars.editor })
    };
    for (const [ who, html ] of Object.entries(pages)) {
      assert(html.includes('GTM-ADMIN2'), who);
      assert(html.includes('G-ADMIN2'), who);
    }
  });
});
