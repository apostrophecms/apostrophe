const assert = require('node:assert/strict');
const path = require('node:path');
const t = require('apostrophe/test-lib/util.js');
const {
  getAppConfig,
  insertAdminUser,
  login,
  cleanData
} = require('./util/index.js');

// GHSA-xh4g-qppx-w4x9: the export batch job, whose results carry the
// archive URL, must only be readable by the user who started it.
describe('#export - batch job owner', function() {
  this.timeout(t.timeout);

  let apos;
  let exportsPath;

  before(async function() {
    apos = await t.create({
      root: module,
      testModule: true,
      modules: getAppConfig()
    });
    exportsPath = path.join(apos.rootDir, 'public/uploads/exports');

    await insertAdminUser(apos);
    await t.createUser(apos, 'editor');
  });

  after(async function() {
    await cleanData([ exportsPath ]);
    await t.destroy(apos);
    apos = null;
  });

  it('only the user who started an export can read its job', async function() {
    const article = await apos.article.insert(apos.task.getReq({ mode: 'draft' }), {
      ...apos.article.newInstance(),
      title: 'exported article'
    });
    const adminJar = await login(apos.http, 'admin');
    const editorJar = await login(apos.http, 'editor');

    const { jobId } = await apos.http.post('/api/v1/article/import-export-export-batch', {
      jar: adminJar,
      body: {
        _ids: [ article._id ],
        formatName: 'gzip',
        relatedTypes: [],
        messages: {}
      }
    });
    const route = `/api/v1/@apostrophecms/job/${jobId}`;

    const job = await waitForEnded(route, adminJar);
    assert.match(job.results.url, /\/uploads\/exports\//);
    await assert.rejects(
      apos.http.get(route, { jar: editorJar }),
      { status: 404 }
    );
  });

  async function waitForEnded(route, jar, deadline = Date.now() + 10000) {
    const job = await apos.http.get(route, { jar });
    if (job.ended) {
      return job;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${route}`);
    }
    await new Promise(resolve => setTimeout(resolve, 50));
    return waitForEnded(route, jar, deadline);
  }
});
