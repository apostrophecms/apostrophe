const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('Templates: striptags filter', function() {

  let apos;
  let striptags;

  this.timeout(t.timeout);

  before(async function() {
    apos = await t.create({
      root: module
    });
    const req = apos.task.getReq();
    striptags = apos.template.getEnv(req, apos.template).getFilter('striptags');
  });

  after(async function() {
    return t.destroy(apos);
  });

  it('should remove tags, leaving only the text', function() {
    assert.equal(striptags('<p>Hello <b class="x">world</b></p>'), 'Hello world');
    assert.equal(striptags('no tags here'), 'no tags here');
    assert.equal(striptags('<P>Upper</P>\n<br/>case'), 'Upper\ncase');
  });

  it('should treat malformed markup the same way as before', function() {
    // A tag runs from "<" to the next ">", even if it contains another "<"
    assert.equal(striptags('a<b<c>d'), 'ad');
    // "<>" is not a tag
    assert.equal(striptags('a <> b'), 'a <> b');
    assert.equal(striptags('a <>b> c'), 'a <>b> c');
    // An unclosed "<" is left alone
    assert.equal(striptags('1 < 2 and 3 <x'), '1 < 2 and 3 <x');
    assert.equal(striptags('<b>x</b> < y'), 'x < y');
  });

  it('should throw on null as before', function() {
    assert.throws(() => striptags(null), TypeError);
  });

  it('should strip unclosed "<" sequences in linear time', function() {
    const input = '<a'.repeat(100000);
    const start = Date.now();
    const result = striptags(input);
    const elapsed = Date.now() - start;
    assert.equal(result, input);
    assert(elapsed < 1000, `took ${elapsed}ms`);
  });
});
