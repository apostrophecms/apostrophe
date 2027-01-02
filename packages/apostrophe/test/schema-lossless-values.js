const assert = require('assert').strict;
const t = require('../test-lib/test.js');

// A field type may store something other than the value it was given: a number
// clamped to its limits, text cut to its maximum. A lossless save, one that
// passes `drops`, must hear of it. Any other save stays lenient. See #5904.

describe('Schema - values changed by conversion', function() {

  let apos;
  const choices = [
    {
      label: 'Red',
      value: 'red'
    },
    {
      label: 'Blue',
      value: 'blue'
    }
  ];
  const fields = {
    colors: {
      type: 'checkboxes',
      choices
    },
    qty: {
      type: 'integer',
      min: 0,
      max: 10
    },
    atLeast: {
      type: 'integer',
      min: 5
    },
    weight: {
      type: 'float',
      min: 0,
      max: 5.5
    },
    atMost: {
      type: 'float',
      max: 5.5
    },
    code: {
      type: 'string',
      max: 5
    },
    active: { type: 'boolean' },
    link: { type: 'url' },
    day: {
      type: 'date',
      min: '2026-01-01',
      max: '2028-12-31'
    }
  };

  this.timeout(t.timeout);

  after(function() {
    return t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module
    });
  });

  // `[ field, given, stored, message ]`
  const changed = [
    [ 'colors', [ 'red', 'purple' ], [ 'red' ], 'Not among the choices ("red", "blue"): "purple".' ],
    [ 'colors', 'green', [], 'Not among the choices ("red", "blue"): "green".' ],
    [ 'colors', 5, [], 'Not among the choices ("red", "blue"): 5.' ],
    [ 'qty', 25, 10, 'Outside the range 0 to 10.' ],
    [ 'qty', -3, 0, 'Outside the range 0 to 10.' ],
    [ 'qty', 7.9, 7, 'Not a whole number.' ],
    [ 'qty', '7abc', 7, 'Not a whole number.' ],
    [ 'atLeast', 4, 5, 'Below the minimum of 5.' ],
    [ 'atLeast', 0, 5, 'Below the minimum of 5.' ],
    [ 'weight', 9.75, 5.5, 'Outside the range 0 to 5.5.' ],
    [ 'weight', '5,5', 5, 'Not a number.' ],
    [ 'atMost', 6, 5.5, 'Above the maximum of 5.5.' ],
    [ 'code', 'ABCDEFGH', 'ABCDE', 'Longer than the maximum of 5 characters.' ],
    [ 'code', { a: 1 }, '', 'Not a string.' ],
    [ 'active', 'maybe', false, 'Not true or false.' ],
    [ 'active', 'never', false, 'Not true or false.' ],
    [ 'link', 'javascript:alert(1)', undefined, 'Not a URL this field accepts.' ],
    [ 'day', '2029-01-01', undefined, 'Outside the range 2026-01-01 to 2028-12-31.' ],
    [ 'day', '2025-12-31', undefined, 'Outside the range 2026-01-01 to 2028-12-31.' ]
  ];

  // `[ field, given, stored ]`: nothing lost, whatever the cleanup
  const kept = [
    [ 'colors', [ 'red', 'blue' ], [ 'red', 'blue' ] ],
    [ 'colors', 'red,blue', [ 'red', 'blue' ] ],
    [ 'colors', '', [] ],
    [ 'colors', [], [] ],
    [ 'colors', null, [] ],
    [ 'qty', 10, 10 ],
    [ 'qty', 0, 0 ],
    [ 'qty', '7', 7 ],
    [ 'qty', ' 7 ', 7 ],
    [ 'qty', '', null ],
    [ 'qty', null, null ],
    [ 'atLeast', undefined, null ],
    [ 'weight', 5.5, 5.5 ],
    [ 'weight', '1.50', 1.5 ],
    [ 'weight', '', null ],
    [ 'code', 'ABCDE', 'ABCDE' ],
    [ 'code', '  ABCDE  ', 'ABCDE' ],
    [ 'code', 123, '123' ],
    [ 'code', '', '' ],
    [ 'code', undefined, '' ],
    [ 'active', true, true ],
    [ 'active', false, false ],
    [ 'active', 'Yes', true ],
    [ 'active', '0', false ],
    [ 'active', null, false ],
    [ 'link', 'example.com', 'https://example.com' ],
    [ 'link', '', undefined ],
    [ 'day', '2027-01-16', '2027-01-16' ],
    [ 'day', '', null ]
  ];

  for (const [ name, given, stored, message ] of changed) {
    const label = `${name}: ${JSON.stringify(given)}`;
    it(`reports ${label} to a lossless save`, async function() {
      const { drops } = await convert(name, given, { drops: [] });
      assert.deepEqual(drops, [ {
        path: name,
        reason: 'invalid',
        message
      } ]);
    });

    it(`stays lenient with ${label} otherwise`, async function() {
      const { destination } = await convert(name, given);
      assert.deepEqual(destination[name], stored);
    });
  }

  for (const [ name, given, stored ] of kept) {
    it(`accepts ${name}: ${JSON.stringify(given)} in a lossless save`, async function() {
      const { destination, drops } = await convert(name, given, { drops: [] });
      assert.deepEqual(drops, []);
      assert.deepEqual(destination[name], stored);
    });
  }

  it('names the whole path of a value nested in an array', async function() {
    const schema = [ {
      name: 'items',
      type: 'array',
      schema: [ {
        name: 'qty',
        ...fields.qty
      } ]
    } ];
    const drops = [];
    await apos.schema.convert(apos.task.getReq(), schema, {
      items: [ { qty: 1 }, { qty: 11 } ]
    }, {}, { drops });
    assert.deepEqual(drops.map(drop => drop.path), [ 'items.1.qty' ]);
  });

  it('does not report a stored date given back, though the limits now exclude it', async function() {
    const day = '2020-01-01';
    const { destination, drops } = await convert('day', day, {
      drops: [],
      destination: { day }
    });
    assert.deepEqual(drops, []);
    assert.equal(destination.day, day);
  });

  async function convert(name, given, { drops, destination = {} } = {}) {
    const schema = [ {
      name,
      ...fields[name]
    } ];
    await apos.schema.convert(
      apos.task.getReq(),
      schema,
      { [name]: structuredClone(given) },
      destination,
      { drops }
    );
    return {
      destination,
      drops
    };
  }
});
