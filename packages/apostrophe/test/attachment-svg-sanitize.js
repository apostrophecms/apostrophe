const t = require('../test-lib/test.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const svgDataUri = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');

describe('Attachment SVG sanitization', function() {
  this.timeout(t.timeout);

  let apos;
  let out;

  before(async function() {
    apos = await t.create({
      root: module
    });
    const file = path.join(os.tmpdir(), `apos-svg-sanitize-${process.pid}-${Date.now()}.svg`);
    fs.writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">
  <defs><path id="shape" d="M0 0 L10 10 Z"/></defs>
  <use id="local-use" xlink:href="#shape"/>
  <image id="embedded-xlink" width="10" height="10" xlink:href="${png}"/>
  <image id="embedded-href" width="10" height="10" href="${png}"/>
  <image id="embedded-svg" width="10" height="10" xlink:href="${svgDataUri}"/>
  <image id="external" width="10" height="10" xlink:href="https://example.com/tracker.png"/>
  <a id="script-link" xlink:href="javascript:alert(1)"><rect width="5" height="5"/></a>
  <use id="remote-use" xlink:href="https://example.com/sprite.svg#icon"/>
  <script>alert(1)</script>
</svg>`);
    await apos.attachment.sanitizeSvg(file);
    out = fs.readFileSync(file, 'utf8');
    fs.unlinkSync(file);
  });

  after(function() {
    return t.destroy(apos);
  });

  it('keeps local references', function() {
    assert(out.includes('id="local-use"'));
  });

  it('keeps embedded raster images referenced with xlink:href', function() {
    assert(out.includes('id="embedded-xlink"'));
    assert(out.includes(png));
  });

  it('keeps embedded raster images referenced with href', function() {
    assert(out.includes('id="embedded-href"'));
  });

  it('removes embedded SVG documents, external references and scripts', function() {
    assert(!out.includes('id="embedded-svg"'));
    assert(!out.includes('image/svg+xml'));
    assert(!out.includes('id="external"'));
    assert(!out.includes('example.com'));
    assert(!out.includes('javascript:'));
    assert(!out.includes('<script'));
  });

  it('rejects a small SVG that would take too much memory to sanitize', async function() {
    this.timeout(120000);
    // Misnested formatting elements are recreated for every later
    // paragraph, so a few kilobytes expand to hundreds of thousands of
    // elements
    let svg = '<svg xmlns="http://www.w3.org/2000/svg"><div>';
    for (let i = 0; i < 150; i++) {
      svg += `<b c="${i}">`;
    }
    svg += '</div>' + '<div>x</div>'.repeat(2000) + '</svg>';
    const file = path.join(os.tmpdir(), `apos-svg-sanitize-memory-${process.pid}-${Date.now()}.svg`);
    fs.writeFileSync(file, svg);
    try {
      await assert.rejects(apos.attachment.sanitizeSvg(file));
    } finally {
      fs.unlinkSync(file);
    }
  });

  it('rejects an SVG that takes too long to sanitize', async function() {
    this.timeout(120000);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg">' + '<g>'.repeat(20000) + '<rect/>' + '</g>'.repeat(20000) + '</svg>';
    const file = path.join(os.tmpdir(), `apos-svg-sanitize-time-${process.pid}-${Date.now()}.svg`);
    fs.writeFileSync(file, svg);
    const limits = apos.attachment.options.svgSanitizationLimits;
    apos.attachment.options.svgSanitizationLimits = { time: 2000 };
    const start = Date.now();
    try {
      await assert.rejects(apos.attachment.sanitizeSvg(file));
    } finally {
      apos.attachment.options.svgSanitizationLimits = limits;
      fs.unlinkSync(file);
    }
    assert(Date.now() - start < 10000);
  });
});
