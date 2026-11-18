const t = require('../test-lib/test.js');
const assert = require('assert').strict;

const tooManyAttempts = 'Too many attempts. You may try again in a minute.';
const badCredentials = 'Your credentials are incorrect, or there is no such user';

async function insertUser(apos, username, password, email) {
  const user = apos.user.newInstance();
  user.title = username;
  user.username = username;
  user.password = password;
  user.email = email;
  user.role = 'admin';
  return apos.user.insert(apos.task.getReq(), user);
}

// POST to the login route in bearer token mode. Resolves to the response body,
// or to the error body if the request is refused.
async function login(apos, username, password) {
  try {
    return await apos.http.post('/api/v1/@apostrophecms/login/login', {
      body: {
        username,
        password
      }
    });
  } catch (e) {
    if (!e.body) {
      throw e;
    }
    return {
      status: e.status,
      ...e.body
    };
  }
}

describe('Login throttle', function () {
  this.timeout(t.timeout);

  describe('default cache', function () {
    let apos;
    let allowedAttempts;

    before(async function () {
      apos = await t.create({
        root: module
      });
      allowedAttempts = apos.login.options.throttle.allowedAttempts;
      await insertUser(apos, 'throttled', 'right-password', 'throttled@example.com');
      await insertUser(apos, 'throttled2', 'right-password', 'throttled2@example.com');
    });

    after(function () {
      return t.destroy(apos);
    });

    afterEach(async function () {
      await apos.cache.clear('@apostrophecms/loginAttempt');
    });

    it('counts attempts made with the username and the email address of an account together', async function () {
      for (let i = 0; i < allowedAttempts; i++) {
        const result = await login(apos, 'throttled', 'wrong-password');
        assert.equal(result.message, badCredentials);
      }
      const result = await login(apos, 'throttled@example.com', 'right-password');
      assert.equal(result.message, tooManyAttempts);
      assert(!result.token);
    });

    it('counts attempts made with the email address and the username of an account together', async function () {
      for (let i = 0; i < allowedAttempts; i++) {
        const result = await login(apos, 'throttled2@example.com', 'wrong-password');
        assert.equal(result.message, badCredentials);
      }
      const result = await login(apos, 'throttled2', 'right-password');
      assert.equal(result.message, tooManyAttempts);
      assert(!result.token);
    });

    it('throttles a name that matches no account in the same way', async function () {
      for (let i = 0; i < allowedAttempts; i++) {
        const result = await login(apos, 'nobody-by-this-name', 'wrong-password');
        assert.equal(result.message, badCredentials);
      }
      const result = await login(apos, 'nobody-by-this-name', 'wrong-password');
      assert.equal(result.message, tooManyAttempts);
    });

    it('clears the count on a successful login made with the email address', async function () {
      for (let i = 0; i < allowedAttempts - 1; i++) {
        await login(apos, 'throttled@example.com', 'wrong-password');
      }
      const success = await login(apos, 'throttled@example.com', 'right-password');
      assert(success.token);
      for (let i = 0; i < allowedAttempts; i++) {
        const result = await login(apos, 'throttled@example.com', 'wrong-password');
        assert.equal(result.message, badCredentials);
      }
    });

    it('does not verify more than the allowed number of simultaneous attempts', async function () {
      const original = apos.login.verifyLogin;
      let verified = 0;
      apos.login.verifyLogin = (...args) => {
        verified++;
        return original(...args);
      };
      try {
        const attempts = allowedAttempts * 3;
        const results = await Promise.all(
          Array.from({ length: attempts }, (_, i) => login(
            apos,
            'throttled',
            (i === attempts - 1) ? 'right-password' : 'wrong-password'
          ))
        );
        assert(verified >= 1);
        assert(verified <= allowedAttempts);
        assert.equal(
          results.filter(({ message }) => message === tooManyAttempts).length,
          attempts - verified
        );
      } finally {
        apos.login.verifyLogin = original;
      }
    });
  });

  describe('late login requirements', function () {
    let apos;
    let allowedAttempts;
    let verified = 0;

    before(async function () {
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/login': {
            requirements(self) {
              return {
                add: {
                  LateSecret: {
                    phase: 'afterPasswordVerified',
                    async verify(req, data) {
                      verified++;
                      // Give simultaneous requests time to overlap
                      await new Promise(resolve => setTimeout(resolve, 250));
                      if (data !== 'late-secret') {
                        throw self.apos.error('invalid', 'late secret incorrect');
                      }
                    }
                  }
                }
              };
            }
          }
        }
      });
      allowedAttempts = apos.login.options.throttle.allowedAttempts;
      await insertUser(apos, 'late', 'right-password', 'late@example.com');
    });

    after(function () {
      return t.destroy(apos);
    });

    it('does not verify more than the allowed number of simultaneous requirement attempts', async function () {
      const { incompleteToken } = await login(apos, 'late', 'right-password');
      assert(incompleteToken);
      // Obtain the CSRF cookie
      const jar = apos.http.jar();
      await apos.http.get('/', { jar });
      const attempts = allowedAttempts * 3;
      const results = await Promise.allSettled(
        Array.from({ length: attempts }, () => apos.http.post(
          '/api/v1/@apostrophecms/login/requirement-verify',
          {
            body: {
              incompleteToken,
              name: 'LateSecret',
              value: 'wrong-secret'
            },
            jar
          }
        ))
      );
      assert(verified >= 1);
      assert(verified <= allowedAttempts);
      assert.equal(
        results.filter(({ reason }) => reason?.body?.message === tooManyAttempts).length,
        attempts - verified
      );
    });
  });

  for (const withIncr of [ true, false ]) {
    describe(`cache without a MongoDB collection ${withIncr ? 'with' : 'without'} incr`, function () {
      let apos;
      let allowedAttempts;

      before(async function () {
        apos = await t.create({
          root: module,
          modules: {
            // An in-memory cache standing in for alternative cache backends
            // such as @apostrophecms/cache-redis, which implement the cache
            // API without a cacheCollection, including releases predating
            // the incr method
            '@apostrophecms/cache': {
              methods(self) {
                const store = new Map();
                const find = (namespace, key) => {
                  const entry = store.get(`${namespace}:${key}`);
                  if (!entry || (entry.expires && (entry.expires < Date.now()))) {
                    return undefined;
                  }
                  return entry;
                };
                return {
                  async enableCollection() {},
                  async get(namespace, key) {
                    return find(namespace, key)?.value;
                  },
                  async set(namespace, key, value, lifetime) {
                    store.set(`${namespace}:${key}`, {
                      value,
                      expires: lifetime ? (Date.now() + lifetime * 1000) : null
                    });
                  },
                  ...withIncr && {
                    async incr(namespace, key, lifetime) {
                      const entry = find(namespace, key);
                      if (!entry) {
                        await self.set(namespace, key, 1, lifetime);
                        return 1;
                      }
                      entry.value++;
                      return entry.value;
                    }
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
        allowedAttempts = apos.login.options.throttle.allowedAttempts;
        await insertUser(apos, 'elsewhere', 'right-password', 'elsewhere@example.com');
      });

      after(function () {
        return t.destroy(apos);
      });

      it('still reaches the limit', async function () {
        for (let i = 0; i < allowedAttempts; i++) {
          const result = await login(apos, 'elsewhere', 'wrong-password');
          assert.equal(result.message, badCredentials);
        }
        const result = await login(apos, 'elsewhere', 'right-password');
        assert.equal(result.message, tooManyAttempts);
        assert(!result.token);
      });

      it('counts every one of many simultaneous increments', async function () {
        const results = await Promise.all(
          Array.from({ length: 20 }, () => apos.cache.incr('counters', 'simultaneous', 60))
        );
        assert.equal(Math.max(...results), 20);
        assert.equal(await apos.cache.get('counters', 'simultaneous'), 20);
      });

      it('does not verify more than the allowed number of simultaneous attempts', async function () {
        const original = apos.login.verifyLogin;
        let verified = 0;
        apos.login.verifyLogin = (...args) => {
          verified++;
          return original(...args);
        };
        try {
          await apos.cache.clear('@apostrophecms/loginAttempt');
          await Promise.all(
            Array.from({ length: allowedAttempts * 3 }, () => login(
              apos,
              'elsewhere',
              'wrong-password'
            ))
          );
          assert(verified >= 1);
          assert(verified <= allowedAttempts);
        } finally {
          apos.login.verifyLogin = original;
        }
      });
    });
  }
});
