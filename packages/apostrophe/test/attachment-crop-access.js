const t = require('../test-lib/test.js');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const path = require('node:path');

// The crop route creates new renditions of an attachment and, with
// `annotate`, returns its URLs. It must not do so for an archived attachment,
// or for one the user can only see in a field hidden from them
// (`viewPermission`).
describe('Attachment crop route access', function() {
  this.timeout(t.timeout);

  const uploadSource = path.join(__dirname, '/data/upload_tests/');
  const crop = {
    top: 10,
    left: 10,
    width: 40,
    height: 40
  };

  let apos;
  let jar;
  let adminJar;

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/uploadfs': {
          options: {
            uploadfs: {
              disabledFileKey: 'testkey'
            }
          }
        },
        '@apostrophecms/image': {
          options: {
            versions: false
          }
        },
        secret: {
          extend: '@apostrophecms/piece-type',
          fields: {
            add: {
              secretFile: {
                type: 'attachment',
                group: 'images',
                viewPermission: {
                  action: 'publish',
                  type: 'secret'
                }
              }
            }
          }
        }
      }
    });
    await t.createAdmin(apos);
    await t.createUser(apos, 'contributor');
    jar = await t.loginAs(apos, 'contributor');
    adminJar = await t.loginAs(apos, 'admin');
    // CSRF cookies
    await apos.http.get('/', { jar });
    await apos.http.get('/', { jar: adminJar });
  });

  after(async function() {
    await fs.remove(path.join(__dirname, '/public/uploads'));
    await apos.attachment.db.deleteMany({});
    await t.destroy(apos);
  });

  function insertAttachment() {
    return apos.attachment.insert(apos.task.getReq(), {
      name: 'crop_image.png',
      path: uploadSource + 'crop_image.png'
    });
  }

  function postCrop(attachment, cropJar) {
    return apos.http.post('/api/v1/@apostrophecms/attachment/crop', {
      jar: cropJar,
      body: {
        _id: attachment._id,
        crop,
        annotate: 1
      }
    });
  }

  async function crops(attachment) {
    const found = await apos.attachment.db.findOne({ _id: attachment._id });
    return found.crops || [];
  }

  it('crops a fresh upload not used by any document yet', async function() {
    const attachment = await insertAttachment();
    const result = await postCrop(attachment, jar);
    assert.deepEqual(result._crop, crop);
    assert.equal((await crops(attachment)).length, 1);
  });

  it('crops the attachment of an image the user can view', async function() {
    const attachment = await insertAttachment();
    await apos.image.insert(apos.task.getReq(), {
      ...apos.image.newInstance(),
      title: 'Visible image',
      attachment
    });
    const result = await postCrop(attachment, jar);
    assert.deepEqual(result._crop, crop);
    assert.equal((await crops(attachment)).length, 1);
  });

  it('does not crop an attachment held only in a field hidden from the user', async function() {
    const attachment = await insertAttachment();
    await apos.modules.secret.insert(apos.task.getReq(), {
      ...apos.modules.secret.newInstance(),
      title: 'Secret',
      secretFile: attachment
    });

    await assert.rejects(postCrop(attachment, jar), { status: 404 });
    assert.deepEqual(await crops(attachment), []);

    // A user who may view the field can still crop it
    const result = await postCrop(attachment, adminJar);
    assert.deepEqual(result._crop, crop);
  });

  it('does not crop an archived attachment', async function() {
    const attachment = await insertAttachment();
    const req = apos.task.getReq();
    const image = await apos.image.insert(req, {
      ...apos.image.newInstance(),
      title: 'Archived image',
      attachment
    });
    await apos.image.update(req, {
      ...image,
      archived: true
    });
    const draft = await apos.image.find(apos.task.getReq({ mode: 'draft' }), {
      aposDocId: image.aposDocId
    }).archived(null).toObject();
    await apos.image.update(req, {
      ...draft,
      archived: true
    });
    const archived = await apos.attachment.db.findOne({ _id: attachment._id });
    assert.equal(archived.archived, true);

    // Like S3, let the application read the disabled original with its own
    // credentials, so that only the access check can stop the crop
    const uploadfs = apos.attachment.uploadfs;
    const { copyOut } = uploadfs;
    let copiedOut = 0;
    uploadfs.copyOut = (from, to, callback) => {
      copiedOut++;
      uploadfs.enable(from, () => copyOut(from, to, (err) => {
        uploadfs.disable(from, () => callback(err));
      }));
    };
    try {
      await assert.rejects(postCrop(attachment, jar), { status: 404 });
      await assert.rejects(postCrop(attachment, adminJar), { status: 404 });
    } finally {
      uploadfs.copyOut = copyOut;
    }
    assert.equal(copiedOut, 0);
    assert.deepEqual(await crops(attachment), []);
  });
});
