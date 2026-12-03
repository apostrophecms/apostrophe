const assert = require('node:assert/strict');
const t = require('../test-lib/test.js');

// Collect everything written to stdout and stderr while fn runs
async function captureOutput(fn) {
  const chunks = [];
  const stdout = process.stdout.write;
  const stderr = process.stderr.write;
  process.stdout.write = (chunk, ...rest) => {
    chunks.push(String(chunk));
    return stdout.call(process.stdout, chunk, ...rest);
  };
  process.stderr.write = (chunk, ...rest) => {
    chunks.push(String(chunk));
    return stderr.call(process.stderr, chunk, ...rest);
  };
  try {
    const result = await fn();
    return {
      result,
      output: chunks.join('')
    };
  } finally {
    process.stdout.write = stdout;
    process.stderr.write = stderr;
  }
}

describe('Top level "enabled" module property', function() {

  let apos;

  this.timeout(t.timeout);

  afterEach(async function () {
    await t.destroy(apos);
    apos = null;
  });

  it('forces a rebuild when a module is turned on or off', async function() {
    apos = await t.create({
      root: module,
      modules: {
        'off-by-default': {}
      }
    });
    const off = await apos.asset.getLockFileHash();
    await t.destroy(apos);
    apos = await t.create({
      root: module,
      modules: {
        'off-by-default': {
          enabled: true
        }
      }
    });
    const on = await apos.asset.getLockFileHash();
    assert(off);
    assert(on);
    assert.notEqual(off, on);
  });

  it('does not instantiate an npm module with enabled: false', async function() {
    apos = await t.create({
      root: module,
      modules: {
        'off-by-default': {}
      }
    });
    assert.equal(apos.modules['off-by-default'], undefined);
    assert.equal(apos.offByDefault, undefined);
    assert(apos.disabledModules.has('off-by-default'));
    assert(!apos.modulesToBeInstantiated().includes('off-by-default'));
    // So its UI is left out of the build
    assert(!apos.asset.getRegisteredModules().includes('off-by-default'));
  });

  it('instantiates it when app.js sets enabled: true', async function() {
    apos = await t.create({
      root: module,
      modules: {
        'off-by-default': {
          enabled: true
        }
      }
    });
    assert.equal(apos.offByDefault.initialized, true);
    assert(apos.asset.getRegisteredModules().includes('off-by-default'));
  });

  it('instantiates it when the project level index.js sets enabled: true', async function() {
    apos = await t.create({
      root: module,
      modules: {
        'off-by-default-project': {}
      }
    });
    assert(apos.modules['off-by-default-project']);
  });

  it('lets app.js win over the project level index.js', async function() {
    apos = await t.create({
      root: module,
      modules: {
        'off-by-default-project': {
          enabled: false
        }
      }
    });
    assert.equal(apos.modules['off-by-default-project'], undefined);
  });

  it('can turn off a module that is on by default', async function() {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/oembed': {
          enabled: false
        }
      }
    });
    assert.equal(apos.modules['@apostrophecms/oembed'], undefined);
    assert(apos.modules['@apostrophecms/page']);
  });

  it('honors enabled: true in an improvement', async function() {
    apos = await t.create({
      root: module,
      modules: {
        'off-by-default': {},
        'improve-off-by-default': {}
      }
    });
    assert.equal(apos.offByDefault.initialized, true);
  });

  it('turns off subclasses unless they say otherwise', async function() {
    apos = await t.create({
      root: module,
      modules: {
        'off-by-default': {},
        'off-subclass': {
          extend: 'off-by-default',
          options: {
            alias: 'offSubclass',
            ignoreNoCodeWarning: true
          }
        },
        'on-subclass': {
          extend: 'off-by-default',
          enabled: true,
          options: {
            alias: 'onSubclass',
            ignoreNoCodeWarning: true
          }
        }
      }
    });
    assert.equal(apos.offByDefault, undefined);
    assert.equal(apos.offSubclass, undefined);
    assert.equal(apos.onSubclass.initialized, true);
    // The base class UI is still part of the subclass chain
    assert(
      apos.onSubclass.__meta.chain.some(step => step.name === 'off-by-default')
    );
  });

  it('ignores "before" pointing at a module that is turned off', async function() {
    apos = await t.create({
      root: module,
      modules: {
        'off-by-default': {},
        'before-off': {
          before: 'off-by-default',
          options: {
            ignoreNoCodeWarning: true
          }
        }
      }
    });
    assert(apos.modules['before-off']);
  });

  it('does not warn that the project level folder of a module turned off is unused', async function() {
    const { result, output } = await captureOutput(() => t.create({
      root: module,
      // Other unused folders in test/modules would otherwise use up the
      // single warning
      argv: {
        _: [],
        'all-orphan-modules': true
      },
      modules: {
        'off-by-default-project': {
          enabled: false
        }
      }
    }));
    apos = result;
    // Make sure the warning is really being shown for other folders
    assert.match(output, /folder, but that module is not activated/);
    assert.doesNotMatch(output, /modules\/off-by-default-project folder/);
  });

  it('warns when "enabled" is set in options by mistake', async function() {
    const { result, output } = await captureOutput(() => t.create({
      root: module,
      modules: {
        'off-by-default': {
          options: {
            enabled: true
          }
        }
      }
    }));
    apos = result;
    assert.equal(apos.modules['off-by-default'], undefined);
    assert.match(output, /module-enabled-option/);
    assert.match(output, /off-by-default/);
    // One warning is enough
    assert.doesNotMatch(output, /module-disabled-configured/);
  });

  it('does not warn about modules that really have an "enabled" option', async function() {
    const { result, output } = await captureOutput(() => t.create({
      root: module,
      modules: {
        '@apostrophecms/translation': {
          options: {
            enabled: false
          }
        }
      }
    }));
    apos = result;
    assert(apos.modules['@apostrophecms/translation']);
    assert.doesNotMatch(output, /module-enabled-option/);
  });

  it('warns when a module turned off by default is configured in app.js', async function() {
    const { result, output } = await captureOutput(() => t.create({
      root: module,
      modules: {
        'off-by-default': {
          options: {
            color: 'blue'
          }
        }
      }
    }));
    apos = result;
    assert.equal(apos.modules['off-by-default'], undefined);
    assert.match(output, /module-disabled-configured/);
    assert.match(output, /You have configured off-by-default in your project/);
  });

  it('warns when a module turned off by default has a project level folder', async function() {
    const { result, output } = await captureOutput(() => t.create({
      root: module,
      modules: {
        'off-by-default-configured': {}
      }
    }));
    apos = result;
    assert.equal(apos.modules['off-by-default-configured'], undefined);
    assert.match(output, /You have configured off-by-default-configured in your project/);
  });

  it('does not warn about configuration of a module turned off by default when it is empty or sets "enabled"', async function() {
    const { result, output } = await captureOutput(() => t.create({
      root: module,
      modules: {
        'off-by-default': {},
        'off-by-default-configured': {
          enabled: false
        }
      }
    }));
    apos = result;
    assert.equal(apos.modules['off-by-default'], undefined);
    assert.equal(apos.modules['off-by-default-configured'], undefined);
    assert.doesNotMatch(output, /module-disabled-configured/);
  });

  it('warns about a non-boolean "enabled" and treats the module as enabled', async function() {
    const { result, output } = await captureOutput(() => t.create({
      root: module,
      modules: {
        'off-by-default': {
          enabled: 'yes'
        }
      }
    }));
    apos = result;
    assert(apos.modules['off-by-default']);
    assert.match(output, /module-enabled-not-boolean/);
  });
});
