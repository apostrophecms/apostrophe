const t = require('../test-lib/test.js');
const assert = require('node:assert/strict');

// The schema choices and external condition routes serve the admin UI. They
// must not invoke a field's dynamic `choices` method or external condition
// methods, or convert the `following` values passed, for a visitor who is
// not logged in, and must respect the field's `viewPermission` for those who
// are.
describe('Schema - choices and external condition route permissions', function() {

  this.timeout(t.timeout);

  let apos;
  const calls = [];

  after(async function() {
    return t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        article: {
          extend: '@apostrophecms/piece-type',
          options: {
            publicApiProjection: {
              title: 1,
              slug: 1
            }
          },
          fields: {
            add: {
              secretCategory: {
                type: 'select',
                label: 'Secret Category',
                choices: 'getSecretCategories',
                viewPermission: {
                  action: 'publish',
                  type: 'article'
                }
              },
              topic: {
                type: 'select',
                label: 'Topic',
                choices: 'getTopics'
              },
              region: {
                type: 'select',
                label: 'Region',
                choices: [
                  {
                    label: 'Europe',
                    value: 'eu'
                  },
                  {
                    label: 'North America',
                    value: 'na'
                  }
                ]
              },
              cities: {
                type: 'select',
                label: 'Cities',
                following: [ 'region' ],
                choices: 'getCities'
              },
              items: {
                type: 'array',
                label: 'Items',
                fields: {
                  add: {
                    value: {
                      type: 'string',
                      label: 'Value',
                      unique: true
                    }
                  }
                }
              },
              choice: {
                type: 'select',
                label: 'Choice',
                following: [ 'items' ],
                choices: 'getItemChoices'
              },
              secretNote: {
                type: 'string',
                label: 'Secret Note',
                if: {
                  'isSecretNoteAvailable()': true
                },
                viewPermission: {
                  action: 'publish',
                  type: 'article'
                }
              },
              topicNote: {
                type: 'string',
                label: 'Topic Note',
                if: {
                  'isTopicNoteAvailable()': true
                }
              }
            }
          },
          methods() {
            return {
              getSecretCategories() {
                calls.push('getSecretCategories');
                return [
                  {
                    label: 'Confidential',
                    value: 'confidential'
                  }
                ];
              },
              getTopics() {
                calls.push('getTopics');
                return [
                  {
                    label: 'Public topic',
                    value: 'public'
                  }
                ];
              },
              getCities(req, data, following) {
                calls.push('getCities');
                return following.region === 'na'
                  ? [ {
                    label: 'Chicago',
                    value: 'chicago'
                  } ]
                  : [];
              },
              isSecretNoteAvailable() {
                calls.push('isSecretNoteAvailable');
                return true;
              },
              isTopicNoteAvailable() {
                calls.push('isTopicNoteAvailable');
                return true;
              },
              getItemChoices(req, data, following) {
                calls.push('getItemChoices');
                return (following.items || []).map(item => ({
                  label: item.value,
                  value: item.value
                }));
              }
            };
          }
        }
      }
    });
    await t.createUser(apos, 'guest', { username: 'choices-guest' });
    await t.createUser(apos, 'contributor', { username: 'choices-contributor' });
    await t.createAdmin(apos, { username: 'choices-admin' });
  });

  beforeEach(function() {
    calls.length = 0;
  });

  function fieldId(name) {
    return apos.modules.article.schema.find(field => field.name === name)._id;
  }

  function choicesUrl(name) {
    return `/api/v1/@apostrophecms/schema/choices?fieldId=${encodeURIComponent(fieldId(name))}`;
  }

  function conditionUrl(name, conditionKey) {
    return `/api/v1/@apostrophecms/schema/evaluate-external-condition?fieldId=${encodeURIComponent(fieldId(name))}&conditionKey=${encodeURIComponent(conditionKey)}`;
  }

  async function anonymousJar() {
    // A prior GET sets the CSRF cookie POST requests need
    const jar = apos.http.jar();
    await apos.http.get('/', { jar });
    return jar;
  }

  async function userJar(username) {
    const jar = await t.loginAs(apos, username);
    await apos.http.get('/', { jar });
    return jar;
  }

  async function assertStatus(promise, status) {
    try {
      await promise;
    } catch (e) {
      assert.equal(e.status, status);
      return;
    }
    throw new Error(`should have failed with status ${status}`);
  }

  it('should refuse a GET from a visitor who is not logged in', async function() {
    await assertStatus(apos.http.get(choicesUrl('secretCategory'), {}), 403);
    await assertStatus(apos.http.get(choicesUrl('topic'), {}), 403);
    assert.deepEqual(calls, []);
  });

  it('should refuse a POST with following values from a visitor who is not logged in', async function() {
    const jar = await anonymousJar();
    await assertStatus(apos.http.post(choicesUrl('cities'), {
      jar,
      body: {
        following: {
          region: 'na'
        }
      }
    }), 403);
    assert.deepEqual(calls, []);
  });

  it('should not convert a following array for a visitor who is not logged in', async function() {
    const jar = await anonymousJar();
    const items = Array.from({ length: 100 }, (_, i) => ({ value: `value-${i}` }));
    const convert = apos.schema.convert;
    let converted = 0;
    apos.schema.convert = function(...args) {
      converted++;
      return convert.apply(this, args);
    };
    try {
      await assertStatus(apos.http.post(choicesUrl('choice'), {
        jar,
        body: {
          following: {
            items
          }
        }
      }), 403);
    } finally {
      apos.schema.convert = convert;
    }
    assert.equal(converted, 0);
    assert.deepEqual(calls, []);
  });

  it('should answer a logged in guest for a field without a viewPermission', async function() {
    const jar = await userJar('choices-guest');
    const res = await apos.http.get(choicesUrl('topic'), { jar });
    assert.deepEqual(res.choices, [
      {
        label: 'Public topic',
        value: 'public'
      }
    ]);
  });

  it('should answer a logged in contributor, following values included', async function() {
    const jar = await userJar('choices-contributor');
    const res = await apos.http.post(choicesUrl('cities'), {
      jar,
      body: {
        following: {
          region: 'na'
        }
      }
    });
    assert.deepEqual(res.choices, [
      {
        label: 'Chicago',
        value: 'chicago'
      }
    ]);
  });

  it('should refuse a logged in user the field\'s viewPermission does not allow', async function() {
    const jar = await userJar('choices-contributor');
    await assertStatus(apos.http.get(choicesUrl('secretCategory'), { jar }), 403);
    assert.deepEqual(calls, []);
  });

  it('should answer a logged in user the field\'s viewPermission allows', async function() {
    const jar = await userJar('choices-admin');
    const res = await apos.http.get(choicesUrl('secretCategory'), { jar });
    assert.deepEqual(res.choices, [
      {
        label: 'Confidential',
        value: 'confidential'
      }
    ]);
  });

  it('should refuse an external condition to a visitor who is not logged in', async function() {
    await assertStatus(apos.http.get(conditionUrl('topicNote', 'isTopicNoteAvailable()'), {}), 403);
    await assertStatus(apos.http.get(conditionUrl('secretNote', 'isSecretNoteAvailable()'), {}), 403);
    assert.deepEqual(calls, []);
  });

  it('should evaluate an external condition for a logged in guest on a field without a viewPermission', async function() {
    const jar = await userJar('choices-guest');
    const res = await apos.http.get(conditionUrl('topicNote', 'isTopicNoteAvailable()'), { jar });
    assert.equal(res.result, true);
  });

  it('should refuse an external condition to a logged in user the field\'s viewPermission does not allow', async function() {
    const jar = await userJar('choices-contributor');
    await assertStatus(apos.http.get(conditionUrl('secretNote', 'isSecretNoteAvailable()'), { jar }), 403);
    assert.deepEqual(calls, []);
  });

  it('should evaluate an external condition for a logged in user the field\'s viewPermission allows', async function() {
    const jar = await userJar('choices-admin');
    const res = await apos.http.get(conditionUrl('secretNote', 'isSecretNoteAvailable()'), { jar });
    assert.equal(res.result, true);
  });

});
