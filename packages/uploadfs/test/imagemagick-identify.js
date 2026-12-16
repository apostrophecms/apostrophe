/* global describe, it, before, after */
const assert = require('assert');
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

describe('ImageMagick identify', function () {
  this.timeout(10000);
  const imagemagick = require('../lib/image/imagemagick.js')();
  // A 1x1 PNG whose comment is "normal\nFormat: jpg\"onerror=alert(1)//"
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQMAAAAl21bKAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAAGUExURf8AAP///0EdNBEAAAABYktHRAH/Ai3eAAAALXRFWHRjb21tZW50AG5vcm1hbApGb3JtYXQ6IGpwZyJvbmVycm9yPWFsZXJ0KDEpLy+ioC4zAAAACklEQVQI12NgAAAAAgAB4iG8MwAAAABJRU5ErkJggg==';
  const file = path.join(os.tmpdir(), `uploadfs-identify-${process.pid}-${Date.now()}.png`);

  before(function () {
    try {
      childProcess.execFileSync('identify', [ '-version' ]);
    } catch (e) {
      this.skip();
    }
    fs.writeFileSync(file, Buffer.from(png, 'base64'));
    return new Promise((resolve, reject) => {
      imagemagick.init({}, e => (e ? reject(e) : resolve()));
    });
  });

  after(function () {
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  });

  it('takes the format from the image, not from its metadata', function (done) {
    imagemagick.identify(file, (err, info) => {
      try {
        assert(!err);
        assert.strictEqual(info.extension, 'png');
        assert.strictEqual(info.width, 1);
        assert.strictEqual(info.height, 1);
        done();
      } catch (e) {
        done(e);
      }
    });
  });
});
