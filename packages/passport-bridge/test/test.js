const assert = require('assert/strict');
const t = require('apostrophe/test-lib/test');

// A stand-in for a passport strategy. The tests call the verify callback
// directly with the profile an identity provider would supply.
function fakeStrategy(name) {
  return {
    name,
    factory(options, verify) {
      return {
        name,
        verify,
        authenticate() {}
      };
    }
  };
}

function strategies(...specs) {
  return specs.map(({ name, ...spec }) => ({
    ...fakeStrategy(name),
    ...spec
  }));
}

describe('@apostrophecms/passport-bridge', function () {
  this.timeout(t.timeout);

  let apos;
  let bridge;
  const warnings = [];

  before(async function () {
    apos = await t.create({
      root: module,
      testModule: true,
      baseUrl: 'http://localhost:3000',
      modules: {
        '@apostrophecms/log': {
          options: {
            logger: {
              debug() {},
              info() {},
              error() {},
              warn(...args) {
                warnings.push(args);
              }
            }
          }
        },
        '@apostrophecms/passport-bridge': {
          options: {
            strategies: strategies(
              {
                name: 'byemail',
                match: 'email'
              },
              {
                name: 'bydefault'
              },
              {
                name: 'byusername',
                match: 'username'
              },
              {
                name: 'byid',
                match: 'id'
              }
            )
          }
        }
      }
    });
    bridge = apos.modules['@apostrophecms/passport-bridge'];
    await t.createUser(apos, 'admin', {
      username: 'target',
      email: 'target@example.com'
    });
  });

  after(function () {
    return t.destroy(apos);
  });

  // Resolves to the username of the user the strategy logs in, if any
  function verify(strategyName, profile) {
    return new Promise((resolve, reject) => {
      bridge.findOrCreateUser(bridge.specs[strategyName])(
        null,
        'access-token',
        'refresh-token',
        {
          id: `${strategyName}-profile-id`,
          ...profile
        },
        (err, user) => err ? reject(err) : resolve(user ? user.username : null)
      );
    });
  }

  describe('email matching', function () {
    it('refuses an email address the provider marks unverified', async function () {
      assert.equal(await verify('byemail', {
        emails: [ {
          value: 'target@example.com',
          verified: false
        } ]
      }), null);
    });

    it('refuses an unverified email address alongside a verified one', async function () {
      assert.equal(await verify('byemail', {
        emails: [
          {
            value: 'someone-else@example.com',
            verified: true
          },
          {
            value: 'target@example.com',
            verified: false
          }
        ]
      }), null);
    });

    it('refuses an email address with an OIDC email_verified claim of false', async function () {
      assert.equal(await verify('byemail', {
        email: 'target@example.com',
        _json: {
          email: 'target@example.com',
          email_verified: false
        }
      }), null);
    });

    it('refuses an email address with an OIDC email_verified claim of "false"', async function () {
      assert.equal(await verify('byemail', {
        emails: [ { value: 'target@example.com' } ],
        _json: {
          email: 'target@example.com',
          email_verified: 'false'
        }
      }), null);
    });

    it('accepts an email address the provider marks verified', async function () {
      assert.equal(await verify('byemail', {
        emails: [ {
          value: 'target@example.com',
          verified: true
        } ]
      }), 'target');
    });

    it('accepts an email address with an OIDC email_verified claim of true', async function () {
      assert.equal(await verify('byemail', {
        email: 'target@example.com',
        _json: {
          email: 'target@example.com',
          email_verified: true
        }
      }), 'target');
    });

    it('accepts an email address with no verification information', async function () {
      assert.equal(await verify('byemail', {
        emails: [ 'target@example.com' ]
      }), 'target');
      assert.equal(await verify('byemail', {
        email: 'target@example.com'
      }), 'target');
    });

    it('does not log in an unrelated unverified email address', async function () {
      assert.equal(await verify('byemail', {
        emails: [ {
          value: 'nobody@example.com',
          verified: false
        } ]
      }), null);
    });
  });

  describe('default username matching', function () {
    it('warns at startup about strategies relying on default username matching', function () {
      const messages = warnings.map(args => JSON.stringify(args));
      assert(messages.some(message => message.includes('bydefault')));
      assert(!messages.some(message => message.includes('byemail')));
      assert(!messages.some(message => message.includes('byusername')));
      assert(!messages.some(message => message.includes('byid')));
    });

    it('still matches by username by default', async function () {
      assert.equal(await verify('bydefault', {
        username: 'target'
      }), 'target');
    });
  });
});
