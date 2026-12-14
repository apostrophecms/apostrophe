const assert = require('assert').strict;
const t = require('../test-lib/test.js');

// The assistant is off by default: unless it is enabled it is not
// instantiated at all, and unless the AI engine is active too, it adds no
// routes, no halo and no browser data, and creates no collections. Its
// options are checked at startup.

const COLLECTIONS = [ 'aposChats', 'aposChatRequests' ];

describe('Assistant: module and options', function () {
  this.timeout(t.timeout);

  afterEach(function () {
    delete process.env.APOS_AI_MOCK;
  });

  it('is not instantiated when not enabled', async function () {
    process.env.APOS_AI_MOCK = '1';
    await withApos({}, async (apos) => {
      assert.equal(apos.aposAssistant, undefined);
      assert.equal(apos.modules['@apostrophecms/assistant'], undefined);
      assert(apos.disabledModules.has('@apostrophecms/assistant'));
      await assertAbsent(apos);
      assert.equal(apos.ai.getTool('read_screen'), undefined);
      assert.equal(apos.ai.getTool('t_show'), undefined);
    }, { modules: browserToolModule('keeps') });
  });

  it('keeps its strings out of the browser unless enabled', async function () {
    await withApos({}, async (apos) => {
      assert(!Object.hasOwn(apos.i18n.getBrowserBundles('en'), 'aposAssistant'));
    });
    await withApos({ enabled: true }, async (apos) => {
      assert.equal(
        apos.i18n.getBrowserBundles('en').aposAssistant.assistantRetry,
        'Retry'
      );
    });
  });

  it('adds nothing when enabled with no active AI engine, and warns the developer', async function () {
    const warnings = [];
    await withApos({ enabled: true }, async (apos) => {
      assert.equal(apos.ai.active, false);
      assert.equal(apos.aposAssistant.active, false);
      await assertAbsent(apos);
    }, { modules: warnSpyModule(warnings) });
    assert.deepEqual(warnings, [ 'assistant-ai-inactive' ]);
  });

  it('is active when enabled with an active AI engine', async function () {
    process.env.APOS_AI_MOCK = '1';
    const warnings = [];
    await withApos({ enabled: true }, async (apos) => {
      assert.deepEqual(warnings, []);
      assert.equal(apos.aposAssistant.active, true);
      const jar = await login(apos);
      const { chats } = await apos.http.get('/api/v1/@apostrophecms/assistant/chat', { jar });
      assert.deepEqual(chats, []);
      const names = await getCollectionNames(apos);
      for (const name of COLLECTIONS) {
        assert(names.includes(name), name);
      }
    }, { modules: warnSpyModule(warnings) });
  });

  it('shows the halo and sends its browser data to editors only once active', async function () {
    process.env.APOS_AI_MOCK = '1';
    await withApos({ enabled: true }, async (apos) => {
      const triggers = apos.modal.triggers.filter(trigger => trigger.name === 'assistant');
      assert.equal(triggers.length, 1);
      assert.equal(triggers[0].componentName, 'AposAssistant');
      const data = await apos.template.getBodyData(apos.task.getReq());
      assert(data.modules['@apostrophecms/modal'].triggers
        .some(trigger => trigger.name === 'assistant'));
      assert.deepEqual(data.modules['@apostrophecms/assistant'], {
        action: '/api/v1/@apostrophecms/assistant',
        // One locale: no Localize in widget menus
        widgetOperations: {},
        usageDisplay: 'tokens',
        modelDisplay: false,
        stepDisplay: 'summary',
        screenWait: 15000,
        // With no provider routed, every kind of file
        attachments: {
          canUpload: true,
          maxBytes: 8 * 1024 * 1024,
          maxTextBytes: 2 * 1024 * 1024,
          textExtensions: [ 'css', 'json', 'tokens', 'md', 'markdown' ],
          maxCount: 4,
          extensions: [
            'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'heic', 'heif', 'svg', 'pdf',
            'html', 'htm', 'css', 'json', 'tokens', 'md', 'markdown'
          ],
          unreadable: {}
        },
        alias: 'aposAssistant'
      });
      // Using it takes the right to view drafts, which a guest lacks
      const guest = await apos.template.getBodyData(apos.task.getReq({
        user: {
          _id: 'guest',
          role: 'guest'
        }
      }));
      assert(!guest.modules['@apostrophecms/modal'].triggers
        .some(trigger => trigger.name === 'assistant'));
      assert.equal(guest.modules['@apostrophecms/assistant'], undefined);
      await t.createUser(apos, 'guest');
      await assert.rejects(
        apos.http.get('/api/v1/@apostrophecms/assistant/chat', {
          jar: await t.loginAs(apos, 'guest')
        }),
        { status: 403 }
      );
      const anonymous = await apos.template.getBodyData(apos.task.getAnonReq());
      assert.equal(anonymous.modules['@apostrophecms/modal'], undefined);
      assert.equal(anonymous.modules['@apostrophecms/assistant'], undefined);
      // The login page is in the `apos` scene without a user
      const loginReq = apos.task.getAnonReq();
      loginReq.scene = 'apos';
      const login = await apos.template.getBodyData(loginReq);
      assert.deepEqual(login.modules['@apostrophecms/modal'].triggers, []);
      assert.equal(login.modules['@apostrophecms/assistant'], undefined);
    });
  });

  it('leaves the vendor and model out of the requests it sends unless modelDisplay is set', async function () {
    process.env.APOS_AI_MOCK = '1';
    const request = {
      _id: 'r1',
      provider: 'fake',
      model: 'fake-large',
      messages: []
    };
    await withApos({ enabled: true }, (apos) => {
      const rendered = apos.aposAssistant.renderRequest(request);
      assert.equal(rendered._id, 'r1');
      assert.equal('provider' in rendered, false);
      assert.equal('model' in rendered, false);
    });
    await withApos({
      enabled: true,
      modelDisplay: true
    }, (apos) => {
      const rendered = apos.aposAssistant.renderRequest(request);
      assert.equal(rendered.provider, 'fake');
      assert.equal(rendered.model, 'fake-large');
    });
  });

  it('sends a request as the thread shows it: the reply and steps, never the transcript', async function () {
    process.env.APOS_AI_MOCK = '1';
    const request = {
      _id: 'r1',
      ownerId: 'u1',
      schemaVersion: 1,
      chatId: 'c1',
      message: 'Hello',
      status: 'completed',
      screen: { url: '/' },
      screenChanged: true,
      prior: 2,
      jobId: 'j1',
      replyMentions: [],
      messages: [
        {
          role: 'user',
          content: [ {
            type: 'text',
            text: 'Hello'
          } ]
        },
        {
          role: 'assistant',
          content: [
            {
              type: 'text',
              text: 'Let me look.'
            },
            {
              type: 'toolCall',
              id: 'call-1',
              name: 'list_types',
              input: { all: true }
            }
          ]
        },
        {
          role: 'tool',
          content: [ {
            type: 'toolResult',
            toolCallId: 'call-1',
            output: { types: [ 'page' ] }
          } ]
        },
        {
          role: 'assistant',
          content: [ {
            type: 'text',
            text: 'There are **pages**.'
          } ]
        }
      ]
    };
    await withApos({ enabled: true }, async (apos) => {
      const req = apos.task.getReq();
      const rendered = apos.aposAssistant.renderRequest(request);
      for (const name of [ 'messages', 'screen', 'screenChanged', 'prior', 'jobId',
        'replyMentions', 'ownerId', 'schemaVersion' ]) {
        assert.equal(name in rendered, false, name);
      }
      assert.equal(rendered.message, 'Hello');
      assert(rendered.reply.includes('<strong>pages</strong>'));
      assert(!rendered.reply.includes('Let me look'));
      // Listing the types names nothing: the step has nothing to list
      assert.deepEqual(rendered.steps, [ {
        id: 'call-1',
        name: 'list_types',
        label: 'apostrophe:aiToolListTypes',
        listed: false
      } ]);
      assert.deepEqual(await apos.aposAssistant.renderStep(req, request, 'call-1'), {
        summary: [],
        more: 0,
        failed: false,
        input: JSON.stringify({ all: true }, null, 2),
        output: JSON.stringify({ types: [ 'page' ] }, null, 2),
        error: null
      });
      assert.equal(await apos.aposAssistant.renderStep(req, request, 'call-2'), null);
      assert.equal(apos.aposAssistant.renderRequest({ messages: [] }).reply, null);
    });
  });

  it('sums up each step as its tool tells what happened: titles, types, words and actions', async function () {
    process.env.APOS_AI_MOCK = '1';
    await withApos({ enabled: true }, async (apos) => {
      const req = apos.task.getReq({ mode: 'draft' });
      const pricing = await apos.modules.article.insert(req, { title: 'Pricing' });
      const many = Array.from({ length: 23 }, (value, i) => ({
        _id: `doc${i}:en:draft`,
        title: `Document ${i}`,
        locale: 'en'
      }));
      const steps = [
        // A read that failed: the title is read from the document
        [ 'get_document', { _id: pricing.aposDocId }, { error: 'too large' } ],
        // A write: its documents, each once, with their locales
        [
          'update_document',
          { targets: [ { _id: pricing._id } ] },
          {
            output: {
              written: [
                {
                  _id: pricing._id,
                  title: 'Pricing',
                  locale: 'en'
                },
                {
                  _id: 'about:fr:draft',
                  title: 'À propos',
                  locale: 'fr'
                },
                {
                  _id: pricing._id,
                  title: 'Pricing',
                  locale: 'en'
                }
              ]
            }
          }
        ],
        [ 'get_schema', { types: [ 'article' ] }, { output: { schema: '' } } ],
        [
          'search_content',
          {
            query: 'prices',
            type: 'article'
          },
          { output: { results: [] } }
        ],
        // A document nobody can find is left out
        [ 'find_references', { _id: 'missing' }, { error: 'No document' } ],
        [ 'update_document', { targets: [] }, { output: { written: many } } ],
        // Arguments the tool refused make no list
        [ 'ask_editor', { questions: 'Which?' }, { error: 'invalid arguments' } ],
        // A tool without a summary shows none
        [ 'list_types', {}, { output: { pages: [] } } ],
        [
          'create_piece',
          {
            type: 'article',
            title: 'Offers'
          },
          {
            output: {
              written: [ {
                _id: 'offers:en:draft',
                title: 'Offers',
                locale: 'en'
              } ]
            }
          }
        ]
      ];
      const request = {
        messages: [
          {
            role: 'assistant',
            content: steps.map(([ name, input ], i) => ({
              type: 'toolCall',
              id: `call-${i}`,
              name,
              input
            }))
          },
          {
            role: 'tool',
            content: steps.map(([ , , result ], i) => ({
              type: 'toolResult',
              toolCallId: `call-${i}`,
              ...result
            }))
          }
        ]
      };
      // The fields the panel words a sentence from
      const read = async (i) => {
        const {
          summary, more, failed
        } = await apos.aposAssistant.renderStep(req, request, `call-${i}`);
        return {
          summary: summary.map(item => Object.fromEntries(Object.entries(item)
            .filter(([ key, value ]) => (value !== null) && (key !== 'localeLabel') &&
              ((key !== 'reason') && (key !== 'count'))))),
          more,
          failed
        };
      };
      // Failed: the document asked for, its title read, no action
      assert.deepEqual(await read(0), {
        summary: [ {
          kind: 'document',
          title: 'Pricing',
          locale: 'en'
        } ],
        more: 0,
        failed: true
      });
      // Each document written once, in its locale
      assert.deepEqual((await read(1)).summary, [
        {
          kind: 'document',
          title: 'Pricing',
          action: 'edited',
          locale: 'en'
        },
        {
          kind: 'document',
          title: 'À propos',
          action: 'edited',
          locale: 'fr'
        }
      ]);
      assert.deepEqual((await read(2)).summary, [ {
        kind: 'type',
        type: 'Article',
        action: 'readFields'
      } ]);
      // Text: an i18n key the tool chose, its title and type's label with it
      assert.deepEqual((await read(3)).summary, [ {
        kind: 'text',
        text: 'apostrophe:aiStepSearchedIn',
        title: 'prices',
        type: 'Article'
      } ]);
      // A document nobody can find is left out
      assert.deepEqual(await read(4), {
        summary: [],
        more: 0,
        failed: true
      });
      // Arguments the tool refused make no summary
      assert.deepEqual(await read(6), {
        summary: [],
        more: 0,
        failed: true
      });
      assert.deepEqual((await read(7)).summary, []);
      assert.deepEqual((await read(8)).summary, [ {
        kind: 'document',
        title: 'Offers',
        action: 'created',
        locale: 'en'
      } ]);
      // A step has a summary to show when it tells one, or failed
      assert.deepEqual(apos.aposAssistant.renderRequest(request).steps
        .map(step => step.listed),
      [ true, true, true, true, true, true, true, false, true ]);
      const long = await read(5);
      assert.equal(long.summary.length, 20);
      assert.equal(long.summary[19].title, 'Document 19');
      assert.equal(long.more, 3);
    }, {
      modules: {
        article: {
          extend: '@apostrophecms/piece-type',
          options: {
            label: 'Article'
          }
        }
      }
    });
  });

  it('refuses an effort option naming no effort level', async function () {
    process.env.APOS_AI_MOCK = '1';
    // Startup runs the check
    await assert.rejects(
      withApos({
        enabled: true,
        effort: 'nope'
      }, () => {}, { provider: true }),
      /effort option names the effort level "nope"/
    );
    // One startup with the engine's effort levels, each option checked against it
    await withApos({ enabled: true }, (apos) => {
      const assistant = apos.aposAssistant;
      const defaults = assistant.options;
      try {
        for (const name of [ 'effort', 'titleEffort', 'delegationEffort', 'summaryEffort' ]) {
          assistant.options = {
            ...defaults,
            [name]: 'nope'
          };
          assert.throws(
            () => assistant.validateEffortOptions(),
            new RegExp(`${name} option names the effort level "nope"`)
          );
        }
      } finally {
        assistant.options = defaults;
      }
    }, { provider: true });
  });

  it('accepts the configured effort levels and titleEffort "none"', async function () {
    process.env.APOS_AI_MOCK = '1';
    await withApos({
      enabled: true,
      effort: 'high',
      titleEffort: 'none',
      delegationEffort: 'medium',
      summaryEffort: 'low'
    }, (apos) => {
      assert.equal(apos.aposAssistant.active, true);
    }, { provider: true });
  });

  it('refuses options of the wrong shape', async function () {
    const cases = [
      [ { modelDisplay: 1 }, /modelDisplay option must be a boolean/ ],
      [ { maxSteps: 0 }, /maxSteps option must be a positive integer/ ],
      [ { screenWait: 1.5 }, /screenWait option must be a positive integer/ ],
      [ { attachmentMaxBytes: 0 }, /attachmentMaxBytes option must be a positive integer/ ],
      [ { attachmentMaxTextBytes: -1 }, /attachmentMaxTextBytes option must be a positive integer/ ],
      [ { attachmentMaxCount: 'four' }, /attachmentMaxCount option must be a positive integer/ ],
      [ { usageDisplay: 'cost' }, /usageDisplay option must be one of: tokens, none/ ],
      [ { stepDisplay: 'json' }, /stepDisplay option must be one of: summary, data, all/ ],
      [ { titleEffort: '' }, /titleEffort option must be the name of an effort level/ ],
      [ { contextLimit: 0 }, /contextLimit option must be a positive integer/ ],
      [
        { contextLimit: 26000 },
        /contextLimit option times contextThreshold percent must be at least 20000 tokens/
      ],
      [
        {
          contextThreshold: 10,
          contextLimit: 100000
        },
        /contextLimit option times contextThreshold percent must be at least 20000 tokens/
      ],
      [ { contextThreshold: 9 }, /contextThreshold option must be a whole number from 10 to 90/ ],
      [ { contextThreshold: 91 }, /contextThreshold option must be a whole number from 10 to 90/ ],
      [ { contextThreshold: 75.5 }, /contextThreshold option must be a whole number from 10 to 90/ ]
    ];
    // One startup on the defaults, each case checked against it
    await withApos({ enabled: true }, (apos) => {
      const assistant = apos.aposAssistant;
      const defaults = assistant.options;
      try {
        for (const [ options, pattern ] of cases) {
          assistant.options = {
            ...defaults,
            ...options
          };
          assert.throws(() => assistant.validateOptions(), pattern);
        }
      } finally {
        assistant.options = defaults;
      }
    });
  });

  it('refuses a browser tool with no screen effect at startup', async function () {
    await assert.rejects(
      withApos({ enabled: true }, () => {}, { modules: browserToolModule('moves') }),
      /The browser tool "t_show" needs a screenEffect: keeps or changes/
    );
  });

  it('refuses a browser tool whose hidden answer says nothing of "executed"', async function () {
    await assert.rejects(
      withApos({ enabled: true }, () => {}, {
        modules: browserToolModule('keeps', { whenHidden: { reason: 'hidden' } })
      }),
      /The browser tool "t_show" answers "executed" when its browser tab is hidden/
    );
  });
});

// A module adding a browser tool with this screen effect
function browserToolModule(screenEffect, extra = {}) {
  return {
    'assistant-test-tools': {
      init(self) {
        // The assistant does not exist when it is not enabled
        self.apos.aposAssistant?.addBrowserTool({
          name: 't_show',
          description: 'Shows things.',
          screenEffect,
          input: {
            type: 'object',
            properties: {}
          },
          ...extra
        });
      }
    }
  };
}

// A startup failure throws instead of exiting. The instance is captured for
// cleanup by the AI engine's init, which runs before the assistant's
// Records the assistant's developer warnings, passing the rest on
function warnSpyModule(warnings) {
  return {
    'warn-spy': {
      init(self) {
        const warnDevOnce = self.apos.util.warnDevOnce;
        self.apos.util.warnDevOnce = (name, ...args) => {
          if (name.startsWith('assistant-')) {
            warnings.push(name);
            return;
          }
          return warnDevOnce(name, ...args);
        };
      }
    }
  };
}

async function withApos(options, fn, { provider = false, modules = {} } = {}) {
  let apos;
  try {
    await t.create({
      root: module,
      exit: 'throw',
      modules: {
        '@apostrophecms/ai': {
          ...(provider && {
            options: {
              providers: { fake: {} }
            }
          }),
          init(self) {
            apos = self.apos;
            if (provider) {
              self.apos.ai.addAdapter(fakeAdapter());
            }
          }
        },
        '@apostrophecms/assistant': assistantConfig(options),
        ...modules
      }
    });
    await fn(apos);
  } finally {
    await t.destroy(apos);
  }
}

// `enabled` is a top level property, everything else is an option
function assistantConfig({ enabled, ...options }) {
  return {
    ...((enabled !== undefined) && { enabled }),
    options
  };
}

async function assertAbsent(apos) {
  const jar = await login(apos);
  await assert.rejects(
    apos.http.get('/api/v1/@apostrophecms/assistant/chat', { jar }),
    { status: 404 }
  );
  assert.equal(apos.aposAssistant?.chats, undefined);
  assert(!apos.modal.triggers.some(trigger => trigger.name === 'assistant'));
  const data = await apos.template.getBodyData(apos.task.getReq());
  assert.equal(data.modules['@apostrophecms/assistant'], undefined);
  const names = await getCollectionNames(apos);
  for (const name of COLLECTIONS) {
    assert(!names.includes(name), name);
  }
}

async function login(apos) {
  await t.createAdmin(apos, { username: 'editor' });
  return t.loginAs(apos, 'editor');
}

async function getCollectionNames(apos) {
  const collections = await apos.db.listCollections().toArray();
  return collections.map(collection => collection.name);
}

function fakeAdapter() {
  return {
    name: 'fake',
    label: 'Fake',
    capabilities: {
      text: true,
      tools: true,
      structured: true
    },
    effort: {
      low: { model: 'fake-small' },
      medium: { model: 'fake-medium' },
      high: { model: 'fake-large' }
    },
    models: {},
    validate() {},
    async chat() {
      throw new Error('never called under APOS_AI_MOCK');
    }
  };
}
