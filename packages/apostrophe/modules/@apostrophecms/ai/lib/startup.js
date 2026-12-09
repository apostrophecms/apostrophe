// Everything that runs once at boot and kills the process on a bad
// configuration: option validation, provider activation and the tool
// registry's activation pass.

const startCase = require('lodash/startCase');
const {
  NAMED_ASPECTS, QUALITIES, TOOL_KINDS, ENTRY_KEYS, RESERVED_SETTING_NAMES,
  ADAPTER_DESCRIBES
} = require('./constants');
const {
  isObject, parseAspect, oneOf, startupFail: fail
} = require('./util');

module.exports = (self) => {
  return {
    // Activate every configured provider entry: instantiate the adapter
    // it names with the entry's config, validate it, merge the entry's
    // service description over the adapter's declared data, then build
    // the effort routing table. An entry's key prefers the environment:
    // the variable named by its envKey (the entry's own over the
    // adapter's default) overrides the configured apiKey, which may also
    // be a function, resolved per request. An aliased entry of a dialect
    // adapter gets none of the adapter's models, effort rows or envKey.
    async activateProviders() {
      const {
        providers = {}, effort = {}, image
      } = self.options;

      self.active = false;

      for (const [ name, entry ] of Object.entries(providers)) {
        const adapterName = entry.adapter || name;
        const adapter = self.getAdapter(adapterName);
        if (!adapter) {
          fail(`"providers.${name}" names unknown adapter "${adapterName}"`);
        }
        if (typeof adapter.validate !== 'function') {
          fail(`adapter "${adapterName}" does not implement validate()`);
        }
        const describes = adapter.describes || 'service';
        if (!ADAPTER_DESCRIBES.includes(describes)) {
          fail(`adapter "${adapterName}" "describes" must be one of: ${ADAPTER_DESCRIBES.join(', ')}`);
        }
        const aliased = adapterName !== name;
        // An aliased entry of a dialect is another service: it takes the
        // dialect alone, and its models and key are its own
        const ownService = aliased && (describes === 'dialect');
        const envKey = ownService
          ? entry.envKey
          : entry.envKey || adapter.envKey;
        const envApiKey = envKey && process.env[envKey];
        const settings = self.resolveSettings(name, adapter, entry);
        const instance = {
          ...adapter,
          provider: name,
          apiKey: envApiKey || entry.apiKey,
          baseUrl: entry.baseUrl || adapter.baseUrl,
          ...settings
        };
        if (!self.mockMode) {
          await instance.validate();
        }
        self.providers[name] = {
          name,
          adapterName,
          adapter: instance,
          capabilities: {
            ...adapter.capabilities,
            ...entry.capabilities
          },
          models: self.mergeModels(ownService ? {} : adapter.models, entry.models),
          // The settings that change a request's price, copied onto
          // every usage record of this provider
          usageSettings: Object.fromEntries(Object.entries(settings)
            .filter(([ key ]) => adapter.settings[key].usage)),
          // The adapter's effort rows are the defaults of its native
          // entry: an aliased entry routes by its own rows alone
          effort: aliased
            ? { ...entry.effort }
            : {
              ...adapter.effort,
              ...entry.effort
            }
        };
        self.validateAspects(name, self.providers[name].models);
      }

      if (Object.keys(providers).length &&
        !self.providers[self.defaultProvider]) {
        fail('no default provider is available; name one with the "provider" option');
      }

      for (const [ level, row ] of Object.entries(effort.levels || {})) {
        if (!self.providers[row.provider]) {
          fail(`"effort.levels.${level}" references unconfigured provider "${row.provider}"`);
        }
      }
      if (image) {
        if (!self.providers[image.provider]) {
          fail(`"image" references unconfigured provider "${image.provider}"`);
        }
        if (!self.providers[image.provider].capabilities.image) {
          fail(`"image" references provider "${image.provider}" which does not declare the "image" capability`);
        }
      }

      self.effortTable = self.buildEffortTable();
      if (self.defaultProvider && !self.effortTable[self.effortDefault]) {
        fail(`the default effort level "${self.effortDefault}" resolves to no routing entry; add it to "effort.levels" or configure a default provider whose adapter declares it`);
      }

      self.active = Object.keys(self.providers).length > 0 ||
        self.mockMode;
    },
    // Resolve the entry keys the entry's adapter declares beyond the
    // standard set — its `settings` map, { key: { envKey, usage } } —
    // against the entry and the environment, the variable's value
    // winning over the entry's like the api key does. The declaration is
    // also the whitelist: an entry key that is neither standard nor
    // declared fails the boot, so a typo dies here instead of riding
    // silently past the provider call. Returns the resolved values; they
    // land on the adapter instance beside apiKey and baseUrl, which is
    // what the reserved-name check protects. A setting declared with
    // `usage: true` changes the price of a request, so its value is also
    // reported on every usage record.
    resolveSettings(providerName, adapter, entry) {
      const settings = adapter.settings || {};
      for (const [ key, declared ] of Object.entries(settings)) {
        if (RESERVED_SETTING_NAMES.includes(key)) {
          fail(`adapter "${adapter.name}" declares reserved setting "${key}"`);
        }
        if (!isObject(declared)) {
          fail(`adapter "${adapter.name}" setting "${key}" must be an object like { envKey }`);
        }
        if (declared.envKey !== undefined && typeof declared.envKey !== 'string') {
          fail(`adapter "${adapter.name}" setting "${key}": "envKey" must be a string`);
        }
        if (declared.usage !== undefined && typeof declared.usage !== 'boolean') {
          fail(`adapter "${adapter.name}" setting "${key}": "usage" must be a boolean`);
        }
      }
      for (const key of Object.keys(entry)) {
        if (!ENTRY_KEYS.includes(key) && !Object.hasOwn(settings, key)) {
          fail(`"providers.${providerName}.${key}" is neither a standard entry key nor a setting of adapter "${adapter.name}"`);
        }
      }
      const resolved = {};
      for (const [ key, declared ] of Object.entries(settings)) {
        const value = (declared.envKey && process.env[declared.envKey]) ||
          entry[key];
        if (value === undefined) {
          continue;
        }
        if (typeof value !== 'string') {
          fail(`"providers.${providerName}.${key}" must be a string`);
        }
        resolved[key] = value;
      }
      return resolved;
    },
    // The routing table: the default provider's rows are the base,
    // the project's "effort.levels" replace it level by level
    buildEffortTable() {
      const table = {};
      const base = self.providers[self.defaultProvider];
      if (base) {
        for (const [ level, row ] of Object.entries(base.effort)) {
          table[level] = {
            ...row,
            provider: base.name
          };
        }
      }
      for (const [ level, row ] of Object.entries(self.options.effort?.levels || {})) {
        table[level] = { ...row };
      }
      return table;
    },
    // Validate every registered tool definition (the shape is
    // documented on addTool) and replace it in the registry with its
    // activated canonical form, `handler` always a callable. A
    // 'moduleName:methodName' reference is resolved here, which is why
    // activation waits for "apostrophe:ready": every module's init has
    // run by then, so references resolve and overrides are settled
    // regardless of registration order. The registry is frozen
    // afterwards.
    activateTools() {
      for (const name of self.removedTools) {
        delete self.tools[name];
      }
      for (const [ name, tool ] of Object.entries(self.tools)) {
        self.tools[name] = activate(tool, `tool "${name}"`);
      }
      self.toolList = Object.values(self.tools);
      self.toolsByTag = new Map();
      for (const tool of self.toolList) {
        for (const tag of tool.tags) {
          const tools = self.toolsByTag.get(tag);
          if (tools) {
            tools.push(tool);
          } else {
            self.toolsByTag.set(tag, [ tool ]);
          }
        }
      }
      self.toolsActive = true;

      function activate(tool, name) {
        if (typeof tool.description !== 'string' || !tool.description) {
          fail(`${name}: "description" must be a non-empty string`);
        }
        if (tool.label !== undefined &&
          (typeof tool.label !== 'string' || !tool.label)) {
          fail(`${name}: "label" must be a non-empty string`);
        }
        if (tool.tags !== undefined && (!Array.isArray(tool.tags) ||
          tool.tags.some(tag => typeof tag !== 'string' || !tag))) {
          fail(`${name}: "tags" must be an array of tag strings`);
        }
        const input = typeof tool.input === 'function'
          ? tool.input()
          : tool.input;
        if (!isObject(input) || input.type !== 'object') {
          fail(`${name}: "input" must be a JSON Schema with an object root`);
        }
        let validateArgs;
        try {
          validateArgs = self.ajvArgs.compile(input);
        } catch (e) {
          fail(`${name}: "input" is not a valid JSON Schema: ${e.message}`);
        }
        let validateResult;
        if (tool.schema !== undefined) {
          if (!isObject(tool.schema) || tool.schema.type !== 'object') {
            fail(`${name}: "schema" must be a JSON Schema with an object root`);
          }
          try {
            validateResult = self.ajv.compile(tool.schema);
          } catch (e) {
            fail(`${name}: "schema" is not a valid JSON Schema: ${e.message}`);
          }
        }
        const kind = tool.kind === undefined ? 'action' : tool.kind;
        if (!TOOL_KINDS.includes(kind)) {
          fail(`${name}: "kind" must be ${oneOf(TOOL_KINDS)}`);
        }
        if (tool.maxResultChars !== undefined &&
          (!Number.isInteger(tool.maxResultChars) || tool.maxResultChars < 1)) {
          fail(`${name}: "maxResultChars" must be a positive integer`);
        }
        if (tool.summary !== undefined && typeof tool.summary !== 'function') {
          fail(`${name}: "summary" must be a function`);
        }
        return {
          name: tool.name,
          label: tool.label || startCase(tool.name),
          ...(tool.summary && { summary: tool.summary }),
          description: tool.description,
          tags: tool.tags || [],
          input,
          validateArgs,
          schema: tool.schema,
          validateResult,
          maxResultChars: tool.maxResultChars,
          kind,
          handler: resolveHandler(tool.handler, name)
        };
      }

      // The handler option → the callable the loop runs, resolving a
      // 'moduleName:methodName' reference against the named module
      function resolveHandler(value, name) {
        if (typeof value === 'function') {
          return value;
        }
        if (typeof value !== 'string') {
          fail(`${name}: "handler" must be a function or a "moduleName:methodName" string`);
        }
        const [ moduleName, methodName, ...rest ] = value.split(':');
        if (!moduleName || !methodName || rest.length) {
          fail(`${name}: handler "${value}" must name a module and a method, like "moduleName:methodName"`);
        }
        // Own-property checks: a reference must never resolve
        // through the prototype chain ('constructor', 'toString', …)
        if (!Object.hasOwn(self.apos.modules, moduleName)) {
          fail(`${name}: handler names unknown module "${moduleName}"`);
        }
        const module = self.apos.modules[moduleName];
        if (!Object.hasOwn(module, methodName) ||
          typeof module[methodName] !== 'function') {
          fail(`${name}: handler names unknown method "${methodName}" of "${moduleName}"`);
        }
        return (req, args) => module[methodName](req, args);
      }
    },
    // Fail startup when a model's declared image `aspects` are
    // malformed. resolveAspect (aspect.js) trusts these to be
    // well-formed 'W:H' strings at call time, so a bad declaration is
    // caught here, once, rather than surfacing as a caller-facing error
    // on a real call.
    validateAspects(providerName, models) {
      for (const [ model, meta ] of Object.entries(models)) {
        if (meta.aspects === undefined) {
          continue;
        }
        if (!Array.isArray(meta.aspects) || !meta.aspects.length) {
          fail(`"providers.${providerName}" model "${model}": "aspects" must be a non-empty array of "W:H" ratios`);
        }
        for (const aspect of meta.aspects) {
          if (!parseAspect(aspect)) {
            fail(`"providers.${providerName}" model "${model}" declares an invalid aspect "${aspect}"; use a "W:H" ratio`);
          }
        }
      }
    },
    // Union of the adapter's and the entry's model metadata,
    // merged per model id with the entry's fields winning
    mergeModels(adapterModels = {}, entryModels = {}) {
      const models = {};
      for (const id of Object.keys({
        ...adapterModels,
        ...entryModels
      })) {
        models[id] = {
          ...adapterModels[id],
          ...entryModels[id]
        };
      }
      return models;
    },
    // Validate the shape of the module options, naming the offending
    // entry. Checks that need the adapter registry (unknown adapters,
    // dangling routing references, effort levels with no row) happen
    // later, at activation.
    validateOptions(options) {
      function checkString(value, name) {
        if (value !== undefined && typeof value !== 'string') {
          fail(`"${name}" must be a string`);
        }
      }
      function checkEffortRow(row, name, { provider = false } = {}) {
        if (!isObject(row)) {
          fail(`"${name}" must be an object like { provider, model }`);
        }
        if (provider && typeof row.provider !== 'string') {
          fail(`"${name}.provider" must be a string`);
        }
        if (typeof row.model !== 'string') {
          fail(`"${name}.model" must be a string`);
        }
        checkString(row.reasoning, `${name}.reasoning`);
        checkString(row.description, `${name}.description`);
      };

      const {
        providers, provider, effort, image, maxSteps, mock, mockImage,
        usageMetadata, retryAttempts, retryBaseDelay, retryMaxElapsed,
        jobExpireAfter, jobPollInterval
      } = options;

      if (!isObject(providers)) {
        fail('"providers" must be an object of provider entries');
      }
      for (const [ name, entry ] of Object.entries(providers)) {
        if (!isObject(entry)) {
          fail(`"providers.${name}" must be an object`);
        }
        if (entry.apiKey !== undefined &&
          typeof entry.apiKey !== 'string' &&
          typeof entry.apiKey !== 'function') {
          fail(`"providers.${name}.apiKey" must be a string or a function returning one`);
        }
        checkString(entry.envKey, `providers.${name}.envKey`);
        checkString(entry.baseUrl, `providers.${name}.baseUrl`);
        checkString(entry.adapter, `providers.${name}.adapter`);
        if (entry.models !== undefined) {
          if (!isObject(entry.models)) {
            fail(`"providers.${name}.models" must be an object of model entries`);
          }
          for (const [ model, info ] of Object.entries(entry.models)) {
            if (!isObject(info)) {
              fail(`"providers.${name}.models.${model}" must be an object`);
            }
          }
        }
        if (entry.effort !== undefined) {
          if (!isObject(entry.effort)) {
            fail(`"providers.${name}.effort" must be an object of effort rows`);
          }
          for (const [ level, row ] of Object.entries(entry.effort)) {
            // The provider is implicit (the entry itself), rows carry model
            checkEffortRow(row, `providers.${name}.effort.${level}`);
          }
        }
        if (entry.capabilities !== undefined) {
          if (!isObject(entry.capabilities)) {
            fail(`"providers.${name}.capabilities" must be an object`);
          }
          for (const [ capability, value ] of Object.entries(entry.capabilities)) {
            if (typeof value !== 'boolean') {
              fail(`"providers.${name}.capabilities.${capability}" must be a boolean`);
            }
          }
        }
      }

      checkString(provider, 'provider');
      if (provider && !providers[provider]) {
        fail(`"provider" names "${provider}" which is not a configured provider`);
      }
      if (!provider && Object.keys(providers).length > 1) {
        fail('"provider" must name the default provider when several providers are configured');
      }

      if (effort !== undefined) {
        if (!isObject(effort)) {
          fail('"effort" must be an object like { default, levels }');
        }
        checkString(effort.default, 'effort.default');
        if (effort.levels !== undefined) {
          if (!isObject(effort.levels)) {
            fail('"effort.levels" must be an object of routing entries');
          }
          for (const [ level, row ] of Object.entries(effort.levels)) {
            checkEffortRow(row, `effort.levels.${level}`, { provider: true });
          }
        }
      }

      if (image !== undefined) {
        checkEffortRow(image, 'image', { provider: true });
        if (image.aspect !== undefined &&
          !Object.hasOwn(NAMED_ASPECTS, image.aspect) &&
          !parseAspect(image.aspect)) {
          fail('"image.aspect" must be "square", "portrait", "landscape" or a "W:H" ratio');
        }
        if (image.quality !== undefined &&
          !QUALITIES.includes(image.quality)) {
          fail('"image.quality" must be "low", "medium" or "high"');
        }
        // Inline model metadata on the routing entry participates in
        // aspect resolution, so it gets the same startup vetting as a
        // declared model's
        if (image.aspects !== undefined && (
          !Array.isArray(image.aspects) || !image.aspects.length ||
          image.aspects.some((aspect) => !parseAspect(aspect))
        )) {
          fail('"image.aspects" must be a non-empty array of "W:H" ratios');
        }
      }

      if (!Number.isInteger(maxSteps) || maxSteps < 1) {
        fail('"maxSteps" must be a positive integer');
      }

      if (mock !== undefined && typeof mock !== 'function') {
        fail('"mock" must be a function');
      }

      if (mockImage !== undefined && typeof mockImage !== 'function') {
        fail('"mockImage" must be a function');
      }

      if (usageMetadata !== undefined && !isObject(usageMetadata)) {
        fail('"usageMetadata" must be an object');
      }

      for (const [ name, value ] of Object.entries({
        retryAttempts,
        retryBaseDelay,
        retryMaxElapsed,
        jobPollInterval
      })) {
        if (!Number.isInteger(value) || value < 1) {
          fail(`"${name}" must be a positive integer`);
        }
      }

      if (!Number.isInteger(jobExpireAfter) || jobExpireAfter < 0) {
        fail('"jobExpireAfter" must be a non-negative integer');
      }
    }
  };
};
