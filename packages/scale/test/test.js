import assert from 'node:assert/strict';
import scale from '../index.js';

// Node.js has no image decoder or canvas, so these stand in for the
// browser's. A "file" here states the dimensions it decodes to
describe('scale', function () {
  const saved = {};
  let files;
  let revoked;
  let drawn;
  let exportable;

  beforeEach(function () {
    files = new Map();
    revoked = [];
    drawn = null;
    exportable = true;
    saved.createObjectURL = URL.createObjectURL;
    saved.revokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = file => {
      const url = `blob:${files.size}`;
      files.set(url, file);
      return url;
    };
    URL.revokeObjectURL = url => revoked.push(url);
    globalThis.Image = class extends EventTarget {
      setAttribute(name, url) {
        const file = files.get(url);
        this.width = file.width;
        this.height = file.height;
        setTimeout(() => this.dispatchEvent(new Event(file.width ? 'load' : 'error')), 0);
      }
    };
    globalThis.document = {
      createElement: () => ({
        getContext: () => ({
          drawImage: (img, x, y, width, height) => {
            drawn = {
              width,
              height
            };
          }
        }),
        toBlob(callback, type) {
          callback(exportable
            ? {
              type,
              width: this.width,
              height: this.height
            }
            : null
          );
        }
      })
    };
  });

  afterEach(function () {
    Object.assign(URL, saved);
    delete globalThis.Image;
    delete globalThis.document;
  });

  const image = (width, height, type = 'image/jpeg') => ({
    width,
    height,
    type
  });
  const max = {
    maxWidth: 1600,
    maxHeight: 1200
  };

  it('returns a file that already fits untouched', async function () {
    const file = image(1600, 1200);
    assert.equal(await scale(file, max), file);
    assert.equal(drawn, null);
    assert.equal(revoked.length, 1);
  });

  it('scales to fit both dimensions, keeping the aspect ratio and type', async function () {
    assert.deepEqual(await scale(image(3200, 1600), max), image(1600, 800));
    assert.deepEqual(await scale(image(1600, 2400), max), image(800, 1200));
    assert.deepEqual(await scale(image(4000, 4000), max), image(1200, 1200));
    assert.equal(revoked.length, 3);
  });

  it('never scales a dimension down to nothing', async function () {
    assert.deepEqual(await scale(image(10000, 2), max), image(1600, 1));
  });

  it('accepts a new type as a string, an object or a function', async function () {
    for (const type of [
      'image/webp',
      { 'image/jpeg': 'image/webp' },
      name => name.replace('jpeg', 'webp')
    ]) {
      assert.deepEqual(
        await scale(image(100, 50), {
          ...max,
          type
        }),
        image(100, 50, 'image/webp')
      );
    }
  });

  it('rejects a type that is not mapped', async function () {
    await assert.rejects(scale(image(100, 50), {
      ...max,
      type: { 'image/gif': 'image/png' }
    }), /image\/jpeg cannot be resolved/);
  });

  it('rejects when the file cannot be decoded, unless fallback is set', async function () {
    const file = image(0, 0);
    await assert.rejects(scale(file, max), /Could not load/);
    assert.equal(await scale(file, {
      ...max,
      fallback: true
    }), file);
    assert.equal(revoked.length, 2);
  });

  it('rejects when the canvas cannot be exported, unless fallback is set', async function () {
    exportable = false;
    const file = image(3200, 1600);
    await assert.rejects(scale(file, max), /Could not convert/);
    assert.equal(await scale(file, {
      ...max,
      fallback: true
    }), file);
  });
});
