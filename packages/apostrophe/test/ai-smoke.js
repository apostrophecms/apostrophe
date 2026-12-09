const t = require('../test-lib/test.js');
const assert = require('assert/strict');

// The one file that talks to the real provider APIs. Two locks, both
// required: the APOS_AI_SMOKE=1 master switch — CI included, where the
// workflow decides whether to enable it — plus each provider's own key,
// so an exported key alone never spends anyone's tokens. A missing key
// skips that provider alone, so a run without secrets (a fork's CI, a
// contributor's shell) skips clean instead of failing.
//
// These are integration tests of our code, not model evaluations: every
// assertion is on shape, never on what the model said. One apos.ai call
// per test, effort 'low', no caching, prompts of a few words — except the
// caching case, which is two calls with a prompt above the cache minimum.
//
// `cacheShares` names the usage fields a service reports about its
// prompt cache on the cold call and on the warm one. Only Anthropic
// documents its cache as deterministic; the others describe a hit as
// likely, not promised, and get `cacheHitOptional`: a call reporting no
// share skips rather than fails, after recording what came back.
//
// A full run with every key set costs a few cents, dominated by the four
// image calls; the text, tool and structured cases are fractions of a
// cent each.
//
// Model pins, so a bump is a conscious edit here rather than drift: the
// openai row pins gpt-image-2.6-sunburst, the google row
// gemini-nano-banana-2.1, the bedrock-openai row the served models no
// effort level routes, the bedrock-openai-compatible row its Bedrock
// model id.
//
// The bedrock rows reach Amazon Bedrock's runtime endpoint in
// APOS_BEDROCK_REGION (default us-east-1), through the cross-region
// profile APOS_BEDROCK_PROFILE (default us), with a long-term Bedrock
// API key in APOS_BEDROCK_KEY or, with APOS_BEDROCK_IAM=1, short-term
// tokens minted per request from the ambient AWS credentials (profile,
// role, environment).
const bedrockRegion = process.env.APOS_BEDROCK_REGION || 'us-east-1';
const bedrockProfile = process.env.APOS_BEDROCK_PROFILE || 'us';
const bedrockIam = process.env.APOS_BEDROCK_IAM === '1';

// Every low route reasons, so each cap leaves headroom for the reasoning
// tokens ahead of the text
const PROVIDERS = [
  {
    name: 'anthropic',
    envKey: 'APOS_ANTHROPIC_KEY',
    maxTokens: 2000,
    cacheShares: {
      cold: 'cacheWriteTokens',
      warm: 'cacheReadTokens'
    }
  },
  {
    name: 'openai',
    envKey: 'APOS_OPENAI_KEY',
    imageModel: 'gpt-image-2.6-sunburst',
    maxTokens: 2000,
    cacheShares: {
      cold: 'cacheWriteTokens',
      warm: 'cacheReadTokens'
    },
    cacheHitOptional: true
  },
  {
    name: 'google',
    envKey: 'APOS_GEMINI_KEY',
    imageModel: 'gemini-nano-banana-2.1',
    maxTokens: 2000,
    // No write report; the implicit cache is best effort, from a
    // 4,096-token prefix on the Flash models
    cacheShares: { warm: 'cacheReadTokens' },
    cacheHitOptional: true
  },
  {
    // The dialect against api.openai.com itself, the adapter's default
    // baseUrl. The service rejects tools beside reasoning there; the
    // openai adapter covers tools for OpenAI proper.
    name: 'openai-compatible',
    envKey: 'APOS_OPENAI_KEY',
    skipTools: true,
    maxTokens: 2000,
    // OpenAI's Chat Completions take a PDF, which the adapter leaves to
    // the entry to declare
    entry: {
      capabilities: { documentInput: true }
    },
    cacheShares: {
      cold: 'cacheWriteTokens',
      warm: 'cacheReadTokens'
    },
    cacheHitOptional: true
  },
  {
    // Entries named after their adapters, so the effort-level case below
    // exercises the vendor's shipped rows through the gateway
    name: 'bedrock-anthropic',
    envKey: 'APOS_BEDROCK_KEY',
    bedrock: true,
    maxTokens: 2000,
    cacheShares: {
      cold: 'cacheWriteTokens',
      warm: 'cacheReadTokens'
    },
    entry: {
      region: bedrockRegion,
      profile: bedrockProfile
    },
    reports: {
      settings: {
        region: bedrockRegion,
        profile: bedrockProfile
      },
      wirePrefix: `${bedrockProfile}.anthropic.`
    }
  },
  {
    name: 'bedrock-openai',
    envKey: 'APOS_BEDROCK_KEY',
    bedrock: true,
    maxTokens: 2000,
    cacheShares: {
      cold: 'cacheWriteTokens',
      warm: 'cacheReadTokens'
    },
    cacheHitOptional: true,
    entry: {
      region: bedrockRegion,
      profile: bedrockProfile
    },
    reports: {
      settings: {
        region: bedrockRegion,
        profile: bedrockProfile
      },
      wirePrefix: `${bedrockProfile}.openai.`
    },
    pins: [ 'gpt-6-astra', 'gpt-5.6-terra' ]
  },
  {
    // Every other vendor Bedrock serves. Mistral Large 3, served
    // in-Region and without reasoning levels; not gpt-oss, which loses
    // its way under a non-strict response schema
    name: 'bedrock-openai-compatible',
    envKey: 'APOS_BEDROCK_KEY',
    bedrock: true,
    maxTokens: 2000,
    entry: {
      region: bedrockRegion,
      models: {
        'mistral.mistral-large-3-675b-instruct': { maxOutputTokens: 32000 }
      },
      effort: {
        low: { model: 'mistral.mistral-large-3-675b-instruct' },
        medium: { model: 'mistral.mistral-large-3-675b-instruct' }
      }
    },
    // Ids go out as given, so there is no wire id to report
    reports: {
      settings: { region: bedrockRegion }
    }
  }
];

const enabled = process.env.APOS_AI_SMOKE === '1';

// Captured at load, before any mocked suite's hooks touch the environment
for (const provider of PROVIDERS) {
  provider.key = provider.bedrock && bedrockIam
    ? bedrockTokens()
    : process.env[provider.envKey];
}

function bedrockTokens() {
  const { getTokenProvider } = require('@aws/bedrock-token-generator');
  return getTokenProvider({ region: bedrockRegion });
}

// A fresh definition per apostrophe instance: activation canonicalizes
// what it is given
function echoTool() {
  return {
    name: 'echo',
    description: 'Echo the value back',
    kind: 'query',
    input: {
      type: 'object',
      properties: { value: { type: 'string' } },
      required: [ 'value' ]
    },
    handler: (req, args) => ({ value: args.value })
  };
}

// A two-page PDF with one line of text per page, as base64: the smallest
// document that tells a model reading pages from one reading only the first
function twoPagePdf() {
  const page = (contents) => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ' +
    `/Resources << /Font << /F1 7 0 R >> >> /Contents ${contents} 0 R >>`;
  const stream = (line) => {
    const text = `BT /F1 24 Tf 72 700 Td (${line}) Tj ET`;
    return `<< /Length ${text.length} >>\nstream\n${text}\nendstream`;
  };
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
    page(4),
    stream('Page one. The sky is blue.'),
    page(6),
    stream('Page two. The code word is MARIGOLD.'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1').toString('base64');
}

// Record a run's evidence through the module's structured log (event
// type 'smoke'), before any assertion, so a failed case still leaves
// what the provider actually returned in the local or CI output. Shape
// metadata always; content only where it is small and diagnostic.
function record(apos, req, result, extra = {}) {
  apos.ai.logInfo(req, 'smoke', {
    provider: result.provider,
    model: result.model,
    ...(result.finishReason && { finishReason: result.finishReason }),
    ...(result.usage && { usage: result.usage }),
    ...extra
  });
}

// What a gateway adds to a usage record, for the smoke log
function reported(usage = {}) {
  return {
    ...(usage.settings && { settings: usage.settings }),
    ...(usage.wireModel && { wireModel: usage.wireModel })
  };
}

// One live instance per provider row: its single provider entry, the echo
// tool, and the row's image route when it configures one. Its `usage`
// records land in `usageRecords`, when given
function createFor(provider, usageRecords = []) {
  return t.create({
    root: module,
    modules: {
      'tool-fixtures': {
        init(self) {
          self.apos.ai.addTool(echoTool());
        }
      },
      'usage-watch': {
        handlers() {
          return {
            '@apostrophecms/ai:usage': {
              record(req, usage) {
                usageRecords.push(usage);
              }
            }
          };
        }
      },
      '@apostrophecms/ai': {
        options: {
          providers: {
            [provider.name]: {
              ...provider.entry,
              apiKey: provider.key
            }
          },
          ...(provider.imageModel && {
            image: {
              provider: provider.name,
              model: provider.imageModel
            }
          })
        }
      }
    }
  });
}

describe('AI live smoke', function() {
  // Live calls far exceed the suite's default timeout
  this.timeout(60000);

  let savedMock;
  let savedBedrockKey;

  before(function() {
    // A mock run would make every case below meaningless; mocha runs
    // every file in one process, so restore symmetrically
    savedMock = process.env.APOS_AI_MOCK;
    delete process.env.APOS_AI_MOCK;
    // The environment wins over the key function, so an exported bearer
    // key would silently stand in for the IAM tokens
    if (bedrockIam) {
      savedBedrockKey = process.env.APOS_BEDROCK_KEY;
      delete process.env.APOS_BEDROCK_KEY;
    }
  });

  after(function() {
    if (savedMock !== undefined) {
      process.env.APOS_AI_MOCK = savedMock;
    }
    if (savedBedrockKey !== undefined) {
      process.env.APOS_BEDROCK_KEY = savedBedrockKey;
    }
  });

  for (const provider of PROVIDERS) {
    describe(provider.name, function() {
      let apos;
      let capabilities;
      // The image case's output, reused as the edit case's source so the
      // edit spends no extra generation call
      let generated;
      const usageRecords = [];

      before(async function() {
        if (!enabled || !provider.key) {
          this.skip();
        }
        apos = await createFor(provider, usageRecords);
        // The engine's own declaration gates the cases below, so this
        // table cannot drift from the adapters
        capabilities = apos.ai.modelInfo({ effort: 'low' }).capabilities;
      });

      after(async function() {
        if (apos) {
          return t.destroy(apos);
        }
      });

      beforeEach(function() {
        usageRecords.length = 0;
      });

      it('generates text', async function() {
        if (!capabilities.text) {
          this.skip();
        }
        const req = apos.task.getReq();
        const result = await apos.ai.generate(
          req,
          'write a haiku about cats',
          {
            effort: 'low',
            maxTokens: provider.maxTokens,
            cache: false
          }
        );
        record(apos, req, result, {
          text: result.text.slice(0, 80),
          ...reported(usageRecords[0])
        });
        assert(result.text.length > 0);
        assert.equal(result.finishReason, 'stop');
        assert.equal(result.provider, provider.name);
        assert(result.model.length > 0);
        assert(Number.isFinite(result.usage.inputTokens));
        assert(Number.isFinite(result.usage.outputTokens));
        // A live call reports real counts, never flagged as the mock's
        assert.equal(usageRecords.length, 1);
        assert.equal('mock' in usageRecords[0], false);
        assert.equal(usageRecords[0].outcome, 'accepted');
        assert.deepEqual(usageRecords[0].usage, result.usage);
        if (provider.reports) {
          // The price-changing settings and the id actually sent travel
          // beside the catalog id the result reports
          const { settings, wirePrefix } = provider.reports;
          assert.deepEqual(usageRecords[0].settings, settings);
          assert.equal(
            usageRecords[0].wireModel,
            wirePrefix ? `${wirePrefix}${result.model}` : undefined
          );
        }
      });

      it('routes every effort level to a working model', async function() {
        if (!capabilities.text) {
          this.skip();
        }
        const req = apos.task.getReq();
        const { levels } = apos.ai.modelCatalog().effort;
        for (const effort of Object.keys(levels)) {
          usageRecords.length = 0;
          const result = await apos.ai.generate(req, 'reply with the single word OK', {
            effort,
            maxTokens: provider.maxTokens,
            cache: false
          });
          record(apos, req, result, {
            effort,
            text: result.text.slice(0, 20),
            ...reported(usageRecords[0])
          });
          assert.equal(result.finishReason, 'stop', effort);
          assert(result.text.length > 0, effort);
        }
      });

      it('answers on every pinned model', async function() {
        if (!provider.pins) {
          this.skip();
        }
        const req = apos.task.getReq();
        for (const model of provider.pins) {
          usageRecords.length = 0;
          const result = await apos.ai.generate(req, 'reply with the single word OK', {
            provider: provider.name,
            model,
            reasoning: 'low',
            maxTokens: provider.maxTokens,
            cache: false
          });
          record(apos, req, result, {
            text: result.text.slice(0, 20),
            ...reported(usageRecords[0])
          });
          assert.equal(result.finishReason, 'stop', model);
          assert.equal(result.model, model);
          assert(result.text.length > 0, model);
        }
      });

      it('runs a tool through the loop', async function() {
        if (!capabilities.tools || provider.skipTools) {
          this.skip();
        }
        const req = apos.task.getReq();
        const result = await apos.ai.generate(
          req,
          'call the echo tool with value "hi"',
          {
            effort: 'low',
            tools: [ 'echo' ],
            maxTokens: provider.maxTokens,
            cache: false
          }
        );
        record(apos, req, result, { steps: result.steps?.length });
        assert.equal(result.finishReason, 'stop');
        const step = result.steps.find((entry) => entry.toolCall.name === 'echo');
        assert(step);
        assert(step.result !== undefined);
        // A record per provider response, none flagged as the mock's;
        // the accepted ones are the model turns the call's usage sums (a
        // rejected response was billed, but never part of the call)
        assert(usageRecords.every((usage) => !('mock' in usage)));
        const accepted = usageRecords.filter((usage) => usage.outcome === 'accepted');
        assert(accepted.length >= 2);
        for (const key of [ 'inputTokens', 'outputTokens' ]) {
          assert.equal(
            accepted.reduce((sum, usage) => sum + usage.usage[key], 0),
            result.usage[key]
          );
        }
      });

      it('returns structured output', async function() {
        if (!capabilities.structured) {
          this.skip();
        }
        const req = apos.task.getReq();
        const result = await apos.ai.generate(
          req,
          'invent a cat',
          {
            effort: 'low',
            schema: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                age: { type: 'integer' }
              },
              required: [ 'name', 'age' ],
              additionalProperties: false
            },
            maxTokens: provider.maxTokens,
            cache: false
          }
        );
        record(apos, req, result, { object: result.object });
        assert.equal(result.finishReason, 'stop');
        assert.equal(typeof result.object.name, 'string');
        assert.equal(typeof result.object.age, 'number');
      });

      it('counts the cached share of the prompt in the input total', async function() {
        if (!capabilities.caching || !provider.cacheShares) {
          this.skip();
        }
        const req = apos.task.getReq();
        // Above every service's cache minimum, and stamped so a rerun
        // inside the cache lifetime still starts cold
        const options = {
          effort: 'low',
          system: `Reference material, edition ${Date.now()}.\n${filler(40000)}`,
          maxTokens: provider.maxTokens
        };
        const cold = await apos.ai.generate(req, 'reply with the single word OK', options);
        const warm = await apos.ai.generate(req, 'reply with the single word OK', options);
        record(apos, req, cold, { call: 'cold' });
        record(apos, req, warm, { call: 'warm' });
        // The same prompt is the same size cold or cached
        assert(Math.abs(cold.usage.inputTokens - warm.usage.inputTokens) <= 5);
        const { cold: written, warm: read } = provider.cacheShares;
        // A miss reports the share as 0 or not at all, depending on the
        // service; either way there is nothing to check
        const missed = (written && !(cold.usage[written] > 0)) ||
          !(warm.usage[read] > 0);
        if (missed && provider.cacheHitOptional) {
          this.skip();
        }
        if (written) {
          assert(cold.usage[written] > 0);
        }
        assert(warm.usage[read] > 0);
        // The total covers the cached share
        assert(warm.usage.inputTokens >= warm.usage[read]);
      });

      it('generates an image', async function() {
        if (!provider.imageModel) {
          this.skip();
        }
        this.timeout(120000);
        const req = apos.task.getReq();
        const result = await apos.ai.generateImage(
          req,
          'a small watercolor fox',
          {
            count: 1,
            aspect: '1:1',
            quality: 'low'
          }
        );
        record(apos, req, result, {
          count: result.images.length,
          ...(result.size !== undefined && { size: result.size })
        });
        const [ image ] = result.images;
        assert(image.data.length > 0);
        assert.equal(result.provider, provider.name);
        assert.equal(result.aspect, '1:1');
        // Image output bills at its own rate, so its share must travel
        assert(result.usage.imageOutputTokens > 0);
        assert(result.usage.imageOutputTokens <= result.usage.outputTokens);
        generated = image;
      });

      it('reads a PDF', async function() {
        if (!capabilities.documentInput) {
          this.skip();
        }
        const req = apos.task.getReq();
        const result = await apos.ai.generate(req, {
          messages: [ {
            role: 'user',
            content: [
              {
                type: 'document',
                document: {
                  data: twoPagePdf(),
                  mediaType: 'application/pdf',
                  name: 'two-pages.pdf'
                }
              },
              {
                type: 'text',
                text: 'What is the code word on page 2? Answer with the word only.'
              }
            ]
          } ],
          effort: 'low',
          maxTokens: provider.maxTokens,
          cache: false
        });
        // The answer is logged, not asserted: whether the model read the
        // second page is read from the log
        record(apos, req, result, {
          text: result.text.slice(0, 80),
          ...reported(usageRecords[0])
        });
        assert(result.text.length > 0);
        assert.equal(result.finishReason, 'stop');
        assert.equal(result.provider, provider.name);
      });

      it('edits an image', async function() {
        // No source to edit when the image case skipped or failed
        if (!provider.imageModel || !capabilities.imageInput || !generated) {
          this.skip();
        }
        this.timeout(120000);
        const req = apos.task.getReq();
        const result = await apos.ai.generateImage(
          req,
          'make the fox wear a red scarf',
          {
            count: 1,
            images: [ {
              data: generated.data,
              mediaType: `image/${generated.type}`
            } ],
            aspect: 'square',
            quality: 'low'
          }
        );
        record(apos, req, result, {
          count: result.images.length,
          ...(result.size !== undefined && { size: result.size })
        });
        assert(result.images[0].data.length > 0);
        assert.equal(result.provider, provider.name);
        assert.equal(result.aspect, '1:1');
        // The source image is part of the input
        assert(result.usage.imageInputTokens > 0);
        assert(result.usage.imageInputTokens <= result.usage.inputTokens);
      });
    });
  }

  // What the provider table cannot express. Add a case here only when it
  // is genuinely provider-specific, and state what dialect contract it
  // verifies and why the shared battery cannot cover it.
  describe('anthropic extended thinking', function() {
    // A real dialect contract: Anthropic returns signed
    // thinking blocks and requires them back verbatim when the turn's
    // tool results are submitted — the adapter carries them as its
    // opaque `thinking` part and replays the raw block. The mocked
    // suite proves we replay what we parsed; only a live round trip
    // proves the service accepts it. The shared battery never enables
    // reasoning, so its tool case cannot catch a replay regression
    const provider = PROVIDERS.find((row) => row.name === 'anthropic');
    let apos;

    before(async function() {
      if (!enabled || !provider.key) {
        this.skip();
      }
      apos = await createFor(provider);
    });

    after(async function() {
      if (apos) {
        return t.destroy(apos);
      }
    });

    it('replays thinking blocks across a tool round trip', async function() {
      const req = apos.task.getReq();
      // An adaptive model skips thinking on a trivial ask, so the ask
      // takes some working out before the tool call
      const result = await apos.ai.generate(
        req,
        'Find the smallest prime above 1000 whose digits sum to 20, then ' +
          'call the echo tool with it as the value',
        {
          effort: 'low',
          reasoning: 'high',
          tools: [ 'echo' ],
          maxTokens: 3000,
          cache: false
        }
      );
      const thinkingParts = result.messages
        .flatMap((message) => message.content)
        .filter((part) => part.type === 'thinking').length;
      record(apos, req, result, {
        text: result.text.slice(0, 80),
        thinkingParts
      });
      assert.equal(result.finishReason, 'stop');
      // Without a thinking block the round trip replayed nothing
      assert(thinkingParts > 0);
      const step = result.steps.find((entry) => entry.toolCall.name === 'echo');
      assert(step);
      assert(step.result !== undefined);
    });
  });

  describe('anthropic structured output without forcing', function() {
    // A real dialect contract: the newer adaptive models reject a forced
    // tool, so on them the synthetic final-answer tool is left to its
    // description. The shared battery's structured case covers Haiku,
    // which takes a forced tool but is not given one; this one covers a
    // model that rejects it
    const provider = PROVIDERS.find((row) => row.name === 'anthropic');
    let apos;

    before(async function() {
      if (!enabled || !provider.key) {
        this.skip();
      }
      apos = await createFor(provider);
    });

    after(async function() {
      if (apos) {
        return t.destroy(apos);
      }
    });

    it('returns structured output on an adaptive model', async function() {
      const req = apos.task.getReq();
      const result = await apos.ai.generate(
        req,
        'invent a cat',
        {
          effort: 'medium',
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              age: { type: 'integer' }
            },
            required: [ 'name', 'age' ],
            additionalProperties: false
          },
          maxTokens: 4000,
          cache: false
        }
      );
      record(apos, req, result, { object: result.object });
      assert.equal(result.finishReason, 'stop');
      assert.equal(typeof result.object.name, 'string');
      assert.equal(typeof result.object.age, 'number');
    });
  });

  describe('google thinking', function() {
    // Gemini returns signed thought steps and requires them back verbatim
    // when the turn's tool results are submitted — the adapter carries
    // them as its opaque `thought` part; the shared battery never raises
    // the reasoning level, so it only replays the minimal ones
    const provider = PROVIDERS.find((row) => row.name === 'google');
    let apos;

    before(async function() {
      if (!enabled || !provider.key) {
        this.skip();
      }
      apos = await createFor(provider);
    });

    after(async function() {
      if (apos) {
        return t.destroy(apos);
      }
    });

    it('replays thought parts across a tool round trip', async function() {
      const req = apos.task.getReq();
      const result = await apos.ai.generate(
        req,
        'call the echo tool with value "hi"',
        {
          effort: 'low',
          reasoning: 'high',
          tools: [ 'echo' ],
          maxTokens: 4000,
          cache: false
        }
      );
      record(apos, req, result, { text: result.text.slice(0, 80) });
      assert.equal(result.finishReason, 'stop');
      const step = result.steps.find((entry) => entry.toolCall.name === 'echo');
      assert(step);
      assert(step.result !== undefined);
      const calling = result.messages.find((message) => message.role === 'assistant' &&
        message.content.some((part) => part.type === 'toolCall'));
      const thought = calling.content.find((part) => part.type === 'thought');
      assert.equal(typeof thought.signature, 'string');
    });
  });

  describe('cross-provider transcript', function() {
    // A transcript is plain data, so one provider can continue another's.
    // Gemini refuses a function call that no thought of its own precedes,
    // so the google adapter opens each foreign tool-calling message with
    // the service's dummy thought signature; only a live call proves the
    // service accepts it. Anthropic records, Google continues, one
    // instance each, as a stored transcript would be reloaded
    const recorder = PROVIDERS.find((row) => row.name === 'anthropic');
    const continuer = PROVIDERS.find((row) => row.name === 'google');
    let apos;
    // The recorded case's transcript, the continued case's input
    let transcript;

    before(function() {
      if (!enabled || !recorder.key || !continuer.key) {
        this.skip();
      }
    });

    afterEach(async function() {
      if (apos) {
        await t.destroy(apos);
        apos = null;
      }
    });

    it('records a tool transcript on anthropic', async function() {
      apos = await createFor(recorder);
      const req = apos.task.getReq();
      const result = await apos.ai.generate(
        req,
        'call the echo tool with value "hi"',
        {
          effort: 'low',
          tools: [ 'echo' ],
          maxTokens: recorder.maxTokens,
          cache: false
        }
      );
      record(apos, req, result, { messages: result.messages.length });
      assert.equal(result.finishReason, 'stop');
      assert(result.steps.find((entry) => entry.toolCall.name === 'echo'));
      transcript = result.messages;
    });

    it('continues it with tools on google', async function() {
      // Nothing to continue when the recording case skipped or failed
      if (!transcript) {
        this.skip();
      }
      apos = await createFor(continuer);
      const req = apos.task.getReq();
      const result = await apos.ai.generate(
        req,
        'now call the echo tool with value "bye"',
        {
          messages: transcript,
          effort: 'low',
          tools: [ 'echo' ],
          maxTokens: continuer.maxTokens,
          cache: false
        }
      );
      record(apos, req, result, { text: result.text.slice(0, 80) });
      assert.equal(result.finishReason, 'stop');
      assert.equal(result.provider, continuer.name);
    });
  });
});

// Non-repeating prose of about `chars` characters: repetitive text
// tokenizes densely, so numbered sentences keep the count honest
function filler(chars) {
  const sentences = [];
  for (let i = 0; sentences.join(' ').length < chars; i++) {
    sentences.push(`Item ${i}: the editor relates widget ${i * 7} to page ${i * 11} through template ${i % 13}.`);
  }
  return sentences.join(' ');
}
