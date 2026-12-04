const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('AI adapter: openai', function() {
  this.timeout(t.timeout);

  let apos;
  // The adapter module instance, for unit access to the dialect methods
  let adapter;
  let savedLiveKey;

  before(async function() {
    // A real key in the environment would override the fixture keys
    // below (envKey); keep the suite hermetic and restore at the end
    savedLiveKey = process.env.APOS_OPENAI_KEY;
    delete process.env.APOS_OPENAI_KEY;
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
            provider: 'openai',
            providers: {
              openai: { apiKey: 'sk-test' },
              gateway: {
                adapter: 'openai',
                apiKey: 'sk-gw',
                baseUrl: 'https://llm-gateway.example.com/openai/v1'
              }
            },
            // Keep retried tests fast; the delay engine has its own suite
            retryBaseDelay: 1
          }
        }
      }
    });
    adapter = apos.modules['@apostrophecms/ai-adapter-openai'];
  });

  after(async function() {
    if (savedLiveKey !== undefined) {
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
  // Canned Responses API output items and response body
  const messageItem = (value) => ({
    type: 'message',
    id: 'msg_1',
    role: 'assistant',
    status: 'completed',
    content: [ {
      type: 'output_text',
      text: value,
      annotations: []
    } ]
  });
  const callItem = (extras = {}) => ({
    type: 'function_call',
    id: 'fc_1',
    call_id: 'call_1',
    name: 'find_pages',
    arguments: '{"title":"Pricing"}',
    status: 'completed',
    ...extras
  });
  const reasoningItem = (extras = {}) => ({
    type: 'reasoning',
    id: 'rs_1',
    summary: [],
    encrypted_content: 'gAAAAB-opaque',
    ...extras
  });
  const fixture = (extras = {}) => ({
    id: 'resp_1',
    object: 'response',
    status: 'completed',
    model: 'gpt-6.1-sol',
    output: [ messageItem('a haiku') ],
    // input_tokens is the whole prompt; the details break it down
    usage: {
      input_tokens: 12,
      input_tokens_details: {
        cached_tokens: 6,
        cache_write_tokens: 4
      },
      output_tokens: 7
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
    assert(apos.ai.getAdapter('openai'));
    assert.equal(apos.ai.getAdapter('openai').envKey, 'APOS_OPENAI_KEY');
    assert.equal(apos.ai.active, true);
    const info = apos.ai.modelInfo();
    assert.equal(info.provider, 'openai');
    assert.equal(info.model, 'gpt-6.1-sol');
    assert.equal(info.contextWindow, 1050000);
    assert.equal(info.maxOutputTokens, 128000);
    const high = apos.ai.modelInfo({ effort: 'high' });
    assert.equal(high.model, 'gpt-6.1-sol');
    assert.equal(high.reasoning, 'high');
  });

  it('declares the reasoning efforts per model', function() {
    const { models } = apos.ai.getAdapter('openai');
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

  it('declares the image models and their aspects', function() {
    const { models } = apos.ai.getAdapter('openai');
    for (const model of [ 'gpt-image-2.6-sunburst', 'gpt-image-2.6-flare' ]) {
      assert.deepEqual(
        models[model].aspects,
        [ '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16' ]
      );
    }
    // What the core's aspect resolution sees for an image call
    const info = apos.ai.modelInfo({
      provider: 'openai',
      model: 'gpt-image-2.6-sunburst',
      capability: 'image'
    });
    assert.deepEqual(
      info.aspects,
      [ '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16' ]
    );
  });

  describe('request translation', function() {
    it('builds the minimal stateless body', function() {
      assert.deepEqual(adapter.buildBody(request()), {
        model: 'gpt-6.1-sol',
        store: false,
        input: [ {
          role: 'user',
          content: [ {
            type: 'input_text',
            text: 'write a haiku about cats'
          } ]
        } ],
        max_output_tokens: 128000
      });
    });

    it('sends the system prompt as instructions', function() {
      const body = adapter.buildBody(request({ system: 'You help editors.' }));
      assert.equal(body.instructions, 'You help editors.');
      assert.equal(body.input.length, 1);
      assert.equal(body.input[0].role, 'user');
    });

    it('translates both image forms to input_image parts', function() {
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
      assert.deepEqual(body.input[0].content, [
        {
          type: 'input_text',
          text: 'describe these'
        },
        {
          type: 'input_image',
          image_url: 'https://example.com/a.png'
        },
        {
          type: 'input_image',
          image_url: 'data:image/png;base64,aGk='
        }
      ]);
    });

    it('translates a document part to an input_file, with a filename either way', function() {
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
      assert.deepEqual(body.input[0].content.slice(1), [
        {
          type: 'input_file',
          filename: 'brief.pdf',
          file_data: 'data:application/pdf;base64,JVBERi0='
        },
        {
          type: 'input_file',
          filename: 'document.pdf',
          file_data: 'data:application/pdf;base64,JVBERi0='
        }
      ]);
    });

    it('sends any other type as it is, a nameless one as "document"', function() {
      const body = adapter.buildBody(request({
        messages: [ {
          role: 'user',
          content: [ 'text/csv', 'application/x-unlisted' ].map((mediaType) => ({
            type: 'document',
            document: {
              data: 'YSxi',
              mediaType
            }
          }))
        } ]
      }));
      assert.deepEqual(body.input[0].content, [
        {
          type: 'input_file',
          filename: 'document',
          file_data: 'data:text/csv;base64,YSxi'
        },
        {
          type: 'input_file',
          filename: 'document',
          file_data: 'data:application/x-unlisted;base64,YSxi'
        }
      ]);
    });

    it('declares document input and its byte limit on the chat models', function() {
      const { capabilities, models } = apos.ai.getAdapter('openai');
      assert.equal(capabilities.documentInput, true);
      for (const id of [ 'gpt-6-luna', 'gpt-6.1-sol', 'gpt-6-astra', 'gpt-5.6-terra' ]) {
        assert.equal(models[id].maxDocumentBytes, 50000000);
        assert.equal(models[id].maxDocumentPages, undefined);
      }
      const info = apos.ai.modelInfo();
      assert.equal(info.maxDocumentBytes, 50000000);
      assert.equal('maxDocumentPages' in info, false);
    });

    it('sends reasoning as the effort object', function() {
      assert.equal(adapter.buildBody(request()).reasoning, undefined);
      assert.deepEqual(
        adapter.buildBody(request({ reasoning: 'high' })).reasoning,
        { effort: 'high' }
      );
    });

    it('asks for encrypted reasoning content only when tools ride along', function() {
      const tools = [ {
        name: 'find_pages',
        description: 'Find pages',
        input: { type: 'object' }
      } ];
      assert.equal(
        'include' in adapter.buildBody(request({ reasoning: 'high' })),
        false
      );
      assert.equal(
        'include' in adapter.buildBody(request({ tools })),
        false
      );
      assert.deepEqual(
        adapter.buildBody(request({
          reasoning: 'high',
          tools
        })).include,
        [ 'reasoning.encrypted_content' ]
      );
    });

    it('omits the token cap when none resolved', function() {
      const body = adapter.buildBody(request({ maxTokens: undefined }));
      assert.equal('max_output_tokens' in body, false);
    });

    it('places nothing for any cache policy', function() {
      for (const cache of [ { ttl: 'short' }, { ttl: 'long' } ]) {
        assert.deepEqual(
          adapter.buildBody(request({ cache })),
          adapter.buildBody(request())
        );
      }
    });

    it('translates tool definitions to flattened non-strict function tools', function() {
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
        name: 'find_pages',
        description: 'Find pages',
        parameters: input,
        strict: false
      } ]);
    });

    it('translates an assistant turn part by part, in order', function() {
      const item = reasoningItem();
      const body = adapter.buildBody(request({
        messages: [ {
          role: 'assistant',
          content: [
            {
              type: 'reasoning',
              item
            },
            text('searching'),
            {
              type: 'toolCall',
              id: 'call_1',
              name: 'find_pages',
              input: { title: 'Pricing' }
            }
          ]
        } ]
      }));
      assert.deepEqual(body.input, [
        item,
        {
          role: 'assistant',
          content: [ {
            type: 'output_text',
            text: 'searching'
          } ]
        },
        {
          type: 'function_call',
          call_id: 'call_1',
          name: 'find_pages',
          arguments: JSON.stringify({ title: 'Pricing' })
        }
      ]);
    });

    it('skips assistant parts another dialect owns', function() {
      const body = adapter.buildBody(request({
        messages: [ {
          role: 'assistant',
          content: [
            {
              type: 'thinking',
              thinking: 'hidden',
              signature: 'sig'
            },
            text('visible')
          ]
        } ]
      }));
      assert.deepEqual(body.input, [ {
        role: 'assistant',
        content: [ {
          type: 'output_text',
          text: 'visible'
        } ]
      } ]);
    });

    it('fans a tool batch into one function_call_output item per result', function() {
      const body = adapter.buildBody(request({
        messages: [ {
          role: 'tool',
          content: [
            {
              type: 'toolResult',
              toolCallId: 'call_1',
              output: { id: 'p1' }
            },
            {
              type: 'toolResult',
              toolCallId: 'call_2',
              error: 'not found'
            }
          ]
        } ]
      }));
      assert.deepEqual(body.input, [
        {
          type: 'function_call_output',
          call_id: 'call_1',
          output: JSON.stringify({ id: 'p1' })
        },
        {
          type: 'function_call_output',
          call_id: 'call_2',
          output: 'not found'
        }
      ]);
    });

    it('sends a structured-output schema as the non-strict json_schema text format', function() {
      const schema = {
        type: 'object',
        properties: { title: { type: 'string' } },
        required: [ 'title' ]
      };
      const body = adapter.buildBody(request({ schema }));
      assert.deepEqual(body.text, {
        format: {
          type: 'json_schema',
          name: 'response',
          schema,
          strict: false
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

    it('reports no cache shares when the service sent none', function() {
      const turn = adapter.parseResponse(fixture({
        usage: {
          input_tokens: 12,
          output_tokens: 7
        }
      }));
      assert.deepEqual(turn.usage, {
        inputTokens: 12,
        outputTokens: 7
      });
    });

    it('derives the finish reason from status and output', function() {
      for (const [ extras, ours ] of [
        [ {}, 'stop' ],
        [ { output: [ callItem() ] }, 'toolCalls' ],
        [ {
          status: 'incomplete',
          incomplete_details: { reason: 'max_output_tokens' }
        }, 'length' ],
        [ {
          status: 'incomplete',
          incomplete_details: { reason: 'content_filter' }
        }, 'refusal' ],
        [ {
          status: 'incomplete',
          incomplete_details: { reason: 'weird' }
        }, undefined ],
        // Unknown statuses yield none: the engine treats the turn as
        // malformed and retries, never a truncated success
        [ { status: 'failed' }, undefined ]
      ]) {
        assert.equal(
          adapter.parseResponse(fixture(extras)).finishReason,
          ours
        );
      }
    });

    it('translates function calls, parsing their arguments', function() {
      const turn = adapter.parseResponse(fixture({
        output: [ callItem() ]
      }));
      assert.deepEqual(turn.content, [ {
        type: 'toolCall',
        id: 'call_1',
        name: 'find_pages',
        input: { title: 'Pricing' }
      } ]);
      assert.equal(turn.finishReason, 'toolCalls');
    });

    it('carries a replayable reasoning item as an opaque part, drops a bare one', function() {
      const item = reasoningItem();
      const turn = adapter.parseResponse(fixture({
        output: [ item, callItem() ]
      }));
      assert.deepEqual(turn.content[0], {
        type: 'reasoning',
        item
      });
      assert.equal(turn.content[1].type, 'toolCall');

      const bare = adapter.parseResponse(fixture({
        output: [
          reasoningItem({ encrypted_content: undefined }),
          messageItem('a haiku')
        ]
      }));
      assert.deepEqual(bare.content, [ text('a haiku') ]);
    });

    it('throws the refusal error on a refusal part', function() {
      assert.throws(
        () => adapter.parseResponse(fixture({
          output: [ {
            type: 'message',
            id: 'msg_1',
            role: 'assistant',
            status: 'completed',
            content: [ {
              type: 'refusal',
              refusal: 'I cannot help with that.'
            } ]
          } ]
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
        fixture({ output: [ messageItem(JSON.stringify(object)) ] }),
        request({ schema: { type: 'object' } })
      );
      assert.deepEqual(turn.object, object);
      // The JSON also stays on the content so the transcript round-trips
      assert.deepEqual(turn.content, [ text(JSON.stringify(object)) ]);
    });

    it('treats malformed structured JSON as a retryable response', function() {
      assert.throws(
        () => adapter.parseResponse(
          fixture({ output: [ messageItem('not json') ] }),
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
        output: [ messageItem('{"a":1}') ]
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

    it('recognizes a request too long for the model', function() {
      // The documented code, and its message from a host that drops it
      for (const body of [
        {
          error: {
            message: 'Your input exceeds the context window of this model. Please adjust your input and try again.',
            type: 'invalid_request_error',
            param: 'input',
            code: 'context_length_exceeded'
          }
        },
        {
          error: {
            message: 'Input tokens exceed the configured limit of 272000 tokens.',
            type: 'invalid_request_error',
            code: 'context_length_exceeded'
          }
        },
        {
          error: {
            message: 'Your input exceeds the context window of this model. Please adjust your input and try again.',
            type: 'invalid_request_error'
          }
        }
      ]) {
        const error = adapter.normalizeError(httpError(400, { 'x-request-id': 'req_4' }, body));
        assert.equal(error.name, 'aiContextOverflow');
        assert.equal(error.message, body.error.message);
        assert.equal(error.data.requestId, 'req_4');
      }
      assert.equal(adapter.normalizeError(httpError(413)).name, 'aiContextOverflow');
      const other = adapter.normalizeError(httpError(400, {}, {
        error: {
          message: 'Invalid value for \'reasoning.effort\'',
          type: 'invalid_request_error',
          code: 'invalid_value'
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
      assert.equal(result.provider, 'openai');
      // The model the response named, not the routed alias
      assert.equal(result.model, 'gpt-6.1-sol');
      assert.deepEqual(result.usage, {
        inputTokens: 12,
        outputTokens: 7,
        cacheReadTokens: 6,
        cacheWriteTokens: 4
      });

      const [ call ] = httpCalls;
      assert.equal(call.url, 'https://api.openai.com/v1/responses');
      assert.equal(call.options.headers.authorization, 'Bearer sk-test');
      assert.equal(call.options.timeout, 600000);
      // The whole body: the default short cache policy adds nothing
      assert.deepEqual(call.options.body, {
        model: 'gpt-6.1-sol',
        store: false,
        input: [ {
          role: 'user',
          content: [ {
            type: 'input_text',
            text: 'write a haiku about cats'
          } ]
        } ],
        max_output_tokens: 128000
      });
    });

    it('honors an aliased entry: its baseUrl, key and merged model metadata', async function() {
      httpScript = [ () => fixture() ];
      await apos.ai.generate(apos.task.getReq(), 'p', {
        provider: 'gateway',
        model: 'gpt-6.1-sol'
      });
      const [ call ] = httpCalls;
      assert.equal(call.url, 'https://llm-gateway.example.com/openai/v1/responses');
      assert.equal(call.options.headers.authorization, 'Bearer sk-gw');
      assert.equal(call.options.body.max_output_tokens, 128000);
    });

    it('drives a reasoning tool loop end to end, replaying the reasoning item', async function() {
      const item = reasoningItem();
      httpScript = [
        () => fixture({
          output: [
            item,
            callItem({
              name: 'echo',
              arguments: JSON.stringify({ value: 'pricing' })
            })
          ]
        }),
        () => fixture({ output: [ messageItem('done') ] })
      ];
      const result = await apos.ai.generate(apos.task.getReq(), 'use the tool', {
        tools: [ 'echo' ],
        reasoning: 'high'
      });
      assert.equal(result.text, 'done');
      assert.equal(result.finishReason, 'stop');
      assert.deepEqual(result.steps, [ {
        toolCall: {
          type: 'toolCall',
          id: 'call_1',
          name: 'echo',
          input: { value: 'pricing' }
        },
        result: { value: 'pricing' }
      } ]);
      assert.equal(httpCalls.length, 2);
      // The first wire call asked for the replayable reasoning content
      assert.deepEqual(
        httpCalls[0].options.body.include,
        [ 'reasoning.encrypted_content' ]
      );
      // The second replays the whole exchange: the reasoning item
      // verbatim ahead of its function call, then the result
      assert.deepEqual(httpCalls[1].options.body.input.slice(1), [
        item,
        {
          type: 'function_call',
          call_id: 'call_1',
          name: 'echo',
          arguments: JSON.stringify({ value: 'pricing' })
        },
        {
          type: 'function_call_output',
          call_id: 'call_1',
          output: JSON.stringify({ value: 'pricing' })
        }
      ]);
    });

    it('returns a validated object for a structured call over the wire', async function() {
      const object = {
        title: 'Pricing',
        description: 'Our plans'
      };
      httpScript = [ () => fixture({
        output: [ messageItem(JSON.stringify(object)) ]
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
      // The schema went out as the json_schema text format
      const { body } = httpCalls[0].options;
      assert.equal(body.text.format.type, 'json_schema');
      assert.deepEqual(
        body.text.format.schema.required,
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

    it('surfaces a refusal part as the refusal error, without a retry', async function() {
      httpScript = [ () => fixture({
        output: [ {
          type: 'message',
          id: 'msg_1',
          role: 'assistant',
          status: 'completed',
          content: [ {
            type: 'refusal',
            refusal: 'I cannot help with that.'
          } ]
        } ]
      }) ];
      await assert.rejects(apos.ai.generate(apos.task.getReq(), 'p'), (e) => {
        assert.equal(e.name, 'aiRefusal');
        return true;
      });
      assert.equal(httpCalls.length, 1);
    });
  });

  describe('image', function() {
    let httpScript;
    let httpCalls;
    let originalPost;
    let originalFetch;
    let fetchCalls;

    before(function() {
      originalPost = apos.http.post;
      originalFetch = global.fetch;
    });

    after(function() {
      apos.http.post = originalPost;
      global.fetch = originalFetch;
    });

    beforeEach(function() {
      httpScript = [];
      httpCalls = [];
      fetchCalls = [];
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
    });

    // The provider instance the engine bound with this suite's config
    const instance = () => apos.ai.providers.openai.adapter;
    const imageResponse = (extras = {}) => ({
      created: 1,
      data: [ { b64_json: 'aW1n' } ],
      usage: {
        input_tokens: 9,
        output_tokens: 42
      },
      ...extras
    });

    it('generates from a prompt, mapping aspect and quality to the dialect', async function() {
      httpScript = [ () => imageResponse() ];
      const result = await instance().image(apos.task.getReq(), {
        prompt: 'a watercolor fox',
        count: 1,
        // The core resolved the requested aspect to a declared 'W:H'
        aspect: '3:2',
        quality: 'high',
        model: 'gpt-image-2.6-sunburst'
      });
      const [ call ] = httpCalls;
      assert.equal(call.url, 'https://api.openai.com/v1/images/generations');
      assert.equal(call.options.headers.authorization, 'Bearer sk-test');
      assert.equal(call.options.timeout, 600000);
      assert.deepEqual(call.options.body, {
        model: 'gpt-image-2.6-sunburst',
        prompt: 'a watercolor fox',
        n: 1,
        size: '1536x1024',
        quality: 'high'
      });
      assert.deepEqual(result, {
        images: [ {
          type: 'png',
          data: 'aW1n'
        } ],
        model: 'gpt-image-2.6-sunburst',
        usage: {
          inputTokens: 9,
          outputTokens: 42
        },
        size: '1536x1024'
      });
    });

    it('maps the wide aspects the 2.6 models declare', async function() {
      httpScript = [ () => imageResponse() ];
      const result = await instance().image(apos.task.getReq(), {
        prompt: 'a fox',
        count: 1,
        aspect: '16:9',
        model: 'gpt-image-2.6-sunburst'
      });
      assert.equal(httpCalls[0].options.body.size, '1536x864');
      assert.equal(result.size, '1536x864');
    });

    it('omits an unset aspect and quality, and usage the service never reported', async function() {
      httpScript = [ () => imageResponse({ usage: undefined }) ];
      const result = await instance().image(apos.task.getReq(), {
        prompt: 'a fox',
        count: 2,
        model: 'gpt-image-2.6-sunburst'
      });
      assert.deepEqual(httpCalls[0].options.body, {
        model: 'gpt-image-2.6-sunburst',
        prompt: 'a fox',
        n: 2
      });
      assert.deepEqual(result, {
        images: [ {
          type: 'png',
          data: 'aW1n'
        } ],
        model: 'gpt-image-2.6-sunburst'
      });
    });

    it('carries the image shares of either total', async function() {
      // An edit's usage as the service reports it: the source image
      // is most of the input
      httpScript = [ () => imageResponse({
        usage: {
          input_tokens: 1041,
          input_tokens_details: {
            image_tokens: 1024,
            text_tokens: 17
          },
          output_tokens: 196,
          output_tokens_details: {
            image_tokens: 196,
            text_tokens: 0
          },
          total_tokens: 1237
        }
      }) ];
      const result = await instance().image(apos.task.getReq(), {
        prompt: 'make the fox green',
        count: 1,
        model: 'gpt-image-2.6-sunburst',
        images: [ {
          data: 'aGk=',
          mediaType: 'image/png'
        } ]
      });
      assert.deepEqual(result.usage, {
        inputTokens: 1041,
        outputTokens: 196,
        imageInputTokens: 1024,
        imageOutputTokens: 196
      });
    });

    it('edits inline source images as a multipart upload', async function() {
      httpScript = [ () => imageResponse() ];
      const result = await instance().image(apos.task.getReq(), {
        prompt: 'make the fox wear a red scarf',
        count: 1,
        aspect: '1:1',
        model: 'gpt-image-2.6-sunburst',
        images: [ {
          data: 'aGk=',
          mediaType: 'image/png'
        } ]
      });
      const [ call ] = httpCalls;
      assert.equal(call.url, 'https://api.openai.com/v1/images/edits');
      assert(call.options.body instanceof FormData);
      const form = call.options.body;
      assert.equal(form.get('model'), 'gpt-image-2.6-sunburst');
      assert.equal(form.get('prompt'), 'make the fox wear a red scarf');
      assert.equal(form.get('n'), '1');
      assert.equal(form.get('size'), '1024x1024');
      const files = form.getAll('image[]');
      assert.equal(files.length, 1);
      assert.equal(files[0].type, 'image/png');
      assert.equal(files[0].name, 'source-0.png');
      assert.deepEqual(result.images, [ {
        type: 'png',
        data: 'aW1n'
      } ]);
    });

    it('fetches a url source before uploading it', async function() {
      global.fetch = async (url, options) => {
        fetchCalls.push({
          url,
          options
        });
        return {
          ok: true,
          status: 200,
          headers: { get: (name) => (name === 'content-type' ? 'image/jpeg' : null) },
          arrayBuffer: async () => new Uint8Array([ 1, 2, 3 ]).buffer
        };
      };
      httpScript = [ () => imageResponse() ];
      await instance().image(apos.task.getReq(), {
        prompt: 'edit',
        count: 1,
        model: 'gpt-image-2.6-sunburst',
        images: [ { url: 'https://example.com/fox.png' } ]
      });
      assert.equal(fetchCalls[0].url, 'https://example.com/fox.png');
      const files = httpCalls[0].options.body.getAll('image[]');
      assert.equal(files.length, 1);
      assert.equal(files[0].type, 'image/jpeg');
      assert.equal(files[0].name, 'source-0.jpg');
    });

    it('rejects a url source that will not load', async function() {
      global.fetch = async () => ({
        ok: false,
        status: 404,
        headers: { get: () => null }
      });
      await assert.rejects(instance().image(apos.task.getReq(), {
        prompt: 'edit',
        count: 1,
        model: 'gpt-image-2.6-sunburst',
        images: [ { url: 'https://example.com/missing.png' } ]
      }), (e) => e.name === 'invalid');
      assert.equal(httpCalls.length, 0);
    });
  });
});
