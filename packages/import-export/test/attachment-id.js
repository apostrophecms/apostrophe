const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const t = require('apostrophe/test-lib/util.js');
const gzipFormat = require('../lib/formats/gzip.js');
const { getAppConfig, cleanData } = require('./util/index.js');

// An attachment's files are stored as `<_id>-<name>`. An imported attachment
// must not be able to pick an `_id` that makes its files land on those of
// another attachment.
describe('#import - attachment ids', function() {
  this.timeout(t.timeout);

  let apos;
  let importExportManager;
  let tempPath;

  before(async function() {
    apos = await t.create({
      root: module,
      testModule: true,
      modules: getAppConfig()
    });
    importExportManager = apos.modules['@apostrophecms/import-export'];
    tempPath = path.join(apos.rootDir, 'data/temp/attachment-id');
    await fsp.mkdir(tempPath, { recursive: true });
  });

  after(async function() {
    await cleanData([ tempPath ]);
    await t.destroy(apos);
  });

  async function writeArchive(name, attachments) {
    const exportPath = path.join(tempPath, name);
    const attachmentsPath = path.join(exportPath, 'attachments');
    await fsp.mkdir(attachmentsPath, { recursive: true });
    await fsp.writeFile(path.join(exportPath, 'aposDocs.json'), '[]');
    await fsp.writeFile(
      path.join(exportPath, 'aposAttachments.json'),
      JSON.stringify(attachments.map(({ content, ...attachment }) => attachment))
    );
    for (const attachment of attachments) {
      await fsp.writeFile(
        path.join(
          attachmentsPath,
          `${attachment._id}-${attachment.name}.${attachment.extension}`
        ),
        attachment.content
      );
    }
    return exportPath;
  }

  it('should not let an imported attachment overwrite the files of another one', async function() {
    const original = path.join(tempPath, 'my-notes.txt');
    await fsp.writeFile(original, 'ORIGINAL');
    const victim = await apos.attachment.insert(
      apos.task.getReq(),
      {
        name: 'my-notes.txt',
        path: original
      }
    );
    const victimFile = path.join(
      apos.rootDir,
      `public/uploads/attachments/${victim._id}-${victim.name}.txt`
    );
    assert.equal(await fsp.readFile(victimFile, 'utf8'), 'ORIGINAL');

    const exportPath = await writeArchive('overwrite', [
      {
        _id: `${victim._id}-my`,
        name: 'notes',
        extension: 'txt',
        title: 'notes',
        docIds: [],
        archivedDocIds: [],
        crops: [],
        content: 'REPLACED'
      }
    ]);

    const req = apos.task.getReq({ role: 'contributor' });
    try {
      const { attachmentsInfo } = await gzipFormat.input(exportPath);
      for (const attachmentInfo of attachmentsInfo) {
        await importExportManager.insertOrUpdateAttachment(req, { attachmentInfo });
      }
    } catch (e) {
      // Refusing the archive is fine
    }

    assert.equal(await fsp.readFile(victimFile, 'utf8'), 'ORIGINAL');
  });

  it('should reject attachment ids that are not in the id format', async function() {
    for (const _id of [ 'abc-def', 'abc.def', 'abc def', '' ]) {
      const exportPath = await writeArchive(`invalid-${Date.now()}`, [
        {
          _id,
          name: 'notes',
          extension: 'txt',
          content: 'content'
        }
      ]);
      await assert.rejects(
        gzipFormat.input(exportPath),
        /Invalid attachment id/,
        JSON.stringify(_id)
      );
    }
  });

  it('should accept current and legacy attachment ids', async function() {
    const ids = [
      apos.util.generateId(),
      // cuid (v1), used by earlier versions of Apostrophe
      'cjld2cjxh0000qzrmn831i7rn'
    ];
    const exportPath = await writeArchive('valid', ids.map(_id => ({
      _id,
      name: 'my-notes',
      extension: 'txt',
      content: 'content'
    })));
    const { attachmentsInfo } = await gzipFormat.input(exportPath);
    assert.deepEqual(
      attachmentsInfo.map(({ attachment }) => attachment._id),
      ids
    );
  });
});
