const assert = require('assert').strict;
const t = require('../test-lib/test.js');

// `if` and `requiredIf` in an array or object subfield can read the fields
// that contain it with `<` paths without the subfield listing them in
// `following`. A subfield copies a value only when it follows that field
// itself.

describe('Schema - if and requiredIf with < paths, without following', function() {

  let apos;

  this.timeout(t.timeout);

  after(function() {
    return t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        project: {
          extend: '@apostrophecms/piece-type',
          options: {
            alias: 'project'
          },
          fields: {
            add: {
              projectType: {
                type: 'select',
                choices: [
                  {
                    label: 'Internal',
                    value: 'internal'
                  },
                  {
                    label: 'Client',
                    value: 'client'
                  }
                ]
              },
              tasks: {
                type: 'array',
                fields: {
                  add: {
                    hours: {
                      type: 'integer',
                      required: true,
                      if: {
                        '<projectType': 'client'
                      }
                    },
                    billingCode: {
                      type: 'string',
                      requiredIf: {
                        $or: [
                          { '<projectType': 'client' }
                        ]
                      }
                    },
                    // Follows on purpose, to copy the value, and also
                    // reads it in a condition
                    memo: {
                      type: 'string',
                      following: [ '<projectType' ],
                      if: {
                        '<projectType': 'client'
                      }
                    }
                  }
                }
              },
              notes: {
                type: 'array',
                fields: {
                  add: {
                    // Follows on purpose, with no condition
                    note: {
                      type: 'string',
                      following: '<projectType'
                    }
                  }
                }
              },
              details: {
                type: 'object',
                fields: {
                  add: {
                    clientName: {
                      type: 'string',
                      required: true,
                      if: {
                        '<projectType': 'client'
                      }
                    },
                    contacts: {
                      type: 'array',
                      fields: {
                        add: {
                          email: {
                            type: 'string',
                            required: true,
                            if: {
                              '<<projectType': 'client'
                            }
                          },
                          phone: {
                            type: 'string',
                            requiredIf: {
                              '<<projectType': 'client'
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
    const destination = apos.project.newInstance();
    await apos.schema.convert(
      apos.task.getReq(),
      apos.project.schema,
      input,
      destination
    );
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

  function input(projectType, values = {}) {
    return {
      title: 'Project',
      projectType,
      tasks: [
        {
          hours: values.hours ?? null,
          billingCode: values.billingCode || ''
        }
      ],
      details: {
        clientName: values.clientName || '',
        contacts: [
          {
            email: values.email || '',
            phone: values.phone || ''
          }
        ]
      }
    };
  }

  function field(schema, name) {
    return schema.find(field => field.name === name);
  }

  it('enforces subfields whose if or requiredIf reads a parent field via <', async function() {
    const errors = await refusal(input('client'));
    assert.deepEqual(leafPaths(errors).sort(), [
      'details.clientName:required',
      'details.contacts.email:required',
      'details.contacts.phone:required',
      'tasks.billingCode:required',
      'tasks.hours:required'
    ]);
  });

  it('does not enforce them when the parent condition is not met', async function() {
    await convert(input('internal'));
  });

  it('accepts them when they are filled in', async function() {
    await convert(input('client', {
      hours: 5,
      billingCode: 'B1',
      clientName: 'Acme',
      email: 'a@example.com',
      phone: '555'
    }));
  });

  it('passes the parent values to the containing field for the editor, not to the subfield', function() {
    const schema = apos.project.schema;
    const tasks = field(schema, 'tasks');
    const details = field(schema, 'details');
    const contacts = field(details.schema, 'contacts');
    // The containing fields receive the values the conditions read, once
    assert.deepEqual(tasks.following, [ 'projectType' ]);
    assert.deepEqual(details.following, [ 'projectType' ]);
    assert.deepEqual(contacts.following, [ '<projectType' ]);
    // The subfields that only have conditions follow nothing, so they copy
    // nothing
    for (const subfield of [
      field(tasks.schema, 'hours'),
      field(tasks.schema, 'billingCode'),
      field(details.schema, 'clientName'),
      ...contacts.schema
    ]) {
      assert.equal(subfield.following, undefined, subfield.name);
    }
  });

  it('leaves the following of a subfield that follows on purpose as written', function() {
    const schema = apos.project.schema;
    const tasks = field(schema, 'tasks');
    const notes = field(schema, 'notes');
    assert.deepEqual(field(tasks.schema, 'memo').following, [ '<projectType' ]);
    assert.equal(field(notes.schema, 'note').following, '<projectType');
    assert.deepEqual(notes.following, [ 'projectType' ]);
  });
});
