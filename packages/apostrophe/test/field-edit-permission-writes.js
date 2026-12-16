// Regression tests for GHSA-v72h-jjxw-p6qh: a field's `viewPermission` must
// never make it writable. When a field has an `editPermission`, writing it
// requires that permission, even if the user may view the field. Such a field
// is still shown to the user, read-only.

const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('Field editPermission is required to write (GHSA-v72h-jjxw-p6qh)', function() {
  let apos;
  const jars = {};

  this.timeout(t.timeout);

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        article: {
          extend: '@apostrophecms/piece-type',
          options: {
            alias: 'article'
          },
          fields: {
            add: {
              // Contributors may view this field, only editors and admins
              // may edit it
              rating: {
                type: 'string',
                label: 'Rating',
                viewPermission: {
                  action: 'edit',
                  type: 'article'
                },
                editPermission: {
                  action: 'publish',
                  type: 'article'
                }
              },
              // No editPermission: viewing it is enough to edit it
              notes: {
                type: 'string',
                label: 'Notes',
                viewPermission: {
                  action: 'edit',
                  type: 'article'
                }
              }
            }
          }
        },
        // The configuration of the advisory: editors may edit and, through
        // autopublish, publish this type, but only admins may change the
        // visibility
        bulletin: {
          extend: '@apostrophecms/piece-type',
          options: {
            alias: 'bulletin',
            localized: true,
            autopublish: true,
            editRole: 'editor',
            publishRole: 'admin',
            publicApiProjection: {
              title: 1,
              marker: 1
            }
          },
          fields: {
            add: {
              visibility: {
                type: 'select',
                label: 'Visibility',
                def: 'public',
                required: true,
                choices: [
                  {
                    value: 'public',
                    label: 'Public'
                  },
                  {
                    value: 'loginRequired',
                    label: 'Login Required'
                  }
                ],
                viewPermission: {
                  action: 'edit',
                  type: 'bulletin'
                },
                editPermission: {
                  action: 'publish',
                  type: 'bulletin'
                }
              },
              marker: {
                type: 'string',
                label: 'Marker'
              }
            }
          }
        }
      }
    });

    for (const role of [ 'admin', 'editor', 'contributor' ]) {
      await t.createUser(apos, role);
      jars[role] = await t.loginAs(apos, role);
      // Obtain the CSRF cookie
      await apos.http.get('/', { jar: jars[role] });
    }
  });

  after(async function() {
    return t.destroy(apos);
  });

  async function insertArticle() {
    return apos.article.insert(apos.task.getReq({ mode: 'draft' }), {
      ...apos.article.newInstance(),
      title: 'Article',
      rating: 'original',
      notes: 'original'
    });
  }

  // Write requests are made in draft mode, as the admin UI makes them
  function write(method, url, jar, body) {
    return apos.http[method](url, {
      jar,
      body,
      qs: {
        aposMode: 'draft'
      }
    });
  }

  async function findDraft(manager, _id) {
    return manager.find(apos.task.getReq({ mode: 'draft' }), { _id }).toObject();
  }

  it('ignores a field the contributor may view but not edit on PATCH', async function() {
    const article = await insertArticle();
    await write('patch', `/api/v1/article/${article._id}`, jars.contributor, {
      title: 'Changed',
      rating: 'hacked',
      notes: 'changed'
    });
    const draft = await findDraft(apos.article, article._id);
    assert.equal(draft.title, 'Changed');
    assert.equal(draft.rating, 'original');
    assert.equal(draft.notes, 'changed');
  });

  it('ignores it on PUT', async function() {
    const article = await insertArticle();
    const editable = await apos.http.get(`/api/v1/article/${article._id}`, {
      jar: jars.contributor,
      qs: {
        aposMode: 'draft'
      }
    });
    assert.equal(editable.rating, 'original');
    await write('put', `/api/v1/article/${article._id}`, jars.contributor, {
      ...editable,
      rating: 'hacked',
      notes: 'changed'
    });
    const draft = await findDraft(apos.article, article._id);
    assert.equal(draft.rating, 'original');
    assert.equal(draft.notes, 'changed');
  });

  it('ignores it on POST', async function() {
    const created = await write('post', '/api/v1/article', jars.contributor, {
      title: 'New',
      rating: 'hacked',
      notes: 'new'
    });
    const draft = await findDraft(apos.article, created._id);
    assert.equal(draft.rating, '');
    assert.equal(draft.notes, 'new');
  });

  it('still lets a user with the editPermission write it', async function() {
    const article = await insertArticle();
    await write('patch', `/api/v1/article/${article._id}`, jars.editor, {
      rating: 'changed'
    });
    const draft = await findDraft(apos.article, article._id);
    assert.equal(draft.rating, 'changed');
  });

  it('still shows the field to the contributor, read-only', function() {
    const req = apos.task.getReq({
      role: 'contributor',
      mode: 'draft'
    });
    const schema = apos.article.allowedSchema(req);
    const rating = schema.find(field => field.name === 'rating');
    const notes = schema.find(field => field.name === 'notes');
    assert.equal(rating.readOnly, true);
    assert.ok(!notes.readOnly);
    // The module's own schema is left alone
    assert.ok(!apos.article.schema.find(field => field.name === 'rating').readOnly);
    const editorSchema = apos.article.allowedSchema(apos.task.getReq({
      role: 'editor',
      mode: 'draft'
    }));
    assert.ok(!editorSchema.find(field => field.name === 'rating').readOnly);
  });

  it('does not let an editor make a login-required piece public through autopublish', async function() {
    const adminReq = apos.task.getReq({ mode: 'draft' });
    const bulletin = await apos.bulletin.insert(adminReq, {
      ...apos.bulletin.newInstance(),
      title: 'Bulletin',
      visibility: 'loginRequired',
      marker: 'LOGIN-REQUIRED-MARKER'
    });
    const before = await apos.http.get('/api/v1/bulletin', {});
    assert.ok(!JSON.stringify(before).includes('LOGIN-REQUIRED-MARKER'));

    await write('patch', `/api/v1/bulletin/${bulletin._id}`, jars.editor, {
      title: 'Bulletin Updated',
      visibility: 'public'
    });

    const published = await apos.bulletin.find(apos.task.getReq(), {
      aposDocId: bulletin.aposDocId
    }).toObject();
    assert.equal(published.title, 'Bulletin Updated');
    assert.equal(published.visibility, 'loginRequired');
    const after = await apos.http.get('/api/v1/bulletin', {});
    assert.ok(!JSON.stringify(after).includes('LOGIN-REQUIRED-MARKER'));
  });
});
