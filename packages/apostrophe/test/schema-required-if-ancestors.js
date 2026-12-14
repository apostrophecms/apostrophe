const assert = require('assert').strict;
const t = require('../test-lib/test.js');

// `requiredIf` in an array or object subfield can read the fields that
// contain it with `<` paths, as `if` can.

describe('Schema - requiredIf with < paths', function() {

  let apos;

  this.timeout(t.timeout);

  after(function() {
    return t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        story: {
          extend: '@apostrophecms/piece-type',
          options: {
            alias: 'story'
          },
          fields: {
            add: {
              strict: {
                type: 'boolean'
              },
              rows: {
                type: 'array',
                fields: {
                  add: {
                    label: {
                      type: 'string',
                      following: [ '<strict' ],
                      requiredIf: {
                        '<strict': true
                      }
                    }
                  }
                }
              },
              box: {
                type: 'object',
                fields: {
                  add: {
                    caption: {
                      type: 'string',
                      following: [ '<strict' ],
                      requiredIf: {
                        $or: [
                          { '<strict': true }
                        ]
                      }
                    },
                    items: {
                      type: 'array',
                      fields: {
                        add: {
                          name: {
                            type: 'string',
                            following: [ '<<strict' ],
                            requiredIf: {
                              '<<strict': true
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    });
  });

  // Converts as a PUT does, against the whole schema
  async function convert(input) {
    const destination = apos.story.newInstance();
    await apos.schema.convert(apos.task.getReq(), apos.story.schema, input, destination);
    return destination;
  }

  async function refusal(input) {
    try {
      await convert(input);
    } catch (e) {
      assert(Array.isArray(e), `expected field errors, got ${e}`);
      return e;
    }
    assert.fail('The input should have been refused');
  }

  // The innermost error of each error, as a dot path of field names
  function leafPaths(errors, prefix = []) {
    return errors.flatMap(error => {
      const path = [ ...prefix, error.path.split('.').at(-1) ];
      return error.data?.errors
        ? leafPaths(error.data.errors, path)
        : [ `${path.join('.')}:${error.name}` ];
    });
  }

  function input(strict, values = {}) {
    return {
      title: 'Story',
      strict,
      rows: [ { label: values.label || '' } ],
      box: {
        caption: values.caption || '',
        items: [ { name: values.name || '' } ]
      }
    };
  }

  it('requires subfields whose requiredIf reads a true field via <', async function() {
    const errors = await refusal(input(true));
    assert.deepEqual(leafPaths(errors).sort(), [
      'box.caption:required',
      'box.items.name:required',
      'rows.label:required'
    ]);
  });

  it('does not require them when the field they read is false', async function() {
    await convert(input(false));
  });

  it('accepts them when they are filled in', async function() {
    await convert(input(true, {
      label: 'Label',
      caption: 'Caption',
      name: 'Name'
    }));
  });
});
