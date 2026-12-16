const t = require('../test-lib/test');
const assert = require('assert');

describe('Relationship duplicate ids', function() {
  this.timeout(t.timeout);

  let apos;
  let jar;
  let related;

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        'dup-related': {
          extend: '@apostrophecms/piece-type',
          options: {
            publicApiProjection: {
              title: 1
            }
          }
        },
        'dup-thing': {
          extend: '@apostrophecms/piece-type',
          options: {
            publicApiProjection: {
              title: 1,
              _related: 1
            }
          },
          fields: {
            add: {
              _related: {
                type: 'relationship',
                withType: 'dup-related'
              }
            }
          }
        }
      }
    });
    await t.createUser(apos, 'editor');
    jar = await t.loginAs(apos, 'editor');
    await apos.http.get('/', { jar });
    related = await apos.modules['dup-related'].insert(apos.task.getReq(), {
      title: 'Related One'
    });
  });

  after(function() {
    return t.destroy(apos);
  });

  it('stores each related document only once when the REST input repeats it', async function() {
    const thing = await apos.http.post('/api/v1/dup-thing', {
      jar,
      body: {
        title: 'Thing',
        _related: [
          ...Array(50).fill({ _id: related._id }),
          related._id,
          'Related One'
        ]
      }
    });
    assert.strictEqual(thing._related.length, 1);
    const stored = await apos.doc.db.findOne({ _id: thing._id });
    assert.deepStrictEqual(stored.relatedIds, [ related.aposDocId ]);
    const anonymous = await apos.http.get(`/api/v1/dup-thing/${thing._id}`, {});
    assert.strictEqual(anonymous._related.length, 1);
    assert.strictEqual(anonymous._related[0].title, 'Related One');
  });

  it('keeps the first occurrence and the order of distinct related documents', async function() {
    const req = apos.task.getReq();
    const second = await apos.modules['dup-related'].insert(req, {
      title: 'Related Two'
    });
    const schema = apos.modules['dup-thing'].schema;
    const field = schema.find(field => field.name === '_related');
    const destination = {};
    await apos.schema.convert(req, [ field ], {
      _related: [
        { _id: second._id },
        { _id: related._id },
        { _id: second._id },
        related._id
      ]
    }, destination);
    assert.deepStrictEqual(
      destination._related.map(doc => doc._id),
      [ second._id, related._id ]
    );
  });

  it('drops repeated ids when relationships are not fetched', async function() {
    const req = apos.task.getReq();
    const schema = apos.modules['dup-thing'].schema;
    const field = schema.find(field => field.name === '_related');
    const destination = {};
    await apos.schema.convert(req, [ field ], {
      _related: [
        related._id,
        { _id: related._id },
        related._id
      ]
    }, destination, {
      fetchRelationships: false
    });
    assert.deepStrictEqual(
      destination._related.map(doc => doc._id),
      [ related._id ]
    );
  });
});
