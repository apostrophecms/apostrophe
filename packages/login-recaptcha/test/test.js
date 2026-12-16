const assert = require('assert');
const testUtil = require('apostrophe/test-lib/test');

// Collects the parameters of an outgoing CAPTCHA verification request,
// whether they were sent in the query string or a form-encoded body
function verifyParams(url, options = {}) {
  const params = new URLSearchParams(new URL(url).search);
  if (options.body) {
    for (const [ key, value ] of new URLSearchParams(String(options.body))) {
      params.append(key, value);
    }
  }
  return params;
}

const getSiteConfig = function () {
  return {
    // reCAPTCHA test keys
    // https://developers.google.com/recaptcha/docs/faq#id-like-to-run-automated-tests-with-recaptcha-what-should-i-do
    site: '6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI',
    secret: '6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe',
    // The reCAPTCHA test keys accept any token value.
    response: 'valid-token'
  };
};

const getAppConfig = function (siteConfig = getSiteConfig()) {
  return {
    '@apostrophecms/express': {
      options: {
        // csrf: {
        //   exceptions: [ '/api/v1/@apostrophecms/form/submit' ]
        // },
        session: {
          secret: 'test-this-module'
        },
        apiKeys: {
          skeleton_key: { role: 'admin' }
        }
      }
    },
    '@apostrophecms/login-recaptcha': {
      options: {
        testOption: 'surprise'
      }
    },
    '@apostrophecms/login': {
      options: {
        recaptcha: {
          site: siteConfig.site,
          secret: siteConfig.secret
        }
      }
    }
  };
};

const getUserConfig = function () {
  return {
    username: 'marygold',
    pw: 'asdfjkl;'
  };
};

describe('@apostrophecms/login-recaptcha', function () {
  let apos;

  this.timeout(25000);

  before(async function () {
    apos = await testUtil.create({
      shortname: 'loginTest',
      testModule: true,
      modules: getAppConfig()
    });
  });

  after(async function () {
    await testUtil.destroy(apos);
  });

  // Improving
  it('should improve the login module', function () {
    const login = apos.modules['@apostrophecms/login'];

    const actual = login.options.testOption;
    const expected = 'surprise';

    assert.equal(actual, expected);
  });

  it('should be able to insert test user', async function () {
    const mary = getUserConfig();

    const user = apos.user.newInstance();
    user.title = 'Mary Gold';
    user.username = mary.username;
    user.password = mary.pw;
    user.email = 'mary@gold.rocks';
    user.role = 'editor';

    const doc = await apos.user.insert(apos.task.getReq(), user);

    const actual = !!doc._id;
    const expected = true;

    assert.equal(actual, expected);
  });

  it('should not be able to login a user without meeting the uponSubmit requirement', async function () {
    const jar = apos.http.jar();
    const siteConfig = getSiteConfig();
    const mary = getUserConfig();

    const actual = async function () {
      // establish session
      const page = await apos.http.get('/', { jar });
      assert.ok(page.match(/logged out/), 'page contains logged out in body');

      const context = await apos.http.post(
        '/api/v1/@apostrophecms/login/context',
        {
          method: 'POST',
          body: {},
          jar
        }
      );

      assert.equal(context.requirementProps.AposRecaptcha.sitekey, siteConfig.site);

      const post = apos.http.post;
      try {
        // intercept http
        apos.http.post = async function () {
          return {
            success: false
          };
        };
        await apos.login.checkRecaptcha(
          apos.task.getReq({
            ip: '1.1.1.1'
          })
        );
      } finally {
        apos.http.post = post;
      }

      await apos.http.post(
        '/api/v1/@apostrophecms/login/login',
        {
          method: 'POST',
          body: {
            username: mary.username,
            password: mary.pw,
            session: true
          },
          jar
        }
      );
    };
    const expected = {
      message: 'The reCAPTCHA verification system may be down or incorrectly configured. Please try again or notify the site owner.',
      name: 'error'
    };

    await assert.rejects(actual, expected);

    // Make sure it really didn't work
    const page = await apos.http.get('/', { jar });
    assert.ok(page.match(/logged out/), 'page contains logged out in body');
  });

  it('should log in with a recaptcha token', async function () {
    const mary = getUserConfig();
    const siteConfig = getSiteConfig();

    const jar = apos.http.jar();

    // establish session
    let page = await apos.http.get('/', { jar });
    assert.ok(page.match(/logged out/), 'page contains logged out in body');

    // intecept the logger
    let savedArgs = [];
    apos.login.logInfo = (...args) => {
      if (args[1] === 'recaptcha-complete') {
        // Do not get confused by unrelated events
        savedArgs = args;
      }
    };

    // Stub Google's siteverify: the test keys return no score
    const post = apos.http.post;
    const verify = async (url, options) => {
      if (url === 'https://www.google.com/recaptcha/api/siteverify') {
        return {
          success: true,
          score: 0.9,
          action: 'submit'
        };
      }
      return post(url, options);
    };
    apos.http.post = verify;
    try {
      await apos.login.checkRecaptcha(
        apos.task.getReq({
          ip: '1.1.1.1'
        }),
        'valid-token'
      );

      await post(
        '/api/v1/@apostrophecms/login/login',
        {
          method: 'POST',
          body: {
            username: mary.username,
            password: mary.pw,
            session: true,
            requirements: {
              AposRecaptcha: siteConfig.response
            }
          },
          jar
        }
      );
    } finally {
      apos.http.post = post;
    }

    // the fancy way to detect `req`
    assert.equal(typeof savedArgs[0].t, 'function');
    assert.equal(savedArgs[1], 'recaptcha-complete');

    page = await apos.http.get('/', { jar });
    assert.ok(page.match(/logged in/), 'page contains logged in in body');
  });

  it('should log bad token request', async function () {
    // intercept http
    const post = apos.http.post;
    try {
      apos.http.post = async function () {
        return {
          success: false,
          foo: 'bar'
        };
      };

      // intecept the logger
      let savedArgs = [];
      apos.login.logInfo = (...args) => {
        savedArgs = args;
      };

      try {
        await apos.login.checkRecaptcha(
          apos.task.getReq({
            ip: '1.1.1.1'
          }),
          'invalid-token'
        );
      } catch (e) {
        //
      }
      // the fancy way to detect `req`
      assert.equal(typeof savedArgs[0].t, 'function');
      assert.equal(savedArgs[1], 'recaptcha-invalid-token');
      assert.deepEqual(savedArgs[2], {
        data: {
          success: false,
          foo: 'bar'
        }
      });
    } finally {
      apos.http.post = post;
    }
  });

  // GHSA-44qr-rrjg-2cqq
  it('should URL-encode the token in the verification request', async function () {
    const token = 'attacker_token&secret=INJECTED_SECRET&something=1 +%';
    const calls = [];
    const post = apos.http.post;
    apos.http.post = async (...args) => {
      calls.push(args);
      return {
        success: true,
        score: 0.9,
        action: 'submit'
      };
    };
    try {
      await apos.login.checkRecaptcha(apos.task.getReq(), token);
    } finally {
      apos.http.post = post;
    }
    assert.equal(calls.length, 1);
    const params = verifyParams(...calls[0]);
    assert.deepEqual([ ...new Set(params.keys()) ].sort(), [ 'response', 'secret' ]);
    assert.deepEqual(params.getAll('secret'), [ apos.login.options.recaptcha.secret ]);
    assert.deepEqual(params.getAll('response'), [ token ]);
  });

  it('should reject a token that is not a string without verifying it', async function () {
    const calls = [];
    const post = apos.http.post;
    apos.http.post = async (...args) => {
      calls.push(args);
      return { success: true };
    };
    try {
      await assert.rejects(
        apos.login.checkRecaptcha(apos.task.getReq(), { token: 'x' })
      );
    } finally {
      apos.http.post = post;
    }
    assert.equal(calls.length, 0);
  });
  // GHSA-c4rw-44p2-p5h5
  describe('reCAPTCHA v3 score and action', function () {
    let post;

    beforeEach(function () {
      post = apos.http.post;
    });

    afterEach(function () {
      apos.http.post = post;
      delete apos.login.options.recaptcha.minScore;
    });

    function verifyResponse(response) {
      apos.http.post = async () => response;
      return apos.login.checkRecaptcha(apos.task.getReq(), 'some-token');
    }

    it('should accept a token scored at or above 0.5 for the submit action', async function () {
      await verifyResponse({
        success: true,
        score: 0.9,
        action: 'submit'
      });
      await verifyResponse({
        success: true,
        score: 0.5,
        action: 'submit'
      });
    });

    it('should reject a token Google scores as a likely bot', async function () {
      await assert.rejects(verifyResponse({
        success: true,
        score: 0.1,
        action: 'submit'
      }));
    });

    it('should reject a response without a score', async function () {
      await assert.rejects(verifyResponse({
        success: true,
        action: 'submit'
      }));
    });

    it('should reject a token issued for another action', async function () {
      await assert.rejects(verifyResponse({
        success: true,
        score: 0.9,
        action: 'homepage'
      }));
    });

    it('should honor a custom minScore', async function () {
      apos.login.options.recaptcha.minScore = 0.8;
      await assert.rejects(verifyResponse({
        success: true,
        score: 0.7,
        action: 'submit'
      }));
      apos.login.options.recaptcha.minScore = 0.2;
      await verifyResponse({
        success: true,
        score: 0.3,
        action: 'submit'
      });
    });
  });
});

describe('@apostrophecms/login-recaptcha login direction', function () {
  let apos;

  this.timeout(25000);

  after(async function () {
    await testUtil.destroy(apos);
  });

  it('should render the login page LTR on an RTL locale', async function () {
    apos = await testUtil.create({
      shortname: 'loginTest',
      testModule: true,
      modules: {
        '@apostrophecms/express': {
          options: {
            session: {
              secret: 'test-this-module'
            }
          }
        },
        '@apostrophecms/i18n': {
          options: {
            locales: {
              en: { label: 'English' },
              he: {
                label: 'Hebrew',
                prefix: '/he',
                direction: 'rtl'
              }
            }
          }
        },
        '@apostrophecms/login-recaptcha': {},
        '@apostrophecms/login': {
          options: {
            direction: 'ltr',
            recaptcha: {
              site: getSiteConfig().site,
              secret: getSiteConfig().secret
            }
          }
        }
      }
    });

    const page = await apos.http.get('/he/login');
    assert.match(page, /<html lang="he" dir="ltr"/);
  });
});
