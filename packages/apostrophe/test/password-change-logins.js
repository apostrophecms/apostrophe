const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('Self-service password changes and prior logins', function () {
  this.timeout(t.timeout);

  let apos;
  let password;

  before(async function () {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/settings': {
          options: {
            subforms: {
              password: {
                fields: [ 'password' ]
              }
            }
          }
        }
      }
    });
    password = 'old-password';
    await t.createUser(apos, 'editor', {
      username: 'changer',
      password
    });
  });

  after(function () {
    return t.destroy(apos);
  });

  async function sessionJar() {
    const jar = await t.loginAs(apos, 'changer', password);
    // Obtain the CSRF cookie
    await apos.http.get('/', { jar });
    return jar;
  }

  async function bearerToken() {
    const { token } = await apos.http.post('/api/v1/@apostrophecms/login/login', {
      body: {
        username: 'changer',
        password
      }
    });
    assert(token);
    return token;
  }

  function bearer(token) {
    return {
      Authorization: `Bearer ${token}`
    };
  }

  async function changePassword(options) {
    const newPassword = `${password}-changed`;
    await apos.http.patch('/api/v1/@apostrophecms/settings/password', {
      body: {
        password: newPassword,
        passwordRepeat: newPassword,
        passwordCurrent: password
      },
      ...options
    });
    password = newPassword;
  }

  async function whoami(options) {
    try {
      const { username } = await apos.http.post('/api/v1/@apostrophecms/login/whoami', options);
      return username;
    } catch (e) {
      return null;
    }
  }

  it('logs out other sessions and bearer tokens when changed in a session', async function () {
    const current = await sessionJar();
    const otherSession = await sessionJar();
    const otherToken = await bearerToken();
    assert.equal(await whoami({ jar: otherSession }), 'changer');
    assert.equal(await whoami({ headers: bearer(otherToken) }), 'changer');

    await changePassword({ jar: current });

    assert.equal(await whoami({ jar: otherSession }), null);
    assert.equal(await whoami({ headers: bearer(otherToken) }), null);
    assert.equal(await whoami({ jar: current }), 'changer');
  });

  it('logs out sessions and other bearer tokens when changed with a bearer token', async function () {
    const current = await bearerToken();
    const otherSession = await sessionJar();
    const otherToken = await bearerToken();
    assert.equal(await whoami({ jar: otherSession }), 'changer');
    assert.equal(await whoami({ headers: bearer(otherToken) }), 'changer');

    await changePassword({ headers: bearer(current) });

    assert.equal(await whoami({ jar: otherSession }), null);
    assert.equal(await whoami({ headers: bearer(otherToken) }), null);
    assert.equal(await whoami({ headers: bearer(current) }), 'changer');
  });

  it('still logs out every login when another user changes the password', async function () {
    const session = await sessionJar();
    const token = await bearerToken();
    const req = apos.task.getReq();
    const user = await apos.user.find(req, { username: 'changer' }).toObject();
    password = `${password}-by-admin`;
    user.password = password;
    await apos.user.update(req, user);

    assert.equal(await whoami({ jar: session }), null);
    assert.equal(await whoami({ headers: bearer(token) }), null);
  });
});
