const assert = require('assert');
const testUtil = require('apostrophe/test-lib/test');
const range = require('lodash.range');

describe('Apostrophe cache implementation in Redis', function() {
  let apos;

  this.timeout(10000);

  after(async () => {
    testUtil.destroy(apos);
  });

  it('should be a property of the apos object', async () => {
    apos = await testUtil.create({
      shortname: 'test-redis',
      testModule: true,
      modules: {
        '@apostrophecms/express': {
          options: {
            session: { secret: 'test-the-redis' }
          }
        },
        '@apostrophecms/cache-redis': {
          options: {
            redisActive: true
          }
        }
      }
    });

    assert(apos.modules['@apostrophecms/cache'].options.redisActive === true);
  });

  it('initializes a redis client', async () => {
    assert(apos.cache.client);
  });

  it('can store 2000 keys in Cache One', async function() {
    const values = range(0, 2000);
    const responses = [];
    for (const val of values) {
      const response = await apos.cache.set('cache-one', val, val);
      responses.push(response);
    }

    assert(responses.length === 2000);
    assert(!responses.find(r => r !== 'OK'));
  });
  it('can store 2000 keys in Cache Two', async function() {
    const values = range(2000, 4000);
    const responses = [];
    for (const val of values) {
      const response = await apos.cache.set('cache-two', val, val);
      responses.push(response);
    }

    assert(responses.length === 2000);
    assert(!responses.find(r => r !== 'OK'));
  });

  it('can retrieve key from cache 1', async function() {
    const val = await apos.cache.get('cache-one', 1000);
    assert(val === 1000);
  });
  it('can retrieve key from cache 2', async function() {
    const val = await apos.cache.get('cache-two', 3000);

    assert(val === 3000);
  });
  it('cannot retrieve Cache Two key from Cache One (namespacing)', async function() {
    const val = await apos.cache.get('cache-one', 3000);

    assert(val === undefined);
  });

  it('can clear a cache', async function() {
    await apos.cache.clear('cache-one');

    const val = await apos.cache.get('cache-one', 1000);
    assert(val === undefined);
  });
  it('can fetch a key from an uncleared cache', async function() {
    const val = await apos.cache.get('cache-two', 3000);

    assert(val === 3000);
  });
  // Timeout
  it('can store a key with a 1-second timeout', async function() {
    const response = await apos.cache.set('cache-one', 'timeout', 'timeout', 1);
    assert(response === 'OK');
  });

  it('can fetch that key within the 1-second timeout', async function() {
    const value = await apos.cache.get('cache-one', 'timeout');
    assert(value === 'timeout');
  });
  it('cannot fetch that key after 2 seconds', async function() {
    this.timeout(5000);

    await pause(2000);

    const value = await apos.cache.get('cache-one', 'timeout');
    assert(!value);
  });

  it('can increment a counter', async function() {
    await apos.cache.delete('counters', 'simple');
    assert.strictEqual(await apos.cache.incr('counters', 'simple'), 1);
    assert.strictEqual(await apos.cache.incr('counters', 'simple'), 2);
    assert.strictEqual(await apos.cache.get('counters', 'simple'), 2);
  });

  it('counts every one of many simultaneous increments', async function() {
    await apos.cache.delete('counters', 'simultaneous');
    const results = await Promise.all(
      range(0, 20).map(() => apos.cache.incr('counters', 'simultaneous', 60))
    );
    assert.strictEqual(Math.max(...results), 20);
    assert.strictEqual(await apos.cache.get('counters', 'simultaneous'), 20);
  });

  it('sets the lifetime of a counter only when it starts', async function() {
    this.timeout(5000);
    await apos.cache.delete('counters', 'timeout');
    assert.strictEqual(await apos.cache.incr('counters', 'timeout', 1), 1);
    assert.strictEqual(await apos.cache.incr('counters', 'timeout', 60), 2);

    await pause(2000);

    assert.strictEqual(await apos.cache.get('counters', 'timeout'), undefined);
    assert.strictEqual(await apos.cache.incr('counters', 'timeout', 60), 1);
  });

  it('lets the login throttle reach its limit', async function() {
    const { allowedAttempts } = apos.login.options.throttle;
    const username = 'redis-throttled';
    await apos.cache.clear('@apostrophecms/loginAttempt');
    let message;
    for (let i = 0; i <= allowedAttempts; i++) {
      try {
        await apos.http.post('/api/v1/@apostrophecms/login/login', {
          body: {
            username,
            password: 'wrong-password'
          }
        });
      } catch (e) {
        message = e.body?.message;
      }
    }
    assert.strictEqual(message, 'Too many attempts. You may try again in a minute.');
    await apos.cache.clear('@apostrophecms/loginAttempt');
  });

  it('counts login attempts per account and simultaneous attempts on Redis', async function() {
    const { allowedAttempts } = apos.login.options.throttle;
    await testUtil.createUser(apos, 'editor', {
      username: 'redis-account',
      password: 'right-password',
      email: 'redis-account@example.com'
    });
    const login = async (username, password) => {
      try {
        return await apos.http.post('/api/v1/@apostrophecms/login/login', {
          body: {
            username,
            password
          }
        });
      } catch (e) {
        return e.body;
      }
    };
    await apos.cache.clear('@apostrophecms/loginAttempt');
    const original = apos.login.verifyLogin;
    let verified = 0;
    apos.login.verifyLogin = (...args) => {
      verified++;
      return original(...args);
    };
    try {
      await Promise.all(
        range(0, allowedAttempts * 3).map(() => login('redis-account', 'wrong-password'))
      );
    } finally {
      apos.login.verifyLogin = original;
    }
    assert(verified >= 1);
    assert(verified <= allowedAttempts);
    const result = await login('redis-account@example.com', 'right-password');
    assert.strictEqual(result.message, 'Too many attempts. You may try again in a minute.');
    await apos.cache.clear('@apostrophecms/loginAttempt');
  });
});

async function pause (delay) {
  if (!delay) {
    return;
  }

  return new Promise((resolve) => setTimeout(resolve, delay));
}
