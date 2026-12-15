const t = require('../test-lib/test.js');
const assert = require('assert');

describe('Caches', function() {

  after(async function() {
    return t.destroy(apos);
  });

  this.timeout(t.timeout);

  let apos;
  it('should exist on the apos object', async function() {
    apos = await t.create({
      root: module
    });
    assert(apos.cache);
  });
  it('should not contain capuchin yet', async function() {
    assert(!(await apos.cache.get('test', 'capuchin')));
  });
  it('should allow us to store capuchin', async function() {
    await apos.cache.set('test', 'capuchin', { message: 'eek eek' });
  });
  it('second cache can contain capuchin with a different value', async function() {
    await apos.cache.set('test2', 'capuchin', { message: 'ook ook' });
    assert.strictEqual((await apos.cache.get('test', 'capuchin')).message, 'eek eek');
    assert.strictEqual((await apos.cache.get('test2', 'capuchin')).message, 'ook ook');
  });
  it('should now contain capuchin', async function() {
    const monkey = await apos.cache.get('test', 'capuchin');
    assert(monkey);
    assert(monkey.message === 'eek eek');
  });
  it('should not crash on clear #2', async function() {
    await apos.cache.clear('test');
  });
  it('should not contain capuchin anymore', async function() {
    assert(!(await apos.cache.get('test', 'capuchin')));
  });
  it('but test2 cache still does contain capuchin', async function() {
    assert.strictEqual((await apos.cache.get('test2', 'capuchin')).message, 'ook ook');
  });
  it('unique key index does block double insert in same namespace', async function() {
    try {
      await apos.cache.cacheCollection.insert({
        name: 'test2',
        key: 'capuchin'
      });
      // That's bad, we should be blocked
      assert(false);
    } catch (e) {
      // That's good, we were blocked
    }
  });
});

describe('Cache counters', function() {
  this.timeout(t.timeout);

  let apos;

  before(async function() {
    apos = await t.create({
      root: module
    });
  });

  after(async function() {
    return t.destroy(apos);
  });

  it('starts a counter at 1 and increments it', async function() {
    assert.strictEqual(await apos.cache.incr('counters', 'simple'), 1);
    assert.strictEqual(await apos.cache.incr('counters', 'simple'), 2);
    assert.strictEqual(await apos.cache.get('counters', 'simple'), 2);
  });

  it('increments a value stored with set', async function() {
    await apos.cache.set('counters', 'stored', 5);
    assert.strictEqual(await apos.cache.incr('counters', 'stored'), 6);
  });

  it('counts every one of many simultaneous increments', async function() {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => apos.cache.incr('counters', 'simultaneous', 60))
    );
    assert.strictEqual(Math.max(...results), 20);
    assert.strictEqual(await apos.cache.get('counters', 'simultaneous'), 20);
  });

  it('gives each of many simultaneous increments its own count', async function() {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => apos.cache.incr('counters', 'own', 60))
    );
    assert.deepStrictEqual(
      results.sort((a, b) => a - b),
      Array.from({ length: 20 }, (value, i) => i + 1)
    );
  });

  it('sets the lifetime only when the counter starts', async function() {
    await apos.cache.incr('counters', 'lifetime', 60);
    const { expires } = await apos.cache.cacheCollection.findOne({
      namespace: 'counters',
      key: 'lifetime'
    });
    assert(expires > new Date(Date.now() + 50000));
    await apos.cache.incr('counters', 'lifetime', 3600);
    const after = await apos.cache.cacheCollection.findOne({
      namespace: 'counters',
      key: 'lifetime'
    });
    assert.strictEqual(after.expires.getTime(), expires.getTime());
  });

  it('starts over when the counter has expired', async function() {
    await apos.cache.set('counters', 'expired', 10, 60);
    await apos.cache.cacheCollection.updateOne({
      namespace: 'counters',
      key: 'expired'
    }, {
      $set: {
        expires: new Date(Date.now() - 1000)
      }
    });
    assert.strictEqual(await apos.cache.incr('counters', 'expired', 60), 1);
    assert.strictEqual(await apos.cache.get('counters', 'expired'), 1);
  });
});

describe('Cache counters with an alternative cache that has no incr method', function() {
  this.timeout(t.timeout);

  let apos;

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        // An in-memory cache standing in for an alternative cache
        // implementation written before the incr method existed
        '@apostrophecms/cache': {
          methods(self) {
            const store = new Map();
            return {
              async enableCollection() {},
              async get(namespace, key) {
                const entry = store.get(`${namespace}:${key}`);
                if (!entry || (entry.expires && (entry.expires < Date.now()))) {
                  return undefined;
                }
                // Yield, as a remote cache would, so that simultaneous
                // read-modify-write cycles would interleave without a lock
                await new Promise(resolve => setImmediate(resolve));
                return entry.value;
              },
              async set(namespace, key, value, lifetime) {
                store.set(`${namespace}:${key}`, {
                  value,
                  expires: lifetime ? (Date.now() + lifetime * 1000) : null
                });
              },
              async delete(namespace, key) {
                store.delete(`${namespace}:${key}`);
              },
              async clear(namespace) {
                for (const name of store.keys()) {
                  if (name.startsWith(`${namespace}:`)) {
                    store.delete(name);
                  }
                }
              }
            };
          }
        }
      }
    });
  });

  after(async function() {
    return t.destroy(apos);
  });

  it('starts a counter at 1 and increments it', async function() {
    assert.strictEqual(await apos.cache.incr('counters', 'simple'), 1);
    assert.strictEqual(await apos.cache.incr('counters', 'simple'), 2);
    assert.strictEqual(await apos.cache.get('counters', 'simple'), 2);
  });

  it('counts every one of many simultaneous increments', async function() {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => apos.cache.incr('counters', 'simultaneous', 60))
    );
    assert.strictEqual(Math.max(...results), 20);
    assert.strictEqual(await apos.cache.get('counters', 'simultaneous'), 20);
  });
});
