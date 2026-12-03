// Shown under the `mcp` heading while the MCP server is off
const MCP_OFF = 'The MCP server is off, so this lists every tool tagged for it. ' +
  'Once it is on, it leaves out agent tools, and publishing tools when its ' +
  '`publish` option is false.';

module.exports = (self) => {
  // The tools a door lists to its clients. For `mcp`, the MCP server's own
  // list, which leaves out some the door selects; while the server is off,
  // the door's selection, with a note saying so
  function getListedTools(door) {
    if (door !== 'mcp') {
      return { tools: self.getDoorTools(door) };
    }
    const mcp = self.getMcp();
    return mcp
      ? { tools: [ ...mcp.getTools().values() ] }
      : {
        tools: self.getDoorTools(door),
        note: MCP_OFF
      };
  }

  return {
    'list-tools': {
      usage: 'List the AI tools a door sends the model, with the size of each definition.\n' +
        'Usage: node app @apostrophecms/harness:list-tools [--door=assistant|mcp]\n' +
        'Without --door, every door is listed. For mcp, the tools the MCP server ' +
        'lists to clients.',
      task(argv) {
        const doors = argv.door ? [ argv.door ] : self.getDoorNames();
        const lines = [];
        for (const door of doors) {
          const { tools, note } = getListedTools(door);
          const sizes = tools.map(getDefinitionSize);
          const total = sizes.reduce((sum, size) => sum + size, 0);
          lines.push(
            `# ${door}: ${tools.length} tools, definitions ${total} characters`,
            ...(note ? [ note ] : []),
            ''
          );
          tools.forEach((tool, i) => {
            const input = inputLines(tool.input);
            lines.push(
              `## ${tool.name} [${tool.kind || 'action'}] ${(tool.tags || []).join(', ')}, ` +
                `definition ${sizes[i]} characters`,
              tool.description,
              ...(input.length ? input : [ '(no input)' ]),
              ''
            );
          });
        }
        // eslint-disable-next-line no-console
        console.log(lines.join('\n'));
      }
    },
    'print-instructions': {
      usage: 'Print the instructions a door sends the model, with their size.\n' +
        'Usage: node app @apostrophecms/harness:print-instructions [--door=assistant|mcp]\n' +
        'Without --door, every door is printed. Each door adds its own sections after them.',
      task(argv) {
        const doors = argv.door ? [ argv.door ] : self.getDoorNames();
        const printed = doors.map(door => {
          if (!self.getDoorNames().includes(door)) {
            throw self.apos.error('invalid', `unknown door "${door}"`);
          }
          const req = self.withDoor(self.apos.task.getReq(), {
            door,
            lockId: 'print-instructions',
            requestId: 'print-instructions'
          });
          const instructions = self.getInstructions(req);
          return [
            `# ${door}: ${instructions.length} characters, before the door's own sections`,
            '',
            instructions
          ].join('\n');
        });
        // eslint-disable-next-line no-console
        console.log(printed.join('\n\n'));
      }
    }
  };
};

// What the model receives of a tool on every request: its name,
// description and input schema
function getDefinitionSize(tool) {
  return JSON.stringify({
    name: tool.name,
    description: tool.description,
    input: tool.input
  }).length;
}

// One line per input property, `*` marking the required ones, listed values
// and bounds included; nested objects indented below their parent
function inputLines(schema, indent = 0) {
  const pad = '  '.repeat(indent);
  const lines = [];
  for (const [ name, property ] of Object.entries(schema?.properties || {})) {
    const required = (schema.required || []).includes(name) ? '*' : '';
    lines.push(`${pad}- ${name}${required}: ${summary(property)}`);
    const nested = (property.type === 'array') ? property.items : property;
    if (nested?.properties) {
      lines.push(...inputLines(nested, indent + 1));
    }
  }
  return lines;
}

function summary(property) {
  const type = (property.type === 'array')
    ? `array of ${property.items?.type || 'any'}`
    : (property.type || 'any');
  const values = property.enum || property.items?.enum;
  const notes = [
    values && `one of ${values.join(', ')}`,
    (property.default !== undefined) && `default ${JSON.stringify(property.default)}`
  ].filter(Boolean);
  return [
    type,
    notes.length && `(${notes.join('; ')})`,
    property.description && `: ${property.description}`
  ].filter(Boolean).join(' ');
}
