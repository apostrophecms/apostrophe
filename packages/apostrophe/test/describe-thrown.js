const assert = require('assert/strict');
const describeThrown = require('../lib/logger/describe-thrown.js');

// Field errors as schema conversion throws them: Error objects whose `name`
// says what went wrong and whose `path` says where.
function fieldError(name, path, message, data) {
  const error = new Error(message || name);
  error.name = name;
  error.path = path;
  if (data) {
    error.data = data;
  }
  return error;
}

describe('describeThrown', function () {
  it('describes an Error by its message and stack', function () {
    const error = new Error('Connection refused');
    assert.deepEqual(describeThrown(error), {
      msg: 'Connection refused',
      stack: error.stack
    });
  });

  it('describes a thrown string as itself', function () {
    assert.deepEqual(describeThrown('No page with that slug was found.'), {
      msg: 'No page with that slug was found.'
    });
  });

  it('lists the field errors of a thrown array, with the stack of the first', function () {
    const first = fieldError('required', 'title');
    const second = fieldError('invalid', 'url', 'Not a valid URL');
    assert.deepEqual(describeThrown([ first, second ]), {
      msg: 'Validation failed: title: required; url: invalid (Not a valid URL)',
      errors: [
        {
          path: 'title',
          name: 'required'
        },
        {
          path: 'url',
          name: 'invalid',
          message: 'Not a valid URL'
        }
      ],
      stack: first.stack
    });
  });

  it('follows nested field errors down to the field that failed', function () {
    const nested = fieldError('invalid', 'items', null, {
      errors: [ fieldError('min', 'abc123.label') ]
    });
    const result = describeThrown([ nested ]);
    assert.equal(result.msg, 'Validation failed: items.abc123.label: min');
  });

  it('adds the nested errors of an Error that carries them', function () {
    const error = fieldError('invalid', undefined, null, {
      errors: [ fieldError('required', 'title') ]
    });
    assert.equal(describeThrown(error).msg, 'invalid: title: required');
    assert.equal(describeThrown(error).stack, error.stack);
  });

  it('inspects any other value', function () {
    assert.deepEqual(describeThrown({ code: 42 }), { msg: '{ code: 42 }' });
    assert.deepEqual(describeThrown(undefined), { msg: 'undefined' });
    assert.deepEqual(describeThrown(null), { msg: 'null' });
  });
});

describe('startup failures that are not Errors', function () {
  this.timeout(60000);

  it('logs the field errors of a startup that throws them', function () {
    const { spawnSync } = require('child_process');
    const path = require('path');
    const script = `
      require(${JSON.stringify(path.join(__dirname, '../test-lib/util.js'))}).create({
        root: module,
        modules: {
          'refuses-document': {
            async init(self) {
              const schema = self.apos.schema.compose({
                addFields: [ {
                  type: 'string',
                  name: 'title',
                  required: true
                } ]
              });
              self.apos.schema.validate(schema, 'refuses-document');
              await self.apos.schema.convert(self.apos.task.getReq(), schema, {}, {});
            }
          }
        }
      });
    `;
    const result = spawnSync(process.execPath, [ '-e', script ], {
      cwd: __dirname,
      encoding: 'utf8',
      env: {
        ...process.env,
        APOS_LOG_FORMAT: 'structured'
      }
    });
    assert.equal(result.status, 1, result.stderr);
    const line = result.stderr.split('\n')
      .filter(Boolean)
      .map(text => {
        try {
          return JSON.parse(text);
        } catch (e) {
          return null;
        }
      })
      .find(entry => entry?.type === 'startup-error');
    assert(line, result.stderr);
    assert.equal(line.msg, 'Validation failed: title: required');
    assert.deepEqual(line.errors, [ {
      path: 'title',
      name: 'required'
    } ]);
    assert.match(line.stack, /refuses-document|convert/);
  });
});
