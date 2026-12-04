// The engine's normalized protocol as JSDoc typedefs: the shapes that travel
// between the caller, the core and the adapters. Together they are what an
// adapter author must implement.
//
// No runtime code. The empty export is required all the same: a CommonJS file
// with no import or export is a *script* to the TypeScript language service,
// which would leak these typedefs globally and misresolve the
// `import('./lib/types.js')` references.

/**
 * Token counts for one call, aggregated across every model turn. The
 * optional shares are parts of `inputTokens` or `outputTokens`, never
 * additions to them, and are present only when the provider reported them:
 * absent means unknown, not zero.
 *
 * @typedef {object} AiUsage
 * @property {number} inputTokens Every input token billed, cached or not.
 * @property {number} outputTokens Every output token, reasoning included.
 * @property {number} [cacheReadTokens] The share of `inputTokens` served
 *   from the provider's prompt cache.
 * @property {number} [cacheWriteTokens] The share of `inputTokens` written
 *   to the provider's prompt cache.
 * @property {number} [imageInputTokens] The share of `inputTokens` that
 *   were images.
 * @property {number} [imageOutputTokens] The share of `outputTokens` that
 *   were images.
 */

/**
 * What the `usage` event reports: one provider response, the unit providers
 * bill and price, including a tier that depends on that request's prompt
 * size. Every record is billed, whatever its outcome; nested runs report
 * their own records, so summing every record counts each token once.
 *
 * @typedef {object} AiUsageRecord
 * @property {string} callId The generate or generateImage call the response
 *   belongs to; also on that call's event context.
 * @property {string} [parentCallId] The delegating call, on a nested run.
 * @property {'chat'|'image'} kind
 * @property {string} provider
 * @property {string} model What answered, when the provider reports it, else
 *   the model requested.
 * @property {string} [wireModel] The model id actually sent, when the
 *   provider's adapter rewrites the catalog id.
 * @property {Object<string, string>} [settings] The provider entry's settings
 *   that change the price of a request, those its adapter declares with
 *   `usage: true`.
 * @property {number} step The model turn within the call, 1-based; 1 for an
 *   image call.
 * @property {number} attempt The retry attempt within the step, 1-based.
 * @property {'accepted'|'rejected'} outcome Whether the engine kept the
 *   response; a rejected one was retried or stopped the call.
 * @property {AiUsage} [usage] This response's own counts. Always present on
 *   a chat record; on an image record only when the provider reported it.
 * @property {false|'short'|'long'} [cache] The prompt-cache policy the
 *   request asked for; chat only.
 * @property {number} [images] How many images the response carried; image
 *   only.
 * @property {string} [quality] The quality dial sent; image only.
 * @property {string} [aspect] The resolved aspect sent; image only.
 * @property {string} [size] The native pixel size, when reported; image only.
 * @property {object} metadata A copy of the `usageMetadata` option with the
 *   call's own `usageMetadata` merged over it, `{}` by default; handlers may
 *   add to it.
 * @property {true} [mock] Set under APOS_AI_MOCK: the counts are the mock's
 *   estimate and nothing was billed. `provider` is then whatever the call
 *   routed to, not necessarily 'mock'.
 * @property {Date} at
 */

/**
 * Text in a message. Valid in user and assistant messages.
 *
 * @typedef {object} AiTextPart
 * @property {'text'} type
 * @property {string} text
 */

/**
 * An image the core hands a provider: a public url the adapter fetches
 * server-side, or inline base64 data with its media type. Vetting and
 * authorizing a user-supplied url is the caller's job before it reaches this
 * surface.
 *
 * @typedef {{ url: string }|{ data: string, mediaType: string }} AiImageSource
 */

/**
 * An image in a message. Valid in user and assistant messages, on a provider
 * declaring `imageInput`.
 *
 * @typedef {object} AiImagePart
 * @property {'image'} type
 * @property {AiImageSource} image
 */

/**
 * A document in a message: inline base64 `data` with its media type. `name` is
 * the file's name, shown to the model where the provider takes one. Valid in
 * user messages only, on a provider declaring `documentInput`. The engine
 * checks no media type: the provider refuses what it can't read.
 *
 * @typedef {object} AiDocumentPart
 * @property {'document'} type
 * @property {{ data: string, mediaType: string, name?: string }} document
 */

/**
 * A tool the model asked to run. Valid in assistant messages only.
 *
 * @typedef {object} AiToolCallPart
 * @property {'toolCall'} type
 * @property {string} id The provider's id for this call; a toolResult answers
 *   it by id.
 * @property {string} name The registered tool name.
 * @property {object} input The model's arguments, validated against the tool's
 *   `input` schema before any handler sees them.
 */

/**
 * The answer to one tool call, carrying `output` or `error`, never both. Valid
 * in tool messages only.
 *
 * @typedef {object} AiToolResultPart
 * @property {'toolResult'} type
 * @property {string} toolCallId
 * @property {object} [output] The handler's result, converted through the
 *   tool's schema.
 * @property {string} [error] A recoverable failure, in the words the model
 *   reads back.
 */

/**
 * @typedef {AiTextPart|AiImagePart|AiDocumentPart|AiToolCallPart|
 *   AiToolResultPart} AiContentPart
 */

/**
 * One turn of a conversation. Each part type is valid in specific roles only,
 * so a returned transcript round-trips as the next call's `messages` and a
 * hand-built one fails clearly.
 *
 * @typedef {object} AiMessage
 * @property {'user'|'assistant'|'tool'} role
 * @property {AiContentPart[]} content
 */

/**
 * A registered tool in its activated form, as getTool returns it. Treat it as
 * read-only: the registry is frozen at activation and hands out the objects it
 * holds, not copies.
 *
 * @typedef {object} AiToolDefinition
 * @property {string} name
 * @property {string} label Human-facing; never sent to the model.
 * @property {string} description What the model chooses the tool by.
 * @property {string[]} tags
 * @property {object} input The JSON Schema the model's arguments must satisfy.
 * @property {(args: object) => boolean} validateArgs The compiled `input`
 *   validator.
 * @property {object} [schema] The result's JSON Schema, as registered.
 *   Internal — never sent to the model.
 * @property {(result: object) => boolean} [validateResult] The compiled
 *   `schema` validator; absent when the tool declares no result schema.
 * @property {number} [maxResultChars] The result-size budget in serialized
 *   characters; absent means unlimited.
 * @property {'query'|'action'|'agent'} kind
 * @property {(req: object, args: object) => Promise<object>} handler
 */

/**
 * The model-facing face of a tool, as placed on an adapter request: handlers
 * and result schemas never reach a provider.
 *
 * @typedef {object} AiWireTool
 * @property {string} name
 * @property {string} description
 * @property {object} input
 */

/**
 * One normalized chat request, as an adapter receives it. Optional fields are
 * present only when they resolved to a value, so an unset dial leaves the
 * provider's own default in place.
 *
 * @typedef {object} AiAdapterRequest
 * @property {string} [system]
 * @property {AiMessage[]} messages
 * @property {AiWireTool[]} [tools]
 * @property {object} [schema] JSON Schema for structured output, for the
 *   adapter to place on its provider's native structured mode.
 * @property {string} model
 * @property {number} [maxTokens]
 * @property {string} [reasoning]
 * @property {false|{ ttl: 'short'|'long' }} cache The prompt-cache policy, for
 *   the adapter to translate.
 * @property {AbortSignal} [signal]
 */

/**
 * One normalized image request, as an adapter receives it. `images` is what
 * makes the call an edit, `prompt` being the instruction then. `aspect` is
 * already resolved against the model's declared ratios and is always 'W:H',
 * never a named token.
 *
 * @typedef {object} AiImageRequest
 * @property {string} prompt
 * @property {number} count
 * @property {string} [aspect]
 * @property {'low'|'medium'|'high'} [quality]
 * @property {AiImageSource[]} [images]
 * @property {string} model
 * @property {AbortSignal} [signal]
 */

/**
 * One assistant turn as an adapter returns it. A missing or unknown
 * finishReason, or malformed content or usage, is treated as a truncated
 * response and retried rather than returned as a short success.
 *
 * @typedef {object} AiTurn
 * @property {AiContentPart[]} content
 * @property {'stop'|'toolCalls'|'length'|'refusal'} finishReason
 * @property {AiUsage} usage
 * @property {string} [model] What actually answered, when the provider reports
 *   it.
 * @property {object} [object] The structured answer, which only the adapter
 *   knows where to find in its provider's response.
 */

/**
 * One generated image: base64 `data` and the format it is in.
 *
 * @typedef {object} AiGeneratedImage
 * @property {string} type
 * @property {string} data
 */

/**
 * One image call's result as an adapter returns it.
 *
 * @typedef {object} AiImageBatch
 * @property {AiGeneratedImage[]} images
 * @property {string} [model]
 * @property {AiUsage} [usage]
 * @property {string} [size] The native pixel size, when the provider works in
 *   pixels.
 */

/**
 * What generateImage resolves with. Everything but the images themselves is
 * said once on the envelope: providers bill the batch, not the image.
 *
 * @typedef {object} AiImageResult
 * @property {AiGeneratedImage[]} images
 * @property {string} provider
 * @property {string} model
 * @property {AiUsage} [usage]
 * @property {string} [aspect] The resolved native ratio, when a dial ran.
 * @property {string} [size]
 */

/**
 * One executed tool call and its outcome, carrying `result` or `error`.
 *
 * @typedef {object} AiStep
 * @property {AiToolCallPart} toolCall
 * @property {object} [result]
 * @property {string} [error] A recoverable failure, in the words the model was
 *   told it.
 */

/**
 * One tool call reporting itself to the caller's `onToolCall` hook, as it
 * starts and again as it ends. `result`, `error` and `suspended` are the
 * outcome of an 'end' report and are absent from a 'start' one; a
 * recoverable error is the message the model was told, a hard-stopping one
 * the message that is about to be thrown, and `suspended` is the ask of a
 * handler that ended the run waiting for input.
 *
 * @typedef {object} AiToolCallEvent
 * @property {'start'|'end'} phase
 * @property {AiToolCallPart} call The request, exactly as the model made it.
 * @property {number} step The model turn that asked for it, counting from 1.
 * @property {object} [result]
 * @property {string} [error]
 * @property {object|null} [suspended]
 */

/**
 * One suspended tool call's ask: the handler threw "aiInput" because it
 * cannot answer without outside input, and the run ended with finishReason
 * 'input'. The call itself stays unexecuted on `toolCalls`.
 *
 * @typedef {object} AiSuspendedCall
 * @property {string} callId
 * @property {string} name The registered tool name.
 * @property {object} payload The throw's `data`, authored by the handler —
 *   what it needs to continue; {} when the throw carried none.
 */

/**
 * What generate resolves with. Which fields are populated is what tells the
 * caller what happened.
 *
 * @typedef {object} AiResult
 * @property {string} text The final assistant text; may be ''.
 * @property {object} [object] The validated structured output, when the call
 *   passed a `schema` and finished 'stop'.
 * @property {AiMessage[]} messages The full transcript — tool requests and
 *   results included — resumable as the next call's `messages`.
 * @property {AiStep[]} [steps] What the loop executed, in model order; present
 *   when the call carried tools.
 * @property {AiToolCallPart[]} [toolCalls] Unexecuted requests the caller must
 *   run itself.
 * @property {AiSuspendedCall[]} [suspended] The asks of the calls that
 *   suspended the run, in model order; present only with finishReason
 *   'input'. The transcript already carries the executed outcomes as a
 *   partial tool message.
 * @property {'stop'|'length'|'cancel'|'maxSteps'|'input'|'paused'} finishReason
 *   'maxSteps' whenever the step budget cut the loop, the step budget's
 *   counterpart of 'length'; 'input' when a tool handler suspended the run
 *   for outside input; 'paused' when the `betweenSteps` hook stopped it,
 *   the transcript ending in a complete tool message a later call continues.
 * @property {AiUsage} usage The totals of every provider response.
 * @property {AiUsage} [lastStepUsage] The last provider response's own
 *   counts, which measure the transcript as the provider last saw it; absent
 *   when the call made no model turn.
 * @property {string} model What actually answered.
 * @property {string} provider
 */

/**
 * What a provider declares about one model: the adapter's table and the
 * provider entry's, merged, the entry winning.
 *
 * @typedef {object} AiModelMeta
 * @property {string} [label] The model's human name, for pickers and
 * receipts ("Opus 5"); the id stays the wire truth.
 * @property {number} [contextWindow]
 * @property {number} [maxOutputTokens]
 * @property {string[]} [reasoning] The values a call may pass as its
 * `reasoning` for this model, in the provider's own vocabulary.
 * Informational: read back by modelCatalog, never enforced by the engine —
 * the adapter keeps its own rejections.
 * @property {string[]} [aspects] The image ratios the model supports, as 'W:H'.
 * @property {number} [maxDocumentPages] The most document pages the model
 * takes, as the provider documents it. Informational, never enforced by the
 * engine.
 * @property {number} [maxDocumentBytes] The largest document the model takes,
 * in bytes; some providers count the whole request against it.
 */

/**
 * What modelInfo reports for a call's routing options.
 *
 * @typedef {object} AiModelInfo
 * @property {string} provider
 * @property {string} model
 * @property {string} [reasoning]
 * @property {number|undefined} contextWindow Undefined for an unknown model,
 * which is not an error — the call would still work.
 * @property {number|undefined} maxOutputTokens
 * @property {number} [maxDocumentPages] Present when the model declares it.
 * @property {number} [maxDocumentBytes] Present when the model declares it.
 * @property {Object<string, boolean>} capabilities
 * @property {string[]} [aspects] Present for an image resolution.
 */

/**
 * What modelCatalog reports: the whole routing configuration, shaped for
 * building pickers. Every object is a copy, safe to serialize or amend.
 *
 * @typedef {object} AiModelCatalog
 * @property {{ default: string, levels: Object<string, { provider: string,
 * model: string, reasoning?: string }> }} effort The resolved routing
 * table and the level an effortless call lands on.
 * @property {Object<string, { label: string,
 * capabilities: Object<string, boolean>,
 * models: Object<string, AiModelMeta> }>} providers Configured providers
 * by name, each with its adapter's label and merged model metadata.
 */

/**
 * A provider adapter: the translation between the normalized protocol above and
 * one service's dialect. Registered with addAdapter and instantiated per
 * provider entry at startup, with `provider`, `apiKey` and `baseUrl` filled in
 * from the entry. `apiKey` is a string whenever `chat` or `image` runs: an
 * entry's key function is resolved before each request.
 *
 * @typedef {object} AiAdapter
 * @property {string} name The registry name. A provider entry names it with
 *   `adapter`, or shares its own key with it.
 * @property {string} label The service's human name ("Anthropic (Claude)").
 * @property {'service'|'dialect'} [describes] What `models`, `effort` and
 *   `envKey` describe. `'service'`, the default: the one service every entry
 *   of the adapter reaches, whatever its name or `baseUrl`. `'dialect'`: the
 *   native service of a wire dialect other services speak too. An aliased
 *   entry of a dialect is another service and gets none of the three: it
 *   declares its own models and key.
 * @property {string} [envKey] The environment variable the key is read from
 *   unless the entry names its own.
 * @property {string} [baseUrl]
 * @property {Object<string, { envKey?: string, usage?: boolean }>} [settings]
 *   The entry keys this adapter reads beyond the standard set, each resolved
 *   from the variable its `envKey` names or from the entry — the variable
 *   wins — and assigned onto the instance beside `apiKey`. The declaration
 *   doubles as the whitelist: a non-standard entry key no setting declares
 *   fails startup. A setting that changes the price of a request declares
 *   `usage: true`, and its value is reported on every usage record.
 * @property {Object<string, boolean>} capabilities What the service offers:
 *   'text', 'tools', 'structured', 'image', and 'imageInput' and
 *   'documentInput' for image and document parts in a message. A call needing
 *   one the routed provider lacks is a clear error, never a silent re-route.
 * @property {Object<string, AiModelMeta>} models
 * @property {Object<string, { model: string, reasoning?: string }>} effort The
 *   adapter's native routing rows, one per effort level. They do not apply to
 *   an aliased entry, which declares its own.
 * @property {() => Promise<void>|void} validate Fail startup on a configuration
 *   this adapter cannot work with, a missing key above all. Required.
 * @property {(req: object, request: AiAdapterRequest) => Promise<AiTurn>} [chat]
 * @property {(req: object, request: AiImageRequest) => Promise<AiImageBatch>} [image]
 * @property {(model: string) => string} [wireModel] The model id this entry
 *   actually sends for a catalog id, for an adapter that rewrites ids. Pure
 *   and derived from the entry's settings alone: it is reported beside the
 *   catalog id on usage records and on retry and failure logs.
 * @property {(error: Error) => Error} normalizeError Map a provider or client
 *   failure onto an apos error code — the core reacts on codes alone, and only
 *   the transient one is retried. Hints may ride on `error.data`
 *   (`status`, `kind`, `retryAfter` in seconds, `requestId`); they are
 *   log-bound, so never put keys, credentials or personal data there.
 */

module.exports = {};
