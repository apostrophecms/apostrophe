const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('AI adapter: openai-compatible', function() {
  this.timeout(t.timeout);

  let apos;
  // The adapter module instance, for unit access to the dialect methods
  let adapter;
  let savedLiveKey;

  before(async function() {
    // OpenAI's key belongs to the openai adapter: no entry here sends
    // it. Restored at the end
    savedLiveKey = process.env.APOS_OPENAI_KEY;
    process.env.APOS_OPENAI_KEY = 'sk-openai-env';
    apos = await t.create({
      root: module,
      modules: {
        'tool-fixtures': {
          init(self) {
            self.apos.ai.addTool({
              name: 'echo',
              description: 'Echo the value back',
              kind: 'query',
              input: {
                type: 'object',
                properties: { value: { type: 'string' } },
                required: [ 'value' ]
              },
              handler: (req, args) => ({ value: args.value })
            });
          }
        },
        '@apostrophecms/ai': {
          options: {
            provider: 'openai-compatible',
            providers: {
              'openai-compatible': { apiKey: 'sk-test' },
              // Another service speaking the dialect
              gateway: {
                adapter: 'openai-compatible',
                apiKey: 'sk-gw',
                baseUrl: 'https://llm-gateway.example.com/openai/v1',
                models: {
                  'llama-3.3-70b': { maxOutputTokens: 32768 }
                }
              }
            },
            // Keep retried tests fast; the delay engine has its own suite
            retryBaseDelay: 1
          }
        }
      }
    });
    adapter = apos.modules['@apostrophecms/ai-adapter-openai-compatible'];
  });

  after(async function() {
    if (savedLiveKey === undefined) {
      delete process.env.APOS_OPENAI_KEY;
    } else {
      process.env.APOS_OPENAI_KEY = savedLiveKey;
    }
    if (apos) {
      return t.destroy(apos);
    }
  });

  const text = (value) => ({
    type: 'text',
    text: value
  });
  const userMessage = (value) => ({
    role: 'user',
    content: [ text(value) ]
  });
  // A minimal normalized adapter request, as the engine assembles it
  const request = (extras = {}) => ({
    messages: [ userMessage('write a haiku about cats') ],
    model: 'gpt-6.1-sol',
    maxTokens: 128000,
    cache: false,
    ...extras
  });
  // A canned Chat Completions choice and response body
  const choice = (extras = {}) => ({
    index: 0,
    message: {
      role: 'assistant',
      content: 'a haiku',
      refusal: null
    },
    finish_reason: 'stop',
    ...extras
  });
  const fixture = (extras = {}) => ({
    id: 'chatcmpl-1',
    object: 'chat.completion',
    model: 'gpt-6.1-sol',
    choices: [ choice() ],
    // prompt_tokens is the whole prompt; the details break it down
    usage: {
      prompt_tokens: 12,
      prompt_tokens_details: {
        cached_tokens: 6,
        cache_write_tokens: 4
      },
      completion_tokens: 7
    },
    ...extras
  });
  // An apos.http >= 400 throw: Error with status, headers, body
  const httpError = (status, headers = {}, body) => Object.assign(
    new Error(`HTTP error ${status}`),
    {
      status,
      headers,
      body
    }
  );

  it('registers the adapter and activates the provider', function() {
    assert(apos.ai.getAdapter('openai-compatible'));
    assert.equal(apos.ai.getAdapter('openai-compatible').describes, 'dialect');
    assert.equal(apos.ai.getAdapter('openai-compatible').envKey, undefined);
    assert.equal(apos.ai.active, true);
    const info = apos.ai.modelInfo();
    assert.equal(info.provider, 'openai-compatible');
    assert.equal(info.model, 'gpt-6.1-sol');
    assert.equal(info.contextWindow, 1050000);
    assert.equal(info.maxOutputTokens, 128000);
    const high = apos.ai.modelInfo({ effort: 'high' });
    assert.equal(high.model, 'gpt-6.1-sol');
    // No reasoning on the native high row: the reasoning path for
    // OpenAI proper is the openai adapter
    assert.equal(high.reasoning, undefined);
  });

  it('declares the reasoning efforts per model', function() {
    const { models } = apos.ai.getAdapter('openai-compatible');
    for (const model of [ 'gpt-6-luna', 'gpt-5.6-terra' ]) {
      assert.deepEqual(models[model].reasoning, [
        'none', 'low', 'medium', 'high', 'xhigh', 'max'
      ]);
    }
    // The Sol and Astra models refuse 'none'
    for (const model of [ 'gpt-6.1-sol', 'gpt-6-astra' ]) {
      assert.deepEqual(models[model].reasoning, [
        'low', 'medium', 'high', 'xhigh', 'max'
      ]);
    }
  });

  it('declares the same image models as the openai adapter', function() {
    const { models } = apos.ai.getAdapter('openai-compatible');
    for (const model of [ 'gpt-image-2.6-sunburst', 'gpt-image-2.6-flare' ]) {
      assert.deepEqual(
        models[model].aspects,
        [ '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16' ]
      );
    }
  });

  describe('request translation', function() {
    it('builds the minimal body, collapsing one text part to a string', function() {
      assert.deepEqual(adapter.buildBody(request()), {
        model: 'gpt-6.1-sol',
        messages: [ {
          role: 'user',
          content: 'write a haiku about cats'
        } ],
        max_completion_tokens: 128000
      });
    });

    it('leads with the system prompt as a system message', function() {
      const body = adapter.buildBody(request({ system: 'You help editors.' }));
      assert.deepEqual(body.messages, [
        {
          role: 'system',
          content: 'You help editors.'
        },
        {
          role: 'user',
          content: 'write a haiku about cats'
        }
      ]);
    });

    it('keeps multi-part content as parts and translates both image forms', function() {
      const body = adapter.buildBody(request({
        messages: [ {
          role: 'user',
          content: [
            text('describe these'),
            {
              type: 'image',
              image: { url: 'https://example.com/a.png' }
            },
            {
              type: 'image',
              image: {
                data: 'aGk=',
                mediaType: 'image/png'
              }
            }
          ]
        } ]
      }));
      assert.deepEqual(body.messages[0].content, [
        {
          type: 'text',
          text: 'describe these'
        },
        {
          type: 'image_url',
          image_url: { url: 'https://example.com/a.png' }
        },
        {
          type: 'image_url',
          image_url: { url: 'data:image/png;base64,aGk=' }
        }
      ]);
    });

    it('translates a document part to a file part, with a filename either way', function() {
      const body = adapter.buildBody(request({
        messages: [ {
          role: 'user',
          content: [
            text('summarize these'),
            {
              type: 'document',
              document: {
                data: 'JVBERi0=',
                mediaType: 'application/pdf',
                name: 'brief.pdf'
              }
            },
            {
              type: 'document',
              document: {
                data: 'JVBERi0=',
                mediaType: 'application/pdf'
              }
            }
          ]
        } ]
      }));
      assert.deepEqual(body.messages[0].content.slice(1), [
        {
          type: 'file',
          file: {
            filename: 'brief.pdf',
            file_data: 'data:application/pdf;base64,JVBERi0='
          }
        },
        {
          type: 'file',
          file: {
            filename: 'document.pdf',
            file_data: 'data:application/pdf;base64,JVBERi0='
          }
        }
      ]);
    });

    it('declares no document input; an entry opts in', function() {
      assert.equal(
        apos.ai.getAdapter('openai-compatible').capabilities.documentInput,
        false
      );
    });

    it('passes reasoning through as reasoning_effort', function() {
      assert.equal(adapter.buildBody(request()).reasoning_effort, undefined);
      assert.equal(
        adapter.buildBody(request({ reasoning: 'high' })).reasoning_effort,
        'high'
      );
    });

    it('omits the token cap when none resolved', function() {
      const body = adapter.buildBody(request({ maxTokens: undefined }));
      assert.equal('max_completion_tokens' in body, false);
    });

    it('places nothing for any cache policy', function() {
      for (const cache of [ { ttl: 'short' }, { ttl: 'long' } ]) {
        assert.deepEqual(
          adapter.buildBody(request({ cache })),
          adapter.buildBody(request())
        );
      }
    });

    it('translates tool definitions to function tools', function() {
      const input = {
        type: 'object',
        properties: { title: { type: 'string' } }
      };
      const body = adapter.buildBody(request({
        tools: [ {
          name: 'find_pages',
          description: 'Find pages',
          input
        } ]
      }));
      assert.deepEqual(body.tools, [ {
        type: 'function',
        function: {
          name: 'find_pages',
          description: 'Find pages',
          parameters: input
        }
      } ]);
    });

    it('carries an assistant tool call and fans a tool batch into one message per result', function() {
      const body = adapter.buildBody(request({
        messages: [
          {
            role: 'assistant',
            content: [
              text('searching'),
              {
                type: 'toolCall',
                id: 'c1',
                name: 'find_pages',
                input: { title: 'Pricing' }
              }
            ]
          },
          {
            role: 'tool',
            content: [
              {
                type: 'toolResult',
                toolCallId: 'c1',
                output: { id: 'p1' }
              },
              {
                type: 'toolResult',
                toolCallId: 'c2',
                error: 'not found'
              }
            ]
          }
        ]
      }));
      assert.deepEqual(body.messages, [
        {
          role: 'assistant',
          content: 'searching',
          tool_calls: [ {
            id: 'c1',
            type: 'function',
            function: {
              name: 'find_pages',
              arguments: JSON.stringify({ title: 'Pricing' })
            }
          } ]
        },
        {
          role: 'tool',
          tool_call_id: 'c1',
          content: JSON.stringify({ id: 'p1' })
        },
        {
          role: 'tool',
          tool_call_id: 'c2',
          content: 'not found'
        }
      ]);
    });

    it('sends null content for an assistant turn that is only tool calls', function() {
      const body = adapter.buildBody(request({
        messages: [ {
          role: 'assistant',
          content: [ {
            type: 'toolCall',
            id: 'c1',
            name: 'ping',
            input: {}
          } ]
        } ]
      }));
      assert.deepEqual(body.messages[0], {
        role: 'assistant',
        content: null,
        tool_calls: [ {
          id: 'c1',
          type: 'function',
          function: {
            name: 'ping',
            arguments: '{}'
          }
        } ]
      });
    });

    it('skips assistant parts another dialect owns', function() {
      const body = adapter.buildBody(request({
        messages: [ {
          role: 'assistant',
          content: [
            {
              type: 'reasoning',
              item: { type: 'reasoning' }
            },
            text('visible')
          ]
        } ]
      }));
      assert.deepEqual(body.messages[0], {
        role: 'assistant',
        content: 'visible'
      });
    });

    it('sends a structured-output schema as a json_schema response format', function() {
      const schema = {
        type: 'object',
        properties: { title: { type: 'string' } },
        required: [ 'title' ]
      };
      const body = adapter.buildBody(request({ schema }));
      assert.deepEqual(body.response_format, {
        type: 'json_schema',
        json_schema: {
          name: 'response',
          schema
        }
      });
    });
  });

  describe('response parsing', function() {
    it('parses a text turn, carrying the cache shares of the input total', function() {
      assert.deepEqual(adapter.parseResponse(fixture()), {
        content: [ text('a haiku') ],
        finishReason: 'stop',
        usage: {
          inputTokens: 12,
          outputTokens: 7,
          cacheReadTokens: 6,
          cacheWriteTokens: 4
        },
        model: 'gpt-6.1-sol'
      });
    });

    it('reports no cache shares when the host sends none', function() {
      const turn = adapter.parseResponse(fixture({
        usage: {
          prompt_tokens: 12,
          completion_tokens: 7
        }
      }));
      assert.deepEqual(turn.usage, {
        inputTokens: 12,
        outputTokens: 7
      });
    });

    it('maps the finish reasons', function() {
      for (const [ theirs, ours ] of [
        [ 'stop', 'stop' ],
        [ 'length', 'length' ],
        [ 'tool_calls', 'toolCalls' ],
        // The engine converts the refusal finish reason to the
        // refusal error
        [ 'content_filter', 'refusal' ],
        // Unknown reasons yield none: the engine treats the turn as
        // malformed and retries, never a truncated success
        [ 'weird', undefined ]
      ]) {
        assert.equal(
          adapter.parseResponse(fixture({
            choices: [ choice({ finish_reason: theirs }) ]
          })).finishReason,
          ours
        );
      }
    });

    it('translates tool calls, parsing their arguments', function() {
      const turn = adapter.parseResponse(fixture({
        choices: [ choice({
          message: {
            role: 'assistant',
            content: null,
            refusal: null,
            tool_calls: [ {
              id: 'call_1',
              type: 'function',
              function: {
                name: 'find_pages',
                arguments: '{"title":"Pricing"}'
              }
            } ]
          },
          finish_reason: 'tool_calls'
        }) ]
      }));
      assert.deepEqual(turn.content, [ {
        type: 'toolCall',
        id: 'call_1',
        name: 'find_pages',
        input: { title: 'Pricing' }
      } ]);
      assert.equal(turn.finishReason, 'toolCalls');
    });

    it('throws the refusal error on an in-body refusal', function() {
      assert.throws(
        () => adapter.parseResponse(fixture({
          choices: [ choice({
            message: {
              role: 'assistant',
              content: null,
              refusal: 'I cannot help with that.'
            }
          }) ]
        })),
        (e) => {
          assert.equal(e.name, 'aiRefusal');
          assert.equal(e.message, 'I cannot help with that.');
          return true;
        }
      );
    });

    it('parses the structured answer onto the turn object', function() {
      const object = {
        title: 'Pricing',
        description: 'Our plans'
      };
      const turn = adapter.parseResponse(
        fixture({
          choices: [ choice({ message: { content: JSON.stringify(object) } }) ]
        }),
        request({ schema: { type: 'object' } })
      );
      assert.deepEqual(turn.object, object);
      // The JSON also stays on the content so the transcript round-trips
      assert.deepEqual(turn.content, [ text(JSON.stringify(object)) ]);
    });

    it('treats malformed structured JSON as a retryable response', function() {
      assert.throws(
        () => adapter.parseResponse(
          fixture({
            choices: [ choice({ message: { content: 'not json' } }) ]
          }),
          request({ schema: { type: 'object' } })
        ),
        (e) => {
          assert.equal(e.name, 'aiRetry');
          assert.match(e.message, /malformed structured JSON/);
          return true;
        }
      );
    });

    it('leaves the turn object unset without a schema request', function() {
      const turn = adapter.parseResponse(fixture({
        choices: [ choice({ message: { content: '{"a":1}' } }) ]
      }));
      assert.equal('object' in turn, false);
    });
  });

  describe('error normalization', function() {
    it('maps the statuses to the normalized codes', function() {
      for (const [ status, code, kind ] of [
        [ 429, 'aiRetry', 'rateLimit' ],
        [ 500, 'aiRetry', 'overload' ],
        [ 503, 'aiRetry', 'overload' ],
        [ 401, 'forbidden', undefined ],
        [ 403, 'forbidden', undefined ],
        [ 404, 'notfound', undefined ],
        [ 400, 'invalid', undefined ]
      ]) {
        const error = adapter.normalizeError(httpError(status));
        assert.equal(error.name, code);
        assert.equal(error.data.status, status);
        assert.equal(error.data.kind, kind);
      }
    });

    it('prefers the provider message and carries the request id', function() {
      const error = adapter.normalizeError(httpError(401, {
        'x-request-id': 'req_9'
      }, {
        error: {
          message: 'Incorrect API key provided',
          type: 'invalid_request_error',
          code: 'invalid_api_key'
        }
      }));
      assert.equal(error.message, 'Incorrect API key provided');
      assert.equal(error.data.requestId, 'req_9');
    });

    it('recognizes a request too long for the model, as each host words it', function() {
      for (const body of [
        // OpenAI proper and hosts that copy its code
        {
          error: {
            message: 'Please reduce the length of the messages or completion.',
            type: 'invalid_request_error',
            code: 'context_length_exceeded'
          }
        },
        // OpenAI's older wording, kept by vLLM, OpenRouter and DeepSeek
        {
          error: {
            message: 'This model\'s maximum context length is 32768 tokens. However, you requested 40000 tokens (36000 in the messages, 4000 in the completion). Please reduce the length of the messages or completion.',
            type: 'invalid_request_error'
          }
        },
        // Mistral
        {
          error: {
            message: 'Prompt contains 40000 tokens and 0 draft tokens, too large for model with 32768 maximum context length',
            type: 'invalid_request_error'
          }
        },
        // A server that puts the error at the top level of the body
        {
          object: 'error',
          message: 'This model\'s maximum context length is 4096 tokens. However, you requested 5000 tokens.',
          type: 'BadRequestError',
          code: 400
        },
        // Anthropic's OpenAI-compatible endpoint
        {
          error: {
            message: 'prompt is too long: 215000 tokens > 200000 maximum',
            type: 'invalid_request_error'
          }
        }
      ]) {
        const error = adapter.normalizeError(httpError(400, {}, body));
        assert.equal(error.name, 'aiContextOverflow');
        assert.equal(error.message, body.error?.message ?? body.message);
      }
      assert.equal(adapter.normalizeError(httpError(413)).name, 'aiContextOverflow');
      const other = adapter.normalizeError(httpError(400, {}, {
        error: {
          message: '\'messages\' must contain at least one message',
          type: 'invalid_request_error'
        }
      }));
      assert.equal(other.name, 'invalid');
    });

    it('parses Retry-After as seconds and as an HTTP date', function() {
      const seconds = adapter.normalizeError(httpError(429, { 'retry-after': '7' }));
      assert.equal(seconds.data.retryAfter, 7);
      const date = adapter.normalizeError(httpError(429, {
        'retry-after': new Date(Date.now() + 30000).toUTCString()
      }));
      assert(date.data.retryAfter >= 28 && date.data.retryAfter <= 31);
      const garbage = adapter.normalizeError(httpError(429, { 'retry-after': 'soon' }));
      assert.equal(garbage.data.retryAfter, undefined);
    });

    it('maps timeouts and network failures to the transient code', function() {
      const timeout = adapter.normalizeError(
        new DOMException('The operation timed out', 'TimeoutError')
      );
      assert.equal(timeout.name, 'aiRetry');
      assert.equal(timeout.data.kind, 'timeout');
      const network = adapter.normalizeError(new TypeError('fetch failed'));
      assert.equal(network.name, 'aiRetry');
      assert.equal(network.data.kind, 'network');
      assert.match(network.message, /fetch failed/);
    });

    it('passes a caller abort through untouched', function() {
      const abort = new DOMException('The operation was aborted', 'AbortError');
      assert.equal(adapter.normalizeError(abort), abort);
    });
  });

  describe('the wire', function() {
    // Thunks consumed by the stubbed apos.http.post, one per call
    let httpScript;
    let httpCalls;
    let logRecords;
    let waits;
    let originalPost;

    before(function() {
      originalPost = apos.http.post;
    });

    after(function() {
      apos.http.post = originalPost;
    });

    beforeEach(function() {
      httpScript = [];
      httpCalls = [];
      waits = [];
      logRecords = [];
      apos.http.post = async (url, options) => {
        httpCalls.push({
          url,
          options
        });
        const step = httpScript.shift();
        if (step === undefined) {
          throw new Error('post called beyond its script');
        }
        return step();
      };
      apos.ai.pause = async (ms) => {
        waits.push(ms);
      };
      for (const severity of [ 'Warn', 'Error' ]) {
        apos.ai[`log${severity}`] = (req, type, message, data) => {
          logRecords.push({
            severity: severity.toLowerCase(),
            type,
            message,
            data
          });
        };
      }
    });

    it('generates end to end against the dialect', async function() {
      httpScript = [ () => fixture() ];
      const result = await apos.ai.generate(
        apos.task.getReq(),
        'write a haiku about cats'
      );
      assert.equal(result.text, 'a haiku');
      assert.equal(result.finishReason, 'stop');
      assert.equal(result.provider, 'openai-compatible');
      // The model the response named, not the routed alias
      assert.equal(result.model, 'gpt-6.1-sol');
      assert.deepEqual(result.usage, {
        inputTokens: 12,
        outputTokens: 7,
        cacheReadTokens: 6,
        cacheWriteTokens: 4
      });

      const [ call ] = httpCalls;
      assert.equal(call.url, 'https://api.openai.com/v1/chat/completions');
      assert.equal(call.options.headers.authorization, 'Bearer sk-test');
      assert.equal(call.options.timeout, 600000);
      // The whole body: the default short cache policy adds nothing
      assert.deepEqual(call.options.body, {
        model: 'gpt-6.1-sol',
        messages: [ {
          role: 'user',
          content: 'write a haiku about cats'
        } ],
        max_completion_tokens: 128000
      });
    });

    it('honors an aliased entry: its baseUrl, key and own models alone', async function() {
      const { models } = apos.ai.modelCatalog().providers.gateway;
      assert.deepEqual(Object.keys(models), [ 'llama-3.3-70b' ]);
      httpScript = [ () => fixture() ];
      await apos.ai.generate(apos.task.getReq(), 'p', {
        provider: 'gateway',
        model: 'llama-3.3-70b'
      });
      const [ call ] = httpCalls;
      assert.equal(call.url, 'https://llm-gateway.example.com/openai/v1/chat/completions');
      assert.equal(call.options.headers.authorization, 'Bearer sk-gw');
      assert.equal(call.options.body.max_completion_tokens, 32768);
    });

    it('drops reasoning from a native tools request, keeping it everywhere else', async function() {
      // Native, tools + reasoning: the service rejects the
      // combination, so reasoning is dropped
      httpScript = [ () => fixture() ];
      await apos.ai.generate(apos.task.getReq(), 'p', {
        tools: [ 'echo' ],
        reasoning: 'high'
      });
      assert(httpCalls[0].options.body.tools);
      assert.equal('reasoning_effort' in httpCalls[0].options.body, false);

      // Native, tools + the explicit 'none' level: the one value the
      // service accepts beside tools passes through
      httpScript = [ () => fixture() ];
      await apos.ai.generate(apos.task.getReq(), 'p', {
        tools: [ 'echo' ],
        reasoning: 'none'
      });
      assert.equal(httpCalls[1].options.body.reasoning_effort, 'none');

      // Native, reasoning without tools: nothing to degrade
      httpScript = [ () => fixture() ];
      await apos.ai.generate(apos.task.getReq(), 'p', { reasoning: 'high' });
      assert.equal(httpCalls[2].options.body.reasoning_effort, 'high');

      // An aliased entry describes another service, which accepts the
      // combination: everything passes through untouched
      httpScript = [ () => fixture() ];
      await apos.ai.generate(apos.task.getReq(), 'p', {
        provider: 'gateway',
        model: 'llama-3.3-70b',
        tools: [ 'echo' ],
        reasoning: 'high'
      });
      assert(httpCalls[3].options.body.tools);
      assert.equal(httpCalls[3].options.body.reasoning_effort, 'high');
    });

    it('returns a validated object for a structured call over the wire', async function() {
      const object = {
        title: 'Pricing',
        description: 'Our plans'
      };
      httpScript = [ () => fixture({
        choices: [ choice({ message: { content: JSON.stringify(object) } }) ]
      }) ];
      const result = await apos.ai.generate(apos.task.getReq(), {
        messages: [ {
          role: 'user',
          content: 'write the metadata'
        } ],
        schema: {
          type: 'object',
          properties: {
            title: {
              type: 'string',
              maxLength: 60
            },
            description: {
              type: 'string',
              maxLength: 160
            }
          },
          required: [ 'title', 'description' ]
        }
      });
      assert.deepEqual(result.object, object);
      // The schema went out as the json_schema response format
      const { body } = httpCalls[0].options;
      assert.equal(body.response_format.type, 'json_schema');
      assert.deepEqual(
        body.response_format.json_schema.schema.required,
        [ 'title', 'description' ]
      );
    });

    it('retries a 429 at the Retry-After delay', async function() {
      httpScript = [
        () => {
          throw httpError(429, {
            'retry-after': '2',
            'x-request-id': 'req_9'
          }, {
            error: {
              message: 'Rate limit reached',
              type: 'tokens',
              code: 'rate_limit_exceeded'
            }
          });
        },
        () => fixture()
      ];
      const result = await apos.ai.generate(apos.task.getReq(), 'p');
      assert.equal(result.text, 'a haiku');
      assert.equal(httpCalls.length, 2);
      assert.deepEqual(waits, [ 2000 ]);
      const [ record ] = logRecords;
      assert.equal(record.type, 'retry');
      assert.equal(record.message, 'Rate limit reached');
      assert.equal(record.data.kind, 'rateLimit');
      assert.equal(record.data.status, 429);
      assert.equal(record.data.retryAfter, 2);
      assert.equal(record.data.requestId, 'req_9');
    });

    it('hard-stops a 401 as forbidden', async function() {
      httpScript = [ () => {
        throw httpError(401, { 'x-request-id': 'req_1' }, {
          error: {
            message: 'Incorrect API key provided',
            type: 'invalid_request_error',
            code: 'invalid_api_key'
          }
        });
      } ];
      await assert.rejects(apos.ai.generate(apos.task.getReq(), 'p'), (e) => {
        assert.equal(e.name, 'forbidden');
        assert.equal(e.message, 'Incorrect API key provided');
        return true;
      });
      assert.equal(httpCalls.length, 1);
      assert.deepEqual(
        logRecords.map((record) => [ record.type, record.data.code ]),
        [ [ 'failure', 'forbidden' ] ]
      );
    });

    it('surfaces an in-body refusal as the refusal error, without a retry', async function() {
      httpScript = [ () => fixture({
        choices: [ choice({
          message: {
            role: 'assistant',
            content: null,
            refusal: 'I cannot help with that.'
          }
        }) ]
      }) ];
      await assert.rejects(apos.ai.generate(apos.task.getReq(), 'p'), (e) => {
        assert.equal(e.name, 'aiRefusal');
        return true;
      });
      assert.equal(httpCalls.length, 1);
    });

    it('retries an unknown finish reason as a malformed turn', async function() {
      httpScript = [
        () => fixture({ choices: [ choice({ finish_reason: 'weird' }) ] }),
        () => fixture()
      ];
      const result = await apos.ai.generate(apos.task.getReq(), 'p');
      assert.equal(result.text, 'a haiku');
      assert.equal(httpCalls.length, 2);
    });

    it('lets a caller abort surface as its own error', async function() {
      httpScript = [ () => {
        throw new DOMException('The operation was aborted', 'AbortError');
      } ];
      await assert.rejects(apos.ai.generate(apos.task.getReq(), 'p'), (e) => {
        assert.equal(e.name, 'AbortError');
        return true;
      });
      assert.equal(httpCalls.length, 1);
    });
  });

  // Image generation is the shared OpenAI Images API (lib/image.js), the
  // same call the openai adapter makes — so this adapter reaches it too,
  // under its own baseUrl
  describe('image', function() {
    let httpCalls;
    let originalPost;

    before(function() {
      originalPost = apos.http.post;
    });

    after(function() {
      apos.http.post = originalPost;
    });

    beforeEach(function() {
      httpCalls = [];
      apos.http.post = async (url, options) => {
        httpCalls.push({
          url,
          options
        });
        return {
          data: [ { b64_json: 'aW1n' } ],
          usage: {
            input_tokens: 3,
            output_tokens: 8
          }
        };
      };
    });

    it('generates through the shared Images API', async function() {
      const result = await apos.ai.providers['openai-compatible'].adapter.image(
        apos.task.getReq(),
        {
          prompt: 'a watercolor fox',
          count: 1,
          aspect: '2:3',
          model: 'gpt-image-2.6-sunburst'
        }
      );
      const [ call ] = httpCalls;
      assert.equal(call.url, 'https://api.openai.com/v1/images/generations');
      assert.equal(call.options.body.size, '1024x1536');
      assert.deepEqual(result, {
        images: [ {
          type: 'png',
          data: 'aW1n'
        } ],
        model: 'gpt-image-2.6-sunburst',
        usage: {
          inputTokens: 3,
          outputTokens: 8
        },
        size: '1024x1536'
      });
    });
  });
});
