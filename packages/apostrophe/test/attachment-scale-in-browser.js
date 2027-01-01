const assert = require('node:assert/strict');
const t = require('../test-lib/test.js');

const getLib = async () => import(
  '../modules/@apostrophecms/attachment/ui/apos/lib/upload.js'
);

describe('Attachment scaleInBrowser option', function () {
  this.timeout(t.timeout);

  describe('browser data', function () {
    let apos;

    afterEach(async function () {
      await t.destroy(apos);
      apos = null;
    });

    for (const scaleInBrowser of [ undefined, true ]) {
      it(`is ${!!scaleInBrowser} when the option is ${scaleInBrowser}`, async function () {
        apos = await t.create({
          root: module,
          modules: {
            '@apostrophecms/attachment': {
              options: scaleInBrowser ? { scaleInBrowser } : {}
            }
          }
        });
        const data = apos.attachment.getBrowserData(apos.task.getReq());
        assert.equal(data.scaleInBrowser, !!scaleInBrowser);
      });
    }
  });

  // Node.js has no image decoder or canvas, so these stand in for the
  // browser's. Every image decodes to 4000x2000
  describe('upload', function () {
    const names = [ 'window', 'apos', 'Image', 'document' ];
    let canvas;
    let posted;
    let decodable;

    beforeEach(function () {
      canvas = null;
      posted = null;
      decodable = true;
      global.window = { FormData };
      global.apos = {
        attachment: {
          scaleInBrowser: true,
          fileGroups: [
            {
              name: 'images',
              extensions: [ 'gif', 'jpg', 'png', 'svg', 'webp', 'avif' ],
              extensionMaps: { jpeg: 'jpg' }
            },
            {
              name: 'office',
              extensions: [ 'pdf' ],
              extensionMaps: {}
            }
          ],
          imageSizes: [
            {
              name: 'small',
              width: 200,
              height: 3000
            },
            {
              name: 'max',
              width: 1600,
              height: 1000
            }
          ]
        },
        http: {
          async post(url, options) {
            posted = {
              url,
              options
            };
            return { _id: 'attachment' };
          }
        }
      };
      global.Image = class extends EventTarget {
        setAttribute() {
          this.width = 4000;
          this.height = 2000;
          setTimeout(() => this.dispatchEvent(new Event(decodable ? 'load' : 'error')), 0);
        }
      };
      global.document = {
        createElement() {
          canvas = {
            getContext: () => ({ drawImage() {} }),
            toBlob(callback, type) {
              const supported = [ 'image/jpeg', 'image/png', 'image/webp' ].includes(type);
              callback(new Blob([ 'scaled' ], { type: supported ? type : 'image/png' }));
            }
          };
          return canvas;
        }
      };
    });

    afterEach(function () {
      for (const name of names) {
        delete global[name];
      }
    });

    async function upload(name, type, options, original = 'original') {
      const { uploadAttachment } = await getLib();
      const file = new File([ original ], name, { type });
      const attachment = await uploadAttachment(file, options);
      assert.deepEqual(attachment, { _id: 'attachment' });
      assert.equal(posted.url, '/api/v1/@apostrophecms/attachment/upload');
      const sent = posted.options.body.get('file');
      return {
        name: sent.name,
        type: sent.type,
        content: await sent.text()
      };
    }

    it('scales the images group to the largest size', async function () {
      for (const [ name, type, newName, newType ] of [
        [ 'a.b.jpg', 'image/jpeg', 'a.b.jpg', 'image/jpeg' ],
        [ 'a.JPEG', 'image/jpeg', 'a.JPEG', 'image/jpeg' ],
        [ 'a.png', 'image/png', 'a.png', 'image/png' ],
        [ 'a.webp', 'image/webp', 'a.webp', 'image/webp' ],
        // Not a type browsers can write
        [ 'a.b.avif', 'image/avif', 'a.b.png', 'image/png' ]
      ]) {
        canvas = null;
        assert.deepEqual(await upload(name, type), {
          name: newName,
          type: newType,
          content: 'scaled'
        });
        assert.equal(canvas.width, 1600);
        assert.equal(canvas.height, 800);
      }
    });

    it('uploads GIF and SVG files untouched', async function () {
      for (const [ name, type ] of [
        [ 'a.gif', 'image/gif' ],
        [ 'a.GIF', 'image/gif' ],
        [ 'a.svg', 'image/svg+xml' ]
      ]) {
        assert.deepEqual(await upload(name, type), {
          name,
          type,
          content: 'original'
        });
      }
      assert.equal(canvas, null);
    });

    it('uploads an animated WebP untouched, but scales a still one', async function () {
      // The start of a real file of each kind, up to the flags
      const header = flags => Buffer.concat([
        Buffer.from('RIFF\0\0\0\0WEBPVP8X\x0a\0\0\0', 'latin1'),
        Buffer.from([ flags, 0, 0, 0 ])
      ]);
      // Animation, then animation and alpha
      for (const flags of [ 0x02, 0x12 ]) {
        const { content } = await upload('a.webp', 'image/webp', {}, header(flags));
        assert.notEqual(content, 'scaled');
        assert.equal(canvas, null);
      }
      // Alpha only
      assert.equal(
        (await upload('a.webp', 'image/webp', {}, header(0x10))).content,
        'scaled'
      );
    });

    it('passes other options on', async function () {
      await upload('a.jpg', 'image/jpeg', { busy: true });
      assert.equal(posted.options.busy, true);
    });

    it('uploads the original when the option is off', async function () {
      global.apos.attachment.scaleInBrowser = false;
      assert.equal((await upload('a.jpg', 'image/jpeg')).content, 'original');
      assert.equal(canvas, null);
    });

    it('uploads files of other groups untouched', async function () {
      assert.equal((await upload('a.pdf', 'application/pdf')).content, 'original');
      assert.equal(canvas, null);
    });

    it('uploads the original when the browser cannot decode it', async function () {
      decodable = false;
      assert.deepEqual(await upload('a.png', 'image/png'), {
        name: 'a.png',
        type: 'image/png',
        content: 'original'
      });
    });
  });
});
