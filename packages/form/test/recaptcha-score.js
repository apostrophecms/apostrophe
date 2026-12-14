const assert = require('assert').strict;
const testUtil = require('apostrophe/test-lib/test');

// reCAPTCHA v3 reports success for any valid token, even one Google scores
// as a bot. The score and action must be checked too (GHSA-c4rw-44p2-p5h5).

describe('Forms module: reCAPTCHA v3 score and action', function () {
  let apos;
  let forms;

  this.timeout(25000);

  before(async function () {
    apos = await testUtil.create({
      testModule: true,
      modules: {
        '@apostrophecms/express': {
          options: {
            session: {
              secret: 'test-the-form-recaptcha-score'
            }
          }
        },
        '@apostrophecms/form': {
          options: {
            recaptchaSite: 'site-key',
            recaptchaSecret: 'secret-key'
          }
        }
      }
    });
    forms = apos.modules['@apostrophecms/form'];
  });

  after(async function () {
    await testUtil.destroy(apos);
  });

  // Runs checkRecaptcha with Google's siteverify call answered by `response`
  async function check(response) {
    const post = apos.http.post;
    const calls = [];
    apos.http.post = async (url, options) => {
      calls.push(url);
      return response;
    };
    const formErrors = [];
    try {
      await forms.checkRecaptcha(apos.task.getReq(), { recaptcha: 'token' }, formErrors);
    } finally {
      apos.http.post = post;
    }
    assert.deepEqual(calls, [ 'https://www.google.com/recaptcha/api/siteverify' ]);
    return formErrors;
  }

  function assertRejected(formErrors) {
    assert.equal(formErrors.length, 1);
    assert.equal(formErrors[0].error, 'recaptcha');
    assert.equal(formErrors[0].global, true);
  }

  it('accepts a likely human with the expected action', async function () {
    assert.deepEqual(await check({
      success: true,
      score: 0.9,
      action: 'submit'
    }), []);
  });

  it('accepts a score equal to the default minimum of 0.5', async function () {
    assert.deepEqual(await check({
      success: true,
      score: 0.5,
      action: 'submit'
    }), []);
  });

  it('rejects a successful token with a bot-like score', async function () {
    assertRejected(await check({
      success: true,
      score: 0.1,
      action: 'submit'
    }));
  });

  it('rejects a successful token with no score', async function () {
    assertRejected(await check({
      success: true,
      action: 'submit'
    }));
  });

  it('rejects a token issued for a different action', async function () {
    assertRejected(await check({
      success: true,
      score: 0.9,
      action: 'login'
    }));
  });

  it('rejects an unsuccessful verification', async function () {
    assertRejected(await check({
      success: false,
      score: 0.9,
      action: 'submit'
    }));
  });

  it('does not add global settings fields when the keys are set in code', function () {
    assert(!apos.global.schema.find(f => f.name === 'recaptchaMinScore'));
  });

  it('honors the recaptchaMinScore option', async function () {
    const original = forms.options.recaptchaMinScore;
    forms.options.recaptchaMinScore = 0.8;
    try {
      assertRejected(await check({
        success: true,
        score: 0.7,
        action: 'submit'
      }));
      assert.deepEqual(await check({
        success: true,
        score: 0.8,
        action: 'submit'
      }), []);
    } finally {
      forms.options.recaptchaMinScore = original;
    }
  });
});

describe('Forms module: reCAPTCHA minimum score in global settings', function () {
  let apos;
  let forms;

  this.timeout(25000);

  before(async function () {
    // No keys in code, so they are entered in global settings
    apos = await testUtil.create({
      testModule: true,
      modules: {
        '@apostrophecms/express': {
          options: {
            session: {
              secret: 'test-the-form-recaptcha-global-score'
            }
          }
        },
        '@apostrophecms/form': {}
      }
    });
    forms = apos.modules['@apostrophecms/form'];
  });

  after(async function () {
    await testUtil.destroy(apos);
  });

  async function setGlobal(fields) {
    const req = apos.task.getReq();
    const globalDoc = await apos.global.find(req, {}).toObject();
    Object.assign(globalDoc, fields);
    await apos.global.update(req, globalDoc);
  }

  async function check(response) {
    const post = apos.http.post;
    apos.http.post = async () => response;
    const formErrors = [];
    try {
      await forms.checkRecaptcha(apos.task.getReq(), { recaptcha: 'token' }, formErrors);
    } finally {
      apos.http.post = post;
    }
    return formErrors;
  }

  it('adds a minimum score field next to the keys', function () {
    const field = apos.global.schema.find(f => f.name === 'recaptchaMinScore');
    assert(field);
    assert.equal(field.type, 'float');
    assert.equal(field.min, 0);
    assert.equal(field.max, 1);
    assert.equal(field.def, 0.5);
    assert.deepEqual(field.if, { useRecaptcha: true });
  });

  it('falls back to the recaptchaMinScore option when the field was never saved', async function () {
    await setGlobal({
      useRecaptcha: true,
      recaptchaSite: 'site-key',
      recaptchaSecret: 'secret-key',
      recaptchaMinScore: null
    });
    assert.equal((await check({
      success: true,
      score: 0.4,
      action: 'submit'
    })).length, 1);
    assert.deepEqual(await check({
      success: true,
      score: 0.5,
      action: 'submit'
    }), []);
  });

  it('honors the minimum score from global settings', async function () {
    await setGlobal({ recaptchaMinScore: 0.8 });
    assert.equal((await check({
      success: true,
      score: 0.7,
      action: 'submit'
    })).length, 1);
    assert.deepEqual(await check({
      success: true,
      score: 0.8,
      action: 'submit'
    }), []);
  });
});
