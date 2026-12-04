// The harness's tools on the AI engine, and the toolset each door selects.

// The tags each door selects, and those it refuses whatever else a tool
// carries: `content` is the one tag both doors share, a browser tool never
// reaches the MCP server and an MCP tool never reaches the assistant.
// `refuseKinds` names the kinds of tool a door never gets, whatever its
// tags: an MCP client brings its own model, so no agent tool, one that runs
// Apostrophe's own AI on the site's budget. A type's `aiHow` is for both
// doors; `howOption` names the type option holding the door's own
// procedure for it. `publishOption` names the harness option that lets the
// door's models publish
const DOORS = {
  assistant: {
    tags: [ 'content', 'assistant' ],
    refuse: [ 'mcp' ],
    refuseKinds: [],
    howOption: 'aiHowAssistant',
    publishOption: 'publishAssistant'
  },
  mcp: {
    tags: [ 'content', 'mcp' ],
    refuse: [ 'assistant', 'browser' ],
    refuseKinds: [ 'agent' ],
    howOption: 'aiHowMcp',
    publishOption: 'publishMcp'
  }
};

// Tools that publish a draft explicitly. A door whose publish option is
// false never gets them. A tool that publishes must be named here, or the
// option would not hold it back. Writes to a type that is live on save
// still go live: that is the type's doing, not a publish
const PUBLISHING = new Set([ 'publish_document' ]);

const readTools = require('./read-tools');
const writeTools = require('./write-tools');

const { BUDGETS } = readTools;

module.exports = (self) => {
  function getDoor(door) {
    if (!Object.hasOwn(DOORS, door)) {
      throw self.apos.error('invalid', `unknown door "${door}"`);
    }
    return DOORS[door];
  }

  return {
    // Registers the harness's tools on the engine, each tagged `content`
    addTools() {
      for (const tool of [ ...readTools(self), ...writeTools(self) ]) {
        self.apos.ai.addTool({
          ...tool,
          tags: [ 'content', ...(tool.tags || []) ]
        });
      }
    },

    /**
     * A read's budget, in characters of the serialized result: `document`
     * for a document read, whoever serves it.
     *
     * @param {string} name
     * @returns {number}
     */
    getReadBudget(name) {
      return BUDGETS[name];
    },

    // The names of the doors the harness knows
    getDoorNames() {
      return Object.keys(DOORS);
    },

    /**
     * The tool definitions a door gets, as registered after activation:
     * the harness's tools and the door's own, less the kinds the door
     * refuses and, when its publish option is false, the publishing tools.
     * The one list of a door's tools: a door lists and runs these and no
     * others. Throws `invalid` for an unknown door.
     *
     * @param {string} door `assistant` or `mcp`.
     * @returns {object[]}
     */
    getDoorTools(door) {
      const selection = getDoor(door);
      const publish = self.canDoorPublish(door);
      return self.apos.ai.getTools({ tags: selection.tags })
        .filter(tool => !tool.tags?.some(tag => selection.refuse.includes(tag)))
        .filter(tool => !selection.refuseKinds.includes(tool.kind))
        .filter(tool => publish || !PUBLISHING.has(tool.name))
        .sort((one, two) => one.name.localeCompare(two.name));
    },

    /**
     * Whether the door's models may publish drafts explicitly: the door's
     * publish option (`publishAssistant`, `publishMcp`). Only the site's
     * switch: each publish also needs the user's permission. Throws
     * `invalid` for an unknown door.
     *
     * @param {string} door `assistant` or `mcp`.
     * @returns {boolean}
     */
    canDoorPublish(door) {
      return self.options[getDoor(door).publishOption];
    },

    // Each door's publish option is a boolean
    validatePublishOptions() {
      for (const { publishOption } of Object.values(DOORS)) {
        if (typeof self.options[publishOption] !== 'boolean') {
          throw new Error(
            `The "@apostrophecms/harness" module's ${publishOption} option must be a boolean.`
          );
        }
      }
    }
  };
};

module.exports.DOORS = DOORS;
module.exports.PUBLISHING = PUBLISHING;
