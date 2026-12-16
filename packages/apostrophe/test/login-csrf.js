const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('Login CSRF', function () {
  this.timeout(t.timeout);

  let apos;

  before(async function () {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/express': {
          options: {
            csrf: {
              allowedOrigins: [ 'https://www.example.com' ]
            }
          }
        }
      }
    });
    await t.createUser(apos, 'editor', {
      username: 'victim',
      password: 'victim-password'
    });
    await t.createUser(apos, 'editor', {
      username: 'attacker',
      password: 'attacker-password'
    });
  });

  after(function () {
    return t.destroy(apos);
  });

  async function login({
    username, password, session, headers, jar
  }) {
    try {
      const body = await apos.http.post('/api/v1/@apostrophecms/login/login', {
        body: {
          username,
          password,
          ...(session && { session: true })
        },
        headers,
        jar
      });
      return {
        status: 200,
        body
      };
    } catch (e) {
      return {
        status: e.status,
        body: e.body
      };
    }
  }

  async function whoami(jar) {
    try {
      const { username } = await apos.http.get('/api/v1/@apostrophecms/login/whoami', { jar });
      return username;
    } catch (e) {
      return null;
    }
  }

  async function victimJar() {
    const jar = apos.http.jar();
    await apos.http.get('/', { jar });
    const { status } = await login({
      username: 'victim',
      password: 'victim-password',
      session: true,
      jar
    });
    assert.equal(status, 200);
    assert.equal(await whoami(jar), 'victim');
    return jar;
  }

  it('refuses a cross-site session login and keeps the existing login', async function () {
    const jar = await victimJar();
    const { status } = await login({
      username: 'attacker',
      password: 'attacker-password',
      session: true,
      headers: {
        'sec-fetch-site': 'cross-site',
        origin: 'https://evil.example.net'
      },
      jar
    });
    assert.equal(status, 403);
    assert.equal(await whoami(jar), 'victim');
  });

  it('refuses a same-site, cross-origin session login', async function () {
    const jar = await victimJar();
    const { status } = await login({
      username: 'attacker',
      password: 'attacker-password',
      session: true,
      headers: {
        'sec-fetch-site': 'same-site',
        origin: 'https://evil.example.com'
      },
      jar
    });
    assert.equal(status, 403);
    assert.equal(await whoami(jar), 'victim');
  });

  it('accepts a same-origin session login without the CSRF cookie', async function () {
    const jar = apos.http.jar();
    const { status } = await login({
      username: 'victim',
      password: 'victim-password',
      session: true,
      headers: {
        'sec-fetch-site': 'same-origin'
      },
      jar
    });
    assert.equal(status, 200);
    assert.equal(await whoami(jar), 'victim');
  });

  it('accepts a session login from a client that does not send Sec-Fetch-Site', async function () {
    const jar = apos.http.jar();
    const { status } = await login({
      username: 'victim',
      password: 'victim-password',
      session: true,
      jar
    });
    assert.equal(status, 200);
    assert.equal(await whoami(jar), 'victim');
  });

  it('accepts a same-site session login from an allowed origin', async function () {
    const jar = apos.http.jar();
    const { status } = await login({
      username: 'victim',
      password: 'victim-password',
      session: true,
      headers: {
        'sec-fetch-site': 'same-site',
        origin: 'https://www.example.com'
      },
      jar
    });
    assert.equal(status, 200);
    assert.equal(await whoami(jar), 'victim');
  });

  it('accepts a cross-site bearer token login', async function () {
    const { status, body } = await login({
      username: 'victim',
      password: 'victim-password',
      headers: {
        'sec-fetch-site': 'cross-site',
        origin: 'https://app.example.net'
      }
    });
    assert.equal(status, 200);
    assert(body.token);
  });
});
