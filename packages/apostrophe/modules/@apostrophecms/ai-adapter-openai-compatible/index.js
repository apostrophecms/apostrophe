// The OpenAI-compatible adapter for `apos.ai`: the Chat Completions
// dialect, the de facto wire standard of the ecosystem. It registers
// itself with the AI engine at startup. An aliased provider entry
// (`adapter: 'openai-compatible'`) pointing `baseUrl` at any compatible
// vendor or local runtime (Groq, Mistral, OpenRouter, Ollama, vLLM, …)
// is a custom provider with zero adapter code — the entry's own
// `models`, `effort`, `capabilities` and key describe the actual service.
// Every entry names its own key, `apiKey` or `envKey`: the adapter reads
// no environment variable of its own.
//
// For OpenAI proper, prefer the `openai` adapter, which speaks OpenAI's
// first-class Responses API; this dialect still works against
// api.openai.com (the default `baseUrl`) for cases that want it —
// though there a tools request drops `reasoning` (the service rejects
// the combination in this dialect). Aliased entries describe other
// services, which accept it, and pass through untouched.
//
// Image generation uses the OpenAI Images API — a REST surface separate
// from Chat Completions, shared with the openai adapter (its lib/image.js)
// since it does not depend on the chat dialect.
//
// The transport is `apos.http`, no SDK. Projects can adjust the dialect
// by extending this module and overriding its methods.

const image = require('../ai-adapter-openai/lib/image');
const { fileFields } = require('../ai-adapter-openai/lib/file');

// The `reasoning_effort` values a native text model accepts; GPT-6.1
// Sol and GPT-6 Astra refuse `none`. The native tools-request degrade
// drops reasoning as behavior; the vocabulary itself is unchanged by
// it. Aliased entries describe other services and declare their own.
const REASONING_EFFORTS = Object.freeze([
  'none', 'low', 'medium', 'high', 'xhigh', 'max'
]);
const THINKING_EFFORTS = Object.freeze([
  'low', 'medium', 'high', 'xhigh', 'max'
]);

module.exports = {
  options: {
    // Per-request timeout in milliseconds; a timed-out call is a
    // transient failure the engine retries
    timeout: 600000
  },
  init(self) {
    self.apos.ai.addAdapter(self.adapter());
  },
  methods(self) {
    // OpenAI proper's endpoint: an instance still pointing here fronts
    // the native service, where the reasoning degrade applies
    const NATIVE_BASE_URL = 'https://api.openai.com/v1';
    return {
      // The adapter definition registered with `apos.ai`. The engine
      // instantiates it per configured provider entry, assigning
      // `provider`, `apiKey` and `baseUrl` — which is why `chat` and
      // `validate` read config from `this` while the dialect work
      // delegates to the module's methods.
      adapter() {
        return {
          name: 'openai-compatible',
          label: 'OpenAI Completions',
          // The tables below are OpenAI's; no envKey, so one service's
          // key never reaches another
          describes: 'dialect',
          baseUrl: NATIVE_BASE_URL,
          capabilities: {
            text: true,
            tools: true,
            structured: true,
            stream: true,
            imageInput: true,
            // Few compatible services take documents: an entry whose
            // service does declares it, with the limits on its models
            documentInput: false,
            image: true,
            caching: true
          },
          effort: {
            low: { model: 'gpt-6-luna' },
            medium: { model: 'gpt-6.1-sol' },
            // No reasoning on the high row: the native service rejects
            // it beside tools in this dialect, and the openai adapter
            // is the reasoning path for OpenAI proper
            high: { model: 'gpt-6.1-sol' }
          },
          models: {
            'gpt-6-luna': {
              label: 'GPT-6 Luna',
              contextWindow: 1050000,
              maxOutputTokens: 128000,
              reasoning: REASONING_EFFORTS
            },
            'gpt-6.1-sol': {
              label: 'GPT-6.1 Sol',
              contextWindow: 1050000,
              maxOutputTokens: 128000,
              reasoning: THINKING_EFFORTS
            },
            'gpt-6-astra': {
              label: 'GPT-6 Astra',
              contextWindow: 1050000,
              maxOutputTokens: 128000,
              reasoning: THINKING_EFFORTS
            },
            'gpt-5.6-terra': {
              label: 'GPT-5.6 Terra',
              contextWindow: 1050000,
              maxOutputTokens: 128000,
              reasoning: REASONING_EFFORTS
            },
            ...image.models
          },
          validate() {
            self.apos.ai.requireApiKey(this);
          },
          async chat(req, request) {
            if (this.baseUrl === NATIVE_BASE_URL) {
              request = self.nativeRequest(request);
            }
            const response = await self.apos.http.post(`${this.baseUrl}/chat/completions`, {
              headers: {
                authorization: `Bearer ${this.apiKey}`
              },
              body: self.buildBody(request),
              timeout: self.options.timeout,
              ...(request.signal && { signal: request.signal })
            });
            return self.parseResponse(response, request);
          },
          // Image generation is the Images API, a REST surface
          // independent of the Chat Completions dialect, so it is the
          // same call the openai adapter makes. The default target is
          // OpenAI proper, which serves it; an aliased host that cannot
          // declares `capabilities.image: false`.
          async image(req, request) {
            return image({
              apos: self.apos,
              apiKey: this.apiKey,
              baseUrl: this.baseUrl,
              timeout: self.options.timeout
            }, request);
          },
          normalizeError(error) {
            return self.normalizeError(error);
          }
        };
      },
      // Adjust a request for OpenAI proper, which this adapter fronts
      // only when the entry keeps the native baseUrl: since gpt-5.4 the
      // service rejects function tools combined with a reasoning effort
      // other than 'none' in this dialect, so reasoning is dropped from
      // a tools request rather than failing the call. The openai
      // adapter's Responses dialect accepts the combination and is the
      // reasoning path for OpenAI proper; aliased entries describe
      // other services, which accept it too, and never pass through
      // here.
      nativeRequest(request) {
        if (request.tools &&
          request.reasoning !== undefined && request.reasoning !== 'none') {
          const { reasoning, ...rest } = request;
          return rest;
        }
        return request;
      },
      // Translate a normalized adapter request (see the engine's
      // buildRequest) to a Chat Completions body: the system prompt
      // leads the messages as a `system` turn, tool definitions become
      // `tools`, a structured-output `schema` becomes a `json_schema`
      // response format, `maxTokens` becomes `max_completion_tokens`
      // (optional here, so an unresolved cap is omitted) and `reasoning`
      // travels as `reasoning_effort`, verbatim. A message whose content
      // is a single text part collapses to the plain-string form every
      // compatible host accepts; anything else stays a parts array. Tool
      // requests ride an assistant message's `tool_calls`; the dialect
      // wants one `tool` message per result, so a normalized `tool`
      // message (all of a batch's results) fans out into several. The
      // cache policy places nothing: the provider caches prompt prefixes
      // automatically and the ttl level is not settable in this
      // dialect.
      buildBody(request) {
        const {
          system, messages, model, maxTokens, reasoning, tools, schema
        } = request;
        return {
          model,
          messages: [
            ...(system !== undefined
              ? [ {
                role: 'system',
                content: system
              } ]
              : []),
            ...messages.flatMap(toMessages)
          ],
          ...(tools && { tools: tools.map(toTool) }),
          // The portable JSON Schema goes as the response format without
          // `strict`: strict mode would demand an OpenAI-specific schema
          // subset (every object additionalProperties:false, every
          // property required), which the same schema on Anthropic and
          // Google does not — so the model is schema-guided here and the
          // engine's backstop catches a stray.
          ...(schema && {
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: 'response',
                schema
              }
            }
          }),
          ...(maxTokens !== undefined && { max_completion_tokens: maxTokens }),
          ...(reasoning !== undefined && { reasoning_effort: reasoning })
        };

        // One normalized message → one or more Chat Completions
        // messages. An assistant turn carries its tool requests as
        // `tool_calls` beside any text; a `tool` batch splits into one
        // `tool` message per result
        function toMessages(message) {
          if (message.role === 'tool') {
            return message.content.map((part) => ({
              role: 'tool',
              tool_call_id: part.toolCallId,
              content: part.error !== undefined
                ? part.error
                : JSON.stringify(part.output)
            }));
          }
          if (message.role === 'assistant') {
            const calls = message.content.filter((part) => part.type === 'toolCall');
            // Text and image parts only: part types another dialect
            // owns are not ours to translate
            const rest = message.content.filter(
              (part) => [ 'text', 'image' ].includes(part.type)
            );
            return [ {
              role: 'assistant',
              content: rest.length ? toContent(rest) : null,
              ...(calls.length && { tool_calls: calls.map(toToolCall) })
            } ];
          }
          return [ {
            role: 'user',
            content: toContent(message.content)
          } ];
        }
        function toToolCall(call) {
          return {
            id: call.id,
            type: 'function',
            function: {
              name: call.name,
              arguments: JSON.stringify(call.input)
            }
          };
        }
        // The model-facing tool definition; the JSON Schema travels
        // verbatim as the function parameters
        function toTool(tool) {
          return {
            type: 'function',
            function: {
              name: tool.name,
              description: tool.description,
              parameters: tool.input
            }
          };
        }
        function toContent(parts) {
          if (parts.length === 1 && parts[0].type === 'text') {
            return parts[0].text;
          }
          return parts.map(toPart);
        }
        function toPart(part) {
          if (part.type === 'text') {
            return {
              type: 'text',
              text: part.text
            };
          }
          if (part.type === 'document') {
            return {
              type: 'file',
              file: fileFields(part.document)
            };
          }
          // part.type === 'image', in one of the two normalized forms
          return {
            type: 'image_url',
            image_url: {
              url: part.image.url !== undefined
                ? part.image.url
                : `data:${part.image.mediaType};base64,${part.image.data}`
            }
          };
        }
      },
      // Translate a Chat Completions response to the normalized
      // assistant turn { content, finishReason, usage, model }. An
      // in-body `refusal` message throws the refusal error here, and a
      // `content_filter` finish reason maps to the refusal finish
      // reason — "refused" always arrives as an error, never a silent
      // empty turn. Tool calls carry their arguments as a JSON string,
      // parsed into the normalized input object. When the request asked
      // for structured output, the final answer's text is the JSON
      // object: it is parsed onto the turn's `object`, which the
      // engine backstop-validates; malformed JSON is a retryable
      // response. An unknown finish reason maps to no finishReason — the
      // engine's turn validation treats that as a malformed (retryable)
      // response, never a truncated success.
      parseResponse(response, request = {}) {
        const [ choice ] = response.choices || [];
        const message = choice?.message || {};
        if (message.refusal) {
          throw self.apos.error('aiRefusal', message.refusal);
        }
        const content = [];
        if (typeof message.content === 'string' && message.content !== '') {
          content.push({
            type: 'text',
            text: message.content
          });
        }
        for (const call of message.tool_calls || []) {
          content.push({
            type: 'toolCall',
            id: call.id,
            name: call.function?.name,
            input: JSON.parse(call.function?.arguments || '{}')
          });
        }
        const finishReason = {
          stop: 'stop',
          length: 'length',
          tool_calls: 'toolCalls',
          content_filter: 'refusal'
        }[choice?.finish_reason];
        const turn = {
          content,
          finishReason,
          usage: normalizeUsage(response.usage || {}),
          model: response.model
        };
        if (request.schema && finishReason === 'stop') {
          try {
            turn.object = JSON.parse(message.content);
          } catch (e) {
            throw self.apos.error('aiRetry', 'the model returned malformed structured JSON');
          }
        }
        return turn;

        // `prompt_tokens` already counts the whole prompt; the cache
        // shares are a breakdown of it that not every host reports
        function normalizeUsage({
          prompt_tokens: input,
          completion_tokens: output,
          prompt_tokens_details: details = {}
        }) {
          const {
            cached_tokens: read,
            cache_write_tokens: written
          } = details;
          return {
            inputTokens: input,
            outputTokens: output,
            ...(Number.isFinite(read) && { cacheReadTokens: read }),
            ...(Number.isFinite(written) && { cacheWriteTokens: written })
          };
        }
      },
      // Map any error the transport produced to a normalized apos
      // error, the only shape the engine reacts to: the engine's shared
      // status ladder, plus the `x-request-id` header the dialect's
      // hosts echo from OpenAI proper (a host that sends no such header
      // simply carries no request id) and the hosts' too-long refusals.
      normalizeError(error) {
        return self.apos.ai.normalizeHttpError(error, {
          requestIdHeader: 'x-request-id',
          contextOverflow: self.isContextOverflow
        });
      },
      // Whether an error body is a host refusing a request as too long
      // for the model. Hosts word it their own way, so the documented
      // code is read first, then the message, under `error` or at the
      // top level as some servers send it: "This model's maximum context
      // length is 32768 tokens" (OpenAI's older wording, vLLM, OpenRouter,
      // DeepSeek), "too large for model with 32768 maximum context length"
      // (Mistral), "exceeds the context window", "prompt is too long". The
      // dialect's test, so the Bedrock door reads the same errors.
      isContextOverflow(error) {
        const body = error?.body || {};
        const code = body.error?.code ?? body.code;
        const message = body.error?.message ?? body.message;
        return code === 'context_length_exceeded' ||
          /context[ _]length|context window|prompt is too long/i.test(message);
      }
    };
  }
};
