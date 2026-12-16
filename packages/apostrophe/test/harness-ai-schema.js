const assert = require('assert').strict;
const t = require('../test-lib/test.js');

// The schema AI reads and writes through leaves out what the user may not
// view (`viewPermission`) and every relationship to a type AI may never read
// (users, permission groups), whatever the user's own rights: AI neither
// reads who a document names nor grants anyone anything.

describe('Harness: the AI schema\'s limits', function () {
  this.timeout(t.timeout);

  let apos;
  let admin;
  let editor;
  let grantee;

  before(async function () {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/ai': {
          options: {
            mock() {
              return { text: 'ok' };
            }
          }
        },
        'limit-article': {
          extend: '@apostrophecms/piece-type',
          fields: {
            add: {
              body: { type: 'string' },
              // As a project hides a field from all but admins
              internalNote: {
                type: 'string',
                viewPermission: {
                  action: 'edit',
                  type: '@apostrophecms/user'
                },
                editPermission: {
                  action: 'edit',
                  type: '@apostrophecms/user'
                }
              },
              _author: {
                type: 'relationship',
                withType: '@apostrophecms/user',
                max: 1
              },
              // As the advanced permission module grants per-document rights
              userPermissions: {
                type: 'array',
                fields: {
                  add: {
                    _users: {
                      type: 'relationship',
                      withType: '@apostrophecms/user'
                    }
                  }
                }
              },
              credits: {
                type: 'array',
                fields: {
                  add: {
                    role: { type: 'string' },
                    _person: {
                      type: 'relationship',
                      withType: '@apostrophecms/user'
                    }
                  }
                }
              }
            }
          }
        }
      }
    });
    await t.createUser(apos, 'admin', { username: 'ann' });
    await t.createUser(apos, 'editor', { username: 'ed' });
    await t.createUser(apos, 'editor', {
      username: 'gil',
      title: 'Gil Grantee'
    });
    const find = username => apos.user.find(apos.task.getReq(), { username }).toObject();
    admin = await find('ann');
    editor = await find('ed');
    grantee = await find('gil');
  });

  after(async function () {
    await t.destroy(apos);
  });

  function userReq(user) {
    return apos.task.getReq({
      user,
      role: user.role,
      mode: 'draft'
    });
  }

  function run(name, input, user) {
    return apos.ai.executeToolCall(userReq(user), apos.ai.getTool(name), {
      id: 'call-1',
      name,
      input
    });
  }

  function insert() {
    return apos.modules['limit-article'].insert(userReq(admin), {
      title: 'An article',
      body: 'Body',
      internalNote: 'For admins only',
      _author: [ grantee ],
      userPermissions: [ { _users: [ grantee ] } ],
      credits: [ {
        role: 'Photos',
        _person: [ grantee ]
      } ]
    });
  }

  function names(user) {
    const manager = apos.modules['limit-article'];
    return apos.aposHarness.getAiSchemaOf(userReq(user), manager)
      .map(field => field.name);
  }

  it('leaves a field the user may not view out of the schema, and keeps it for one who may', function () {
    assert.equal(names(editor).includes('internalNote'), false);
    assert.equal(names(admin).includes('internalNote'), true);
    assert.equal(names(editor).includes('body'), true);
  });

  it('leaves out every relationship to users, even for an admin, at any depth', function () {
    for (const user of [ admin, editor ]) {
      assert.equal(names(user).includes('_author'), false);
      // Nothing is left of it
      assert.equal(names(user).includes('userPermissions'), false);
    }
    const manager = apos.modules['limit-article'];
    const credits = apos.aposHarness.getAiSchemaOf(userReq(admin), manager)
      .find(field => field.name === 'credits');
    assert.deepEqual(credits.schema.map(field => field.name), [ 'role' ]);
    // The type's own schema is untouched
    assert.equal(manager.schema.find(field => field.name === 'credits').schema.length, 2);
  });

  it('reads neither the hidden field nor who the document names', async function () {
    const article = await insert();
    for (const user of [ admin, editor ]) {
      const outline = await run('get_document', { _id: article._id }, user);
      const properties = await run('get_document', {
        _id: article._id,
        view: 'properties',
        paths: [ 'body', 'credits' ]
      }, user);
      const text = JSON.stringify([ outline, properties ]);
      assert.equal(text.includes('Gil Grantee'), false);
      assert.equal(text.includes(grantee._id), false);
      assert.equal(text.includes(grantee.aposDocId), false);
      assert.equal(text.includes('For admins only'), user.role === 'admin');
      assert(text.includes('Photos'));
      // Named outright, they are no fields of the document
      for (const path of [ '_author', 'userPermissions' ]) {
        const named = await run('get_document', {
          _id: article._id,
          view: 'properties',
          paths: [ path ]
        }, user).catch(e => e);
        assert.equal(JSON.stringify(named).includes(grantee.aposDocId), false);
      }
    }
    const hidden = await run('get_document', {
      _id: article._id,
      view: 'properties',
      paths: [ 'internalNote' ]
    }, editor).catch(e => e);
    assert.equal(JSON.stringify(hidden).includes('For admins only'), false);
    const schema = JSON.stringify(await run('get_schema', { types: [ 'limit-article' ] }, editor));
    assert.equal(schema.includes('internalNote'), false);
    assert.equal(schema.includes('userPermissions'), false);
    assert.equal(schema.includes('_person'), false);
  });

  it('grants no user anything, even as an admin, and keeps what the document holds', async function () {
    const article = await insert();
    const other = editor;
    for (const values of [
      { userPermissions: [ { _users: [ other._id ] } ] },
      { _author: [ other._id ] }
    ]) {
      const result = await run('update_document', {
        targets: [ {
          _id: article._id,
          values
        } ]
      }, admin).catch(e => ({ error: e }));
      assert.equal(result.written?.length || 0, 0, JSON.stringify(result.written));
    }
    // A write of a field it does read keeps the rest
    const { written } = await run('update_document', {
      targets: [ {
        _id: article._id,
        values: {
          body: 'Rewritten',
          credits: [ {
            _id: article.credits[0]._id,
            role: 'Pictures'
          } ]
        }
      } ]
    }, editor);
    assert.equal(written.length, 1);
    const saved = await apos.doc.db.findOne({ _id: article._id });
    assert.equal(saved.body, 'Rewritten');
    assert.equal(saved.internalNote, 'For admins only');
    assert.deepEqual(saved.authorIds, [ grantee.aposDocId ]);
    assert.deepEqual(saved.userPermissions[0].usersIds, [ grantee.aposDocId ]);
    assert.equal(saved.credits[0].role, 'Pictures');
    assert.deepEqual(saved.credits[0].personIds, [ grantee.aposDocId ]);
  });
});
