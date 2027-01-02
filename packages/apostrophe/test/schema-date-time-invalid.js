const assert = require('assert').strict;
const t = require('../test-lib/test.js');

// A `date` or `time` value that can't be read is refused, not stored
// as today's date or the current time. See #5873.

describe('Schema - unreadable dates and times', function() {

  let apos;
  const schema = [
    {
      name: 'day',
      type: 'date',
      required: true
    },
    {
      name: 'at',
      type: 'time'
    },
    {
      name: 'closes',
      type: 'time',
      required: true
    },
    {
      name: 'ranged',
      type: 'date',
      min: '2026-01-01',
      max: '2028-12-31'
    },
    {
      name: 'publishAt',
      type: 'dateAndTime'
    },
    {
      name: 'dayWithDefault',
      type: 'date',
      def: '2027-03-01'
    },
    {
      name: 'timeWithDefault',
      type: 'time',
      def: '09:00:00'
    }
  ];
  const valid = {
    day: '2027-01-16',
    at: '4pm',
    closes: '17:30'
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

  async function convert(input, destination = {}) {
    await apos.schema.convert(apos.task.getReq(), schema, input, destination);
    return destination;
  }

  async function refusal(input) {
    try {
      await convert(input);
    } catch (errors) {
      return errors.map(error => `${error.path}:${error.name}`);
    }
    assert.fail('the value should have been refused');
  }

  it('stores readable values in 24-hour form', async function() {
    const result = await convert(valid);
    assert.equal(result.day, '2027-01-16');
    assert.equal(result.at, '16:00:00');
    assert.equal(result.closes, '17:30:00');
  });

  it('refuses a date that is not a date', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      day: 'next Friday'
    }), [ 'day:invalid' ]);
  });

  it('refuses a day that does not exist', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      day: '2027-02-31'
    }), [ 'day:invalid' ]);
  });

  it('refuses a time that is not a time', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      at: 'lunchtime'
    }), [ 'at:invalid' ]);
  });

  it('refuses a time outside the 24-hour clock', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      at: '13:75'
    }), [ 'at:invalid' ]);
  });

  it('refuses a required date that is left out', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      day: undefined
    }), [ 'day:required' ]);
  });

  it('refuses a required time that is left out', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      closes: undefined
    }), [ 'closes:required' ]);
  });

  it('leaves an optional time empty when it is left out', async function() {
    const result = await convert({
      ...valid,
      at: undefined
    });
    assert.equal(result.at, null);
  });

  it('refuses an unreadable date in a field with a min and max', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      ranged: 'next Friday'
    }), [ 'ranged:invalid' ]);
  });

  it('uses the default of an optional date that is left out', async function() {
    const result = await convert(valid);
    assert.equal(result.dayWithDefault, '2027-03-01');
  });

  it('uses the default of an optional time that is left out', async function() {
    const result = await convert(valid);
    assert.equal(result.timeWithDefault, '09:00:00');
  });

  it('lets a date with a default be cleared, and stay cleared', async function() {
    const input = {
      ...valid,
      dayWithDefault: ''
    };
    const cleared = await convert(input, { dayWithDefault: '2027-03-01' });
    assert.equal(cleared.dayWithDefault, null);
    const again = await convert(input, cleared);
    assert.equal(again.dayWithDefault, null);
  });

  it('stores a readable date and time as given', async function() {
    const result = await convert({
      ...valid,
      publishAt: '2027-01-16T16:00:00.000Z'
    });
    assert.equal(result.publishAt, '2027-01-16T16:00:00.000Z');
  });

  it('stores a date and time with a negative UTC offset as given', async function() {
    const result = await convert({
      ...valid,
      publishAt: '2027-01-16T16:00:00-05:00'
    });
    assert.equal(result.publishAt, '2027-01-16T16:00:00-05:00');
  });

  it('refuses a date and time that is neither', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      publishAt: 'next Friday'
    }), [ 'publishAt:invalid' ]);
  });

  it('refuses a date and time on a day that does not exist', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      publishAt: '2027-02-31T16:00:00.000Z'
    }), [ 'publishAt:invalid' ]);
  });

  it('refuses a day that does not exist with a negative UTC offset', async function() {
    assert.deepEqual(await refusal({
      ...valid,
      publishAt: '2027-02-31T16:00:00-05:00'
    }), [ 'publishAt:invalid' ]);
  });
});
