const t = require('../test-lib/test.js');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('node:os');
const path = require('node:path');

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8"><script>window.marker=1</script><rect width="12" height="8" fill="red"/></svg>';

// An image upload is stored with the type detected from its contents, which
// may differ from its file extension. SVG content must never get in that way,
// bypassing the SVG sanitizer that only runs for `.svg` uploads.
for (const orientOriginals of [ true, false ]) {
  describe(`Attachment detected type (orientOriginals: ${orientOriginals})`, function() {
    this.timeout(t.timeout);

    let apos;
    let tempDir;

    before(async function() {
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/uploadfs': {
            options: {
              uploadfs: {
                orientOriginals
              }
            }
          }
        }
      });
      tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'apos-detected-type-'));
    });

    after(async function() {
      await fs.remove(tempDir);
      await fs.remove(path.join(__dirname, '/public/uploads'));
      await apos.attachment.db.deleteMany({});
      await t.destroy(apos);
    });

    async function storedFiles(prefix) {
      const dir = path.join(__dirname, '/public/uploads/attachments');
      if (!await fs.pathExists(dir)) {
        return [];
      }
      return (await fs.readdir(dir)).filter(name => name.startsWith(prefix));
    }

    async function storedScripts() {
      const dir = path.join(__dirname, '/public/uploads/attachments');
      if (!await fs.pathExists(dir)) {
        return [];
      }
      const found = [];
      for (const name of await fs.readdir(dir)) {
        const content = await fs.readFile(path.join(dir, name));
        if (content.includes('<script')) {
          found.push(name);
        }
      }
      return found;
    }

    for (const name of [ 'vector.jpg', 'vector.png', 'vector.gif', 'vector.webp' ]) {
      it(`refuses SVG content uploaded as ${name}`, async function() {
        const file = path.join(tempDir, name);
        await fs.writeFile(file, svg);
        const before = await apos.attachment.db.countDocuments({});

        await assert.rejects(apos.attachment.insert(apos.task.getReq(), {
          name,
          path: file
        }), { name: 'invalid' });

        assert.equal(await apos.attachment.db.countDocuments({}), before);
        assert.deepEqual(await storedScripts(), []);
      });
    }

    it('still stores a JPEG uploaded as .png with its true extension', async function() {
      const file = path.join(tempDir, 'photo.png');
      await fs.copy(path.join(__dirname, '/data/upload_tests/crop_image.jpeg'), file);
      const attachment = await apos.attachment.insert(apos.task.getReq(), {
        name: 'photo.png',
        path: file
      });
      assert.equal(attachment.extension, 'jpg');
      assert(
        (await storedFiles(`${attachment._id}-`)).includes(`${attachment._id}-photo.jpg`)
      );
    });

    it('still sanitizes a real SVG upload', async function() {
      const file = path.join(tempDir, 'drawing.svg');
      await fs.writeFile(file, svg);
      const attachment = await apos.attachment.insert(apos.task.getReq(), {
        name: 'drawing.svg',
        path: file
      });
      assert.equal(attachment.extension, 'svg');
      assert.deepEqual(await storedScripts(), []);
    });
  });
}
