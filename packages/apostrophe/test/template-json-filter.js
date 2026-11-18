const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('Templates: json filter', function() {

  let apos;
  let json;

  this.timeout(t.timeout);

  before(async function() {
    apos = await t.create({
      root: module
    });
    const req = apos.task.getReq();
    json = apos.template.getEnv(req, apos.template).getFilter('json');
  });

  after(async function() {
    return t.destroy(apos);
  });

  it('should not let any spelling of a script end tag through', function() {
    const data = {
      title: '</script ><script>globalThis.__xss=1</script >',
      tab: '</script\t>',
      slash: '</script/>',
      upper: '</SCRIPT>',
      comment: '<!-- <script>'
    };
    const output = json(data).toString();
    assert(!output.includes('<'), output);
    assert.deepEqual(JSON.parse(output), data);
  });

  it('should escape a whitespace-terminated script end tag in jsonForHtml', function() {
    const output = apos.template.jsonForHtml('</script >');
    assert(!output.includes('<'), output);
    assert.equal(JSON.parse(output), '</script >');
  });

  it('should render undefined as null', function() {
    assert.equal(json(undefined).toString(), 'null');
  });

  it('should escape line and paragraph separators', function() {
    const output = json('a\u2028b\u2029c').toString();
    assert.equal(output, '"a\\u2028b\\u2029c"');
  });

  it('should render compact JSON', function() {
    assert.equal(json({
      a: 1,
      b: [ 2, 3 ]
    }).toString(), '{"a":1,"b":[2,3]}');
  });
});
