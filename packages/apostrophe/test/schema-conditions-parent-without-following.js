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
              billable: {
                type: 'boolean'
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
                    invoiceRef: {
                      type: 'string',
                      required: true,
                      if: {
                        $and: [
                          { '<projectType': 'client' },
                          { '<billable': true }
                        ]
                      }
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
                    summary: {
                      type: 'string',
                      required: true,
                      if: {
                        '<tasks.length': { $gt: 1 }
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
        },
        // Fields that follow on purpose live in their own piece type: on the
        // server, the `following` of every field at a level reaches every
        // subschema of that level, so here they would pass `<projectType`
        // to the conditions of `project` and hide a regression
        'followed-project': {
          extend: '@apostrophecms/piece-type',
          options: {
            alias: 'followedProject'
          },
          fields: {
            add: {
              projectType: {
                type: 'string'
              },
              tasks: {
                type: 'array',
                fields: {
                  add: {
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

  function input(projectType, values = {}, {
    billable = false,
    taskCount = 1
  } = {}) {
    return {
      title: 'Project',
      projectType,
      billable,
      tasks: Array.from({ length: taskCount }, () => ({
        hours: values.hours ?? null,
        billingCode: values.billingCode || '',
        invoiceRef: values.invoiceRef || ''
      })),
      details: {
        clientName: values.clientName || '',
        summary: values.summary || '',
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

  it('reads a dotted path such as <tasks.length', async function() {
    const errors = await refusal(input('internal', {}, { taskCount: 2 }));
    assert.deepEqual(leafPaths(errors), [ 'details.summary:required' ]);
    await convert(input('internal', { summary: 'Two tasks' }, { taskCount: 2 }));
  });

  it('reads < paths inside $and', async function() {
    const errors = await refusal(input('client', {
      hours: 5,
      billingCode: 'B1',
      clientName: 'Acme',
      email: 'a@example.com',
      phone: '555'
    }, { billable: true }));
    assert.deepEqual(leafPaths(errors), [ 'tasks.invoiceRef:required' ]);
    // Only one of the two $and clauses holds
    await convert(input('internal', {}, { billable: true }));
  });

  it('passes the parent values to the containing field for the editor, not to the subfield', function() {
    const schema = apos.project.schema;
    const tasks = field(schema, 'tasks');
    const details = field(schema, 'details');
    const contacts = field(details.schema, 'contacts');
    // The containing fields receive the values the conditions read, once
    assert.deepEqual(tasks.following, [ 'projectType', 'billable' ]);
    assert.deepEqual(details.following, [ 'projectType', 'tasks' ]);
    assert.deepEqual(contacts.following, [ '<projectType' ]);
    // The subfields that only have conditions follow nothing, so they copy
    // nothing
    for (const subfield of [
      field(tasks.schema, 'hours'),
      field(tasks.schema, 'billingCode'),
      field(tasks.schema, 'invoiceRef'),
      field(details.schema, 'clientName'),
      field(details.schema, 'summary'),
      ...contacts.schema
    ]) {
      assert.equal(subfield.following, undefined, subfield.name);
    }
  });

  it('leaves the following of a subfield that follows on purpose as written', function() {
    const schema = apos.followedProject.schema;
    const tasks = field(schema, 'tasks');
    const notes = field(schema, 'notes');
    assert.deepEqual(field(tasks.schema, 'memo').following, [ '<projectType' ]);
    assert.equal(field(notes.schema, 'note').following, '<projectType');
    assert.deepEqual(tasks.following, [ 'projectType' ]);
    assert.deepEqual(notes.following, [ 'projectType' ]);
  });
});

describe('Schema - widget conditions do not read the containing document', function() {

  let apos;
  let getConditionalFields;

  this.timeout(t.timeout);

  after(function() {
    return t.destroy(apos);
  });

  before(async function() {
    ({ getConditionalFields } = await import('../modules/@apostrophecms/schema/ui/apos/lib/conditionalFields.js'));
    apos = await t.create({
      root: module,
      modules: {
        'outside-condition-widget': {
          extend: '@apostrophecms/widget-type',
          fields: {
            add: {
              kind: {
                type: 'string'
              },
              teaser: {
                type: 'string',
                if: {
                  '<title': 'Project'
                }
              },
              rows: {
                type: 'array',
                fields: {
                  add: {
                    // Reads the widget's own field
                    label: {
                      type: 'string',
                      requiredIf: {
                        '<kind': 'list'
                      }
                    },
                    // Climbs out of the widget
                    caption: {
                      type: 'string',
                      if: {
                        $or: [
                          { '<<deepArr.obj.objField': 'widget' },
                          { '<kind': 'gallery' }
                        ]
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

  function field(schema, name) {
    return schema.find(field => field.name === name);
  }

  it('marks the condition keys that climb out of the widget', function() {
    const schema = apos.modules['outside-condition-widget'].schema;
    const rows = field(schema, 'rows');
    assert.deepEqual(field(schema, 'teaser').conditionKeysOutsideWidget, [ '<title' ]);
    assert.equal(field(rows.schema, 'label').conditionKeysOutsideWidget, undefined);
    assert.deepEqual(
      field(rows.schema, 'caption').conditionKeysOutsideWidget,
      [ '<<deepArr' ]
    );
  });

  it('evaluates those keys in the editor as having no value, as the server does', function() {
    const schema = apos.modules['outside-condition-widget'].schema;
    const rows = field(schema, 'rows');
    // Values the editor would have received from the area's `following`
    const top = getConditionalFields(schema, { '<title': 'Project' }, {});
    assert.equal(top.if.teaser, false);
    const outside = getConditionalFields(rows.schema, {
      '<kind': 'list',
      '<<deepArr': { obj: { objField: 'widget' } }
    }, {});
    assert.equal(outside.requiredIf.label, true);
    assert.equal(outside.if.caption, false);
    const inside = getConditionalFields(rows.schema, { '<kind': 'gallery' }, {});
    assert.equal(inside.if.caption, true);
  });
});

describe('Schema - followingIgnore is deprecated', function() {

  let apos;

  this.timeout(t.timeout);

  after(function() {
    return t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module
    });
  });

  function warningsFor(schema) {
    const warnings = [];
    const warnDev = apos.util.warnDev;
    apos.util.warnDev = (...args) => warnings.push(args.join(' '));
    try {
      apos.schema.validate(schema, {
        type: 'test',
        subtype: `followingIgnore-${Math.random()}`
      });
    } finally {
      apos.util.warnDev = warnDev;
    }
    return warnings;
  }

  it('warns when a field sets followingIgnore', function() {
    const warnings = warningsFor([
      {
        name: 'summary',
        type: 'string',
        following: [ 'title', 'featured' ],
        followingIgnore: [ 'featured' ]
      }
    ]);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /followingIgnore/);
    assert.match(warnings[0], /deprecated/);
  });

  it('does not warn about following alone', function() {
    const warnings = warningsFor([
      {
        name: 'summary',
        type: 'string',
        following: [ 'title' ]
      }
    ]);
    assert.deepEqual(warnings, []);
  });
});

describe('Schema - the deprecated following + followingIgnore pattern still works', function() {

  let apos;

  this.timeout(t.timeout);

  after(function() {
    return t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        'legacy-project': {
          extend: '@apostrophecms/piece-type',
          options: {
            alias: 'legacyProject'
          },
          fields: {
            add: {
              projectType: {
                type: 'string'
              },
              details: {
                type: 'object',
                fields: {
                  add: {
                    clientName: {
                      type: 'string',
                      required: true,
                      following: [ '<projectType' ],
                      followingIgnore: true,
                      if: {
                        '<projectType': 'client'
                      }
                    },
                    billingCode: {
                      type: 'string',
                      following: [ '<projectType', '<title' ],
                      followingIgnore: [ '<projectType' ],
                      requiredIf: {
                        '<projectType': 'client'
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

  async function convert(projectType, details) {
    const destination = apos.legacyProject.newInstance();
    await apos.schema.convert(apos.task.getReq(), apos.legacyProject.schema, {
      title: 'Project',
      projectType,
      details
    }, destination);
    return destination;
  }

  it('enforces the conditions', async function() {
    await assert.rejects(
      convert('client', {
        clientName: '',
        billingCode: ''
      }),
      errors => {
        const [ error ] = errors;
        assert.equal(error.path, 'details');
        assert.deepEqual(
          error.data.errors.map(({ path, name }) => `${path}:${name}`).sort(),
          [ 'billingCode:required', 'clientName:required' ]
        );
        return true;
      }
    );
  });

  it('accepts the document when the conditions are not met or the fields are filled in', async function() {
    await convert('internal', {
      clientName: '',
      billingCode: ''
    });
    await convert('client', {
      clientName: 'Acme',
      billingCode: 'acme'
    });
  });

  it('keeps following and followingIgnore as written', function() {
    const details = apos.legacyProject.schema.find(({ name }) => name === 'details');
    const [ clientName, billingCode ] = details.schema;
    assert.deepEqual(clientName.following, [ '<projectType' ]);
    assert.equal(clientName.followingIgnore, true);
    assert.deepEqual(billingCode.following, [ '<projectType', '<title' ]);
    assert.deepEqual(billingCode.followingIgnore, [ '<projectType' ]);
    assert.deepEqual(details.following, [ 'projectType', 'title' ]);
  });
});
