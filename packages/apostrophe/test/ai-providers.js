const http = require('http');
const t = require('../test-lib/test.js');
const assert = require('assert/strict');

// The provider ecosystem story, end to end: a free-named provider entry
// over the openai-compatible adapter runs against any host speaking the Chat
// Completions dialect — here a real local HTTP server standing in for
// Groq, Ollama, vLLM or an internal gateway — with zero adapter code.
// Unlike the adapter suites, nothing is stubbed: the request travels
// the real transport.
describe('AI: named providers and baseUrl', function() {
  this.timeout(t.timeout);

  let apos;
  let server;
  let baseUrl;
  // The requests the stub host captured, one per adapter call
  let hits;
  // How many upcoming requests the stub host answers with a 503
  let failures = 0;
  let savedOpenaiKey;
  let savedAnthropicKey;

  before(async function() {
    // Anthropic's default envKey variable would override the fixture key
    // below; keep the suite hermetic and restore at the end. OpenAI's key
    // belongs to the openai adapter: no openai-compatible entry sends it
    savedOpenaiKey = process.env.APOS_OPENAI_KEY;
    savedAnthropicKey = process.env.APOS_ANTHROPIC_KEY;
    process.env.APOS_OPENAI_KEY = 'sk-openai-env';
    delete process.env.APOS_ANTHROPIC_KEY;

    // A minimal host speaking the Chat Completions dialect, echoing
    // the requested model like a real vendor would
    hits = [];
    server = http.createServer((request, response) => {
      let raw = '';
      request.on('data', (chunk) => {
        raw += chunk;
      });
      request.on('end', () => {
        const body = JSON.parse(raw);
        hits.push({
          method: request.method,
          url: request.url,
          headers: request.headers,
          body
        });
        response.setHeader('content-type', 'application/json');
        if (failures > 0) {
          failures--;
          response.statusCode = 503;
          response.end(JSON.stringify({ error: { message: 'overloaded' } }));
          return;
        }
        response.end(JSON.stringify({
          id: 'chatcmpl-1',
          object: 'chat.completion',
          model: body.model,
          choices: [ {
            index: 0,
            message: {
              role: 'assistant',
              content: 'a llama haiku',
              refusal: null
            },
            finish_reason: 'stop'
          } ],
          usage: {
            prompt_tokens: 12,
            completion_tokens: 7
          }
        }));
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/v1`;

    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/ai': {
          options: {
            provider: 'groq',
            providers: {
              // The named-provider recipe: the entry describes the
              // actual service, the adapter supplies the dialect
              groq: {
                adapter: 'openai-compatible',
                baseUrl,
                apiKey: 'gsk-test',
                models: {
                  'llama-3.1-8b-instant': {
                    label: 'Llama 3.1 8B Instant',
                    contextWindow: 131072,
                    maxOutputTokens: 8192,
                    reasoning: [ 'none', 'low' ]
                  },
                  'llama-3.3-70b-versatile': {
                    contextWindow: 131072,
                    maxOutputTokens: 32768
                  }
                },
                effort: {
                  low: { model: 'llama-3.1-8b-instant' },
                  medium: { model: 'llama-3.3-70b-versatile' },
                  high: { model: 'llama-3.3-70b-versatile' }
                },
                capabilities: { image: false }
              },
              anthropic: { apiKey: 'sk-test' }
            }
          }
        }
      }
    });
  });

  after(async function() {
    if (savedOpenaiKey === undefined) {
      delete process.env.APOS_OPENAI_KEY;
    } else {
      process.env.APOS_OPENAI_KEY = savedOpenaiKey;
    }
    if (savedAnthropicKey !== undefined) {
      process.env.APOS_ANTHROPIC_KEY = savedAnthropicKey;
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (apos) {
      return t.destroy(apos);
    }
  });

  beforeEach(function() {
    hits.length = 0;
  });

  it('activates the free-named entry over the openai-compatible adapter', function() {
    assert.equal(apos.ai.active, true);
    assert.equal(apos.ai.providers.groq.adapterName, 'openai-compatible');
    assert.equal(apos.ai.providers.groq.adapter.apiKey, 'gsk-test');
  });

  it('resolves modelInfo from the entry\'s effort rows and models', function() {
    const info = apos.ai.modelInfo();
    assert.equal(info.provider, 'groq');
    assert.equal(info.model, 'llama-3.3-70b-versatile');
    assert.equal(info.contextWindow, 131072);
    assert.equal(info.maxOutputTokens, 32768);
    const low = apos.ai.modelInfo({ effort: 'low' });
    assert.equal(low.model, 'llama-3.1-8b-instant');
    assert.equal(low.maxOutputTokens, 8192);
  });

  it('overrides the adapter\'s capabilities with the entry\'s', function() {
    assert.equal(apos.ai.providers.groq.capabilities.image, false);
    assert.equal(apos.ai.providers.groq.capabilities.text, true);
    assert.equal(apos.ai.modelInfo().capabilities.image, false);
  });

  it('throws the clear capability error, never a silent degrade', function() {
    const throwsCapability = (provider, capability) => {
      assert.throws(() => apos.ai.checkCapability(provider, capability), (e) => {
        assert.equal(e.name, 'invalid');
        assert.match(
          e.message,
          new RegExp(`"${provider}" does not declare the "${capability}"`)
        );
        return true;
      });
    };
    // The entry's own override, and anthropic's native declaration
    throwsCapability('groq', 'image');
    throwsCapability('anthropic', 'image');
    apos.ai.checkCapability('groq', 'text');
    apos.ai.checkCapability('anthropic', 'text');
  });

  describe('modelCatalog', function() {
    it('reports the effort table with its default level', function() {
      const catalog = apos.ai.modelCatalog();
      assert.equal(catalog.effort.default, 'medium');
      assert.deepEqual(catalog.effort.levels.low, {
        provider: 'groq',
        model: 'llama-3.1-8b-instant'
      });
      assert.deepEqual(catalog.effort.levels.medium, {
        provider: 'groq',
        model: 'llama-3.3-70b-versatile'
      });
    });

    it('reports each provider with its adapter label and merged models', function() {
      const catalog = apos.ai.modelCatalog();
      assert.deepEqual(
        Object.keys(catalog.providers).sort(),
        [ 'anthropic', 'groq' ]
      );
      assert.equal(catalog.providers.groq.label, 'OpenAI Completions');
      assert.equal(catalog.providers.groq.capabilities.image, false);
      // The entry's own declarations, label and reasoning included
      assert.deepEqual(catalog.providers.groq.models['llama-3.1-8b-instant'], {
        label: 'Llama 3.1 8B Instant',
        contextWindow: 131072,
        maxOutputTokens: 8192,
        reasoning: [ 'none', 'low' ]
      });
      // A model declaring no reasoning simply carries none
      assert.equal(
        catalog.providers.groq.models['llama-3.3-70b-versatile'].reasoning,
        undefined
      );
    });

    it('lists only an aliased entry\'s own models', function() {
      const { models } = apos.ai.modelCatalog().providers.groq;
      assert.deepEqual(Object.keys(models), [
        'llama-3.1-8b-instant', 'llama-3.3-70b-versatile'
      ]);
    });

    it('reports the anthropic adapter\'s own declarations', function() {
      const { models } = apos.ai.modelCatalog().providers.anthropic;
      assert.equal(models['claude-sonnet-5-5'].label, 'Sonnet 5.5');
      assert.deepEqual(
        models['claude-sonnet-5-5'].reasoning,
        [ 'low', 'medium', 'high', 'xhigh', 'max' ]
      );
      assert.deepEqual(
        models['claude-haiku-5-5'].reasoning,
        [ 'low', 'medium', 'high', 'xhigh', 'max' ]
      );
    });

    it('returns copies, never the registry', function() {
      const catalog = apos.ai.modelCatalog();
      catalog.effort.levels.low.model = 'clobbered';
      delete catalog.effort.levels.medium;
      catalog.providers.groq.label = 'clobbered';
      catalog.providers.groq.models['llama-3.1-8b-instant'].reasoning
        .push('clobbered');
      catalog.providers.groq.capabilities.text = false;
      const fresh = apos.ai.modelCatalog();
      assert.equal(fresh.effort.levels.low.model, 'llama-3.1-8b-instant');
      assert.deepEqual(fresh.effort.levels.medium, {
        provider: 'groq',
        model: 'llama-3.3-70b-versatile'
      });
      assert.equal(fresh.providers.groq.label, 'OpenAI Completions');
      assert.deepEqual(
        fresh.providers.groq.models['llama-3.1-8b-instant'].reasoning,
        [ 'none', 'low' ]
      );
      assert.equal(fresh.providers.groq.capabilities.text, true);
    });
  });

  describe('the wire, for real', function() {
    it('generates through the stub host with zero adapter code', async function() {
      const result = await apos.ai.generate(
        apos.task.getReq(),
        'write a haiku about llamas',
        { effort: 'low' }
      );
      assert.equal(result.text, 'a llama haiku');
      assert.equal(result.provider, 'groq');
      assert.equal(result.model, 'llama-3.1-8b-instant');
      assert.equal(result.finishReason, 'stop');
      assert.deepEqual(result.usage, {
        inputTokens: 12,
        outputTokens: 7
      });

      const [ hit ] = hits;
      assert.equal(hit.method, 'POST');
      assert.equal(hit.url, '/v1/chat/completions');
      assert.equal(hit.headers.authorization, 'Bearer gsk-test');
      assert.match(hit.headers['content-type'], /application\/json/);
      // The entry's model metadata sized the request
      assert.deepEqual(hit.body, {
        model: 'llama-3.1-8b-instant',
        messages: [ {
          role: 'user',
          content: 'write a haiku about llamas'
        } ],
        max_completion_tokens: 8192
      });
    });

    it('routes a per-call override by the free provider name', async function() {
      const result = await apos.ai.generate(apos.task.getReq(), 'p', {
        provider: 'groq',
        model: 'llama-3.3-70b-versatile'
      });
      assert.equal(result.model, 'llama-3.3-70b-versatile');
      const [ hit ] = hits;
      assert.equal(hit.body.model, 'llama-3.3-70b-versatile');
      assert.equal(hit.body.max_completion_tokens, 32768);
    });

    it('passes a reasoning value outside the declaration through untouched', async function() {
      // The declared list is catalog information, not a gate: the
      // adapter and the service keep their own rejections
      await apos.ai.generate(apos.task.getReq(), 'p', {
        effort: 'low',
        reasoning: 'undeclared'
      });
      const [ hit ] = hits;
      assert.equal(hit.body.reasoning_effort, 'undeclared');
    });
  });

  describe('a native entry through a gateway baseUrl', function() {
    before(async function() {
      await t.destroy(apos);
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/ai': {
            options: {
              providers: {
                // Same service, different door: only the endpoint moves
                'openai-compatible': {
                  apiKey: 'sk-test',
                  baseUrl
                }
              }
            }
          }
        }
      });
    });

    it('keeps the native defaults: effort table and model metadata', function() {
      const info = apos.ai.modelInfo();
      assert.equal(info.provider, 'openai-compatible');
      assert.equal(info.model, 'gpt-6.1-sol');
      assert.equal(info.contextWindow, 1050000);
      assert.equal(info.maxOutputTokens, 128000);
      assert.equal(info.capabilities.image, true);
    });

    it('sends the native-routed call through the gateway door', async function() {
      const result = await apos.ai.generate(apos.task.getReq(), 'p');
      assert.equal(result.provider, 'openai-compatible');
      assert.equal(result.model, 'gpt-6.1-sol');
      const [ hit ] = hits;
      assert.equal(hit.url, '/v1/chat/completions');
      assert.equal(hit.headers.authorization, 'Bearer sk-test');
      assert.equal(hit.body.model, 'gpt-6.1-sol');
      assert.equal(hit.body.max_completion_tokens, 128000);
    });
  });

  // Short-lived credentials such as Amazon Bedrock tokens minted from
  // the AWS credential chain: the entry's key is a function, called
  // for every request
  describe('an apiKey function', function() {
    let minted;
    // What the key function does on its next call
    let mint;
    let failuresLogged;
    const keyEnv = 'APOS_TEST_MINTED_KEY';

    before(async function() {
      delete process.env[keyEnv];
      minted = 0;
      await t.destroy(apos);
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/ai': {
            options: {
              providers: {
                minted: {
                  adapter: 'openai-compatible',
                  baseUrl,
                  envKey: keyEnv,
                  apiKey: async () => mint(),
                  models: {
                    'llama-3.1-8b-instant': { maxOutputTokens: 8192 }
                  },
                  effort: {
                    medium: { model: 'llama-3.1-8b-instant' }
                  },
                  capabilities: { image: false }
                }
              }
            }
          }
        }
      });
      // Retries need not wait or log
      apos.ai.pause = async () => {};
      apos.ai.logWarn = () => {};
      apos.ai.logError = (req, type, message, data) => {
        failuresLogged.push({
          type,
          message,
          data
        });
      };
    });

    after(function() {
      delete process.env[keyEnv];
    });

    beforeEach(function() {
      minted = 0;
      failures = 0;
      failuresLogged = [];
      mint = () => `token-${++minted}`;
    });

    it('sends a freshly resolved key with each request', async function() {
      await apos.ai.generate(apos.task.getReq(), 'p');
      await apos.ai.generate(apos.task.getReq(), 'p');
      assert.deepEqual(
        hits.map(hit => hit.headers.authorization),
        [ 'Bearer token-1', 'Bearer token-2' ]
      );
    });

    it('resolves the key again for a retried request', async function() {
      failures = 1;
      const result = await apos.ai.generate(apos.task.getReq(), 'p');
      assert.equal(result.text, 'a llama haiku');
      assert.deepEqual(
        hits.map(hit => hit.headers.authorization),
        [ 'Bearer token-1', 'Bearer token-2' ]
      );
    });

    it('fails as forbidden without a retry when the function throws', async function() {
      mint = () => {
        minted++;
        throw new Error('no credentials in the chain');
      };
      await assert.rejects(apos.ai.generate(apos.task.getReq(), 'p'), (e) => {
        assert.equal(e.name, 'forbidden');
        assert.equal(
          e.message,
          'the "apiKey" function of the "minted" provider failed: no credentials in the chain'
        );
        return true;
      });
      assert.equal(minted, 1);
      assert.equal(hits.length, 0);
      assert.equal(failuresLogged.length, 1);
      assert.equal(failuresLogged[0].type, 'failure');
      assert.equal(failuresLogged[0].data.code, 'forbidden');
      assert.equal(failuresLogged[0].data.action, 'stop');
    });

    it('fails as forbidden without a retry on a key that is not a string', async function() {
      for (const key of [ undefined, '', 42 ]) {
        minted = 0;
        mint = () => {
          minted++;
          return key;
        };
        await assert.rejects(apos.ai.generate(apos.task.getReq(), 'p'), (e) => {
          assert.equal(e.name, 'forbidden');
          assert.equal(e.message, 'the "apiKey" function of the "minted" provider returned no key');
          return true;
        });
        assert.equal(minted, 1);
      }
      assert.equal(hits.length, 0);
    });

    it('lets a key from the environment win over the function', async function() {
      await t.destroy(apos);
      process.env[keyEnv] = 'env-key';
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/ai': {
            options: {
              providers: {
                minted: {
                  adapter: 'openai-compatible',
                  baseUrl,
                  envKey: keyEnv,
                  apiKey: async () => mint(),
                  models: {
                    'llama-3.1-8b-instant': { maxOutputTokens: 8192 }
                  },
                  effort: {
                    medium: { model: 'llama-3.1-8b-instant' }
                  },
                  capabilities: { image: false }
                }
              }
            }
          }
        }
      });
      await apos.ai.generate(apos.task.getReq(), 'p');
      assert.equal(minted, 0);
      assert.equal(hits[0].headers.authorization, 'Bearer env-key');
    });
  });

  describe('the openai-compatible entry\'s key', function() {
    it('fails the boot when the entry names no key', async function() {
      await t.destroy(apos);
      apos = null;
      let captured;
      try {
        await assert.rejects(t.create({
          root: module,
          exit: 'throw',
          modules: {
            capture: {
              init(self) {
                captured = self.apos;
              }
            },
            '@apostrophecms/ai': {
              options: {
                providers: {
                  'openai-compatible': { baseUrl }
                }
              }
            }
          }
        }), /the "openai-compatible" provider requires an apiKey/);
      } finally {
        await t.destroy(captured);
      }
    });

    it('reads the variable the entry names', async function() {
      apos = await t.create({
        root: module,
        modules: {
          '@apostrophecms/ai': {
            options: {
              providers: {
                'openai-compatible': {
                  baseUrl,
                  envKey: 'APOS_OPENAI_KEY'
                }
              }
            }
          }
        }
      });
      await apos.ai.generate(apos.task.getReq(), 'p');
      assert.equal(hits[0].headers.authorization, 'Bearer sk-openai-env');
    });
  });
});
