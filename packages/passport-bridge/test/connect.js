const assert = require('assert/strict');
const http = require('http');
const OAuth2Strategy = require('passport-oauth2');
const t = require('apostrophe/test-lib/test');

// Connecting an existing account to an OAuth 2.0 identity provider, with the
// real passport-oauth2 strategy and a local stand-in for the provider's token
// endpoint.
describe('@apostrophecms/passport-bridge: connecting accounts', function () {
  this.timeout(t.timeout);

  let apos;
  let bridge;
  let provider;
  let victim;

  // Authorization codes the provider hands out, mapped to the identity
  // each one belongs to
  const codes = {
    'attacker-code': 'attacker-provider-id',
    'victim-code': 'victim-provider-id'
  };

  before(async function () {
    provider = http.createServer((req, res) => {
      let body = '';
      req.on('data', chunk => {
        body += chunk;
      });
      req.on('end', () => {
        const code = new URLSearchParams(body).get('code');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          access_token: `token-for-${codes[code]}`,
          token_type: 'bearer'
        }));
      });
    });
    await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
    const providerUrl = `http://127.0.0.1:${provider.address().port}`;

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
              warn() {},
              error() {}
            }
          }
        },
        '@apostrophecms/passport-bridge': {
          options: {
            strategies: [
              {
                name: 'oauth2',
                match: 'id',
                options: {
                  authorizationURL: `${providerUrl}/authorize`,
                  tokenURL: `${providerUrl}/token`,
                  clientID: 'client-id',
                  clientSecret: 'client-secret'
                },
                factory(options, verify) {
                  const strategy = new OAuth2Strategy(options, verify);
                  strategy.userProfile = (accessToken, done) => done(null, {
                    provider: 'oauth2',
                    id: accessToken.replace('token-for-', '')
                  });
                  return strategy;
                }
              }
            ]
          }
        }
      }
    });
    bridge = apos.modules['@apostrophecms/passport-bridge'];
  });

  after(async function () {
    await t.destroy(apos);
    await new Promise(resolve => provider.close(resolve));
  });

  beforeEach(async function () {
    victim = await t.createUser(apos, 'editor', {
      username: `victim-${apos.util.generateId()}`
    });
  });

  async function get(url, jar) {
    return apos.http.get(url, {
      jar,
      fullResponse: true,
      redirect: 'manual'
    });
  }

  // Starts a connection request for the victim the way the emailed link
  // does, and returns the victim's cookie jar and the URL the victim's
  // browser is sent to at the identity provider
  async function startConnecting() {
    const token = apos.util.generateId();
    await apos.user.safe.updateOne({
      _id: victim._id
    }, {
      $set: {
        'connectionRequests.oauth2': {
          token,
          expiresAt: new Date(Date.now() + 1000 * 60 * 60)
        }
      }
    });
    const jar = apos.http.jar();
    const connect = await get(bridge.getConnectUrl('oauth2', token), jar);
    assert.equal(connect.status, 302);
    assert(jar.getCookiesSync(apos.http.getBase()).some(cookie => cookie.key === 'apos-connect'));
    const login = await get(bridge.getLoginUrl(bridge.specs.oauth2), jar);
    assert.equal(login.status, 302);
    return {
      jar,
      authorizationUrl: new URL(login.headers.location)
    };
  }

  async function getProviderId() {
    const user = await apos.doc.db.findOne({ _id: victim._id });
    return user.oauth2Id;
  }

  it('does not connect an identity whose authorization was started in another browser', async function () {
    const { jar } = await startConnecting();

    // The attacker starts logging in with their own identity in their own
    // browser, and stops at the redirect back to the site
    const attackerJar = apos.http.jar();
    const attackerLogin = await get(bridge.getLoginUrl(bridge.specs.oauth2), attackerJar);
    assert.equal(attackerLogin.status, 302);
    const attackerState = new URL(attackerLogin.headers.location).searchParams.get('state');

    // The victim's browser is then sent to the callback with the attacker's
    // authorization code
    await get(apos.url.build(bridge.getCallbackUrl(bridge.specs.oauth2, false), {
      code: 'attacker-code',
      state: attackerState || 'attacker-chosen-state'
    }), jar);

    assert.equal(await getProviderId(), undefined);
  });

  it('does not connect an identity when the callback has no state', async function () {
    const { jar } = await startConnecting();
    await get(apos.url.build(bridge.getCallbackUrl(bridge.specs.oauth2, false), {
      code: 'attacker-code'
    }), jar);
    assert.equal(await getProviderId(), undefined);
  });

  it('connects the identity the victim authorized in their own browser', async function () {
    const { jar, authorizationUrl } = await startConnecting();
    const callbackUrl = bridge.getCallbackUrl(bridge.specs.oauth2, false);
    const callback = await get(apos.url.build(callbackUrl, {
      code: 'victim-code',
      state: authorizationUrl.searchParams.get('state')
    }), jar);
    assert.equal(callback.status, 302);
    assert.equal(await getProviderId(), 'victim-provider-id');
  });
});
