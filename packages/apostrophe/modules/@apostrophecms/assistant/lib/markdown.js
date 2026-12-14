// Replies are Markdown. They are rendered on the server and sanitized
// against an allow list before the panel shows them, since model text is
// untrusted: it can repeat anything a document it read contains. The stored
// transcript keeps the raw text, which is what the next request replays.
// The editor's own messages are not Markdown: the panel shows them as
// typed (`ui/apos/universal/message.js`).
//
// A mention token, `@[title](kind:_id)`, becomes a chip after sanitizing,
// so no text can make one: each token is set aside as a placeholder of
// private-use characters, which the input can't carry, and comes back as a
// chip only for a document the server checked. Only in text: a token inside
// an attribute (a link's title, say) comes back as its title alone, so a
// chip's markup never lands inside a tag.

const { replaceMentions } = require('../ui/apos/universal/message.js');

const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'strong', 'em', 'del', 'code', 'pre', 'blockquote',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a',
  'table', 'thead', 'tbody', 'tr', 'th', 'td'
];

// The allow list in the model's words, and how a reply names a document
const REPLY_SECTION = [
  'Replies are Markdown. The panel shows paragraphs, headings, bold, italic, strikethrough, ' +
    'inline code and code blocks, quotes, lists, tables, horizontal rules and links (http, ' +
    'https and mailto, opening in a new browser tab); images and HTML tags are dropped.',
  'Write every page, piece or image a reply lists or reports on as @[title](kind:_id), kind ' +
    'being page, piece or image and _id the one the tools gave; only the document on the ' +
    'user\'s screen goes by its title alone. The user sees only the title, as a chip that ' +
    'opens the document: the one way an id goes in a reply.'
].join('\n');

const PLACEHOLDER = /\uE000(\d+)\uE001/g;
const PRIVATE = /[\uE000\uE001]/g;

const SANITIZE = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: [ 'href', 'title', 'target', 'rel' ],
    th: [ 'align' ],
    td: [ 'align' ]
  },
  allowedSchemes: [ 'http', 'https', 'mailto' ],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard'
};

// The sanitizer's `transformTags` for one reply: in every attribute, each
// placeholder becomes its token's title, as plain text the sanitizer
// escapes, so the placeholders left afterwards are all in text
function getTransformTags(tokens) {
  const clean = (attribs) => Object.fromEntries(Object.entries(attribs)
    .map(([ name, value ]) => [
      name,
      String(value)
        .replace(PLACEHOLDER, (placeholder, index) => tokens[index]?.title ?? '')
        .replace(PRIVATE, '')
    ]));
  return {
    '*': (tagName, attribs) => ({
      tagName,
      attribs: clean(attribs)
    }),
    // A link in a reply leaves the editing session
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...clean(attribs),
        target: '_blank',
        rel: 'noopener noreferrer'
      }
    })
  };
}

module.exports = (self) => {
  return {
    // `marked` is an ES module: loaded once the assistant is active
    async loadMarkdown() {
      const { Marked } = await import('marked');
      self.markdown = new Marked({
        async: false,
        gfm: true,
        breaks: true
      });
    },

    // The instructions' section on what a reply can show
    getReplySection() {
      return REPLY_SECTION;
    },

    /**
     * Markdown as sanitized HTML, each token of a document in `mentions` a
     * chip: a link to the document's page when it has one, else a button
     * that opens its editor. Any other token is its title.
     *
     * @param {string} text
     * @param {object} [options]
     * @param {object[]} [options.mentions] Checked documents, `{ _id, type,
     *   kind, title, url? }`.
     * @returns {string}
     */
    renderMarkdown(text, { mentions = [] } = {}) {
      if (!text) {
        return '';
      }
      const byId = new Map();
      for (const mention of mentions) {
        byId.set(getKey(mention._id), mention);
        // A bare document id was read in the request's locale
        const [ aposDocId ] = mention._id.split(':');
        if (!byId.has(aposDocId)) {
          byId.set(aposDocId, mention);
        }
      }
      const tokens = [];
      const marked = replaceMentions(text.replace(PRIVATE, ''), ({ title, id }) => {
        tokens.push({
          title,
          mention: byId.get(getKey(id))
        });
        return `\uE000${tokens.length - 1}\uE001`;
      });
      const html = self.apos.modules['@apostrophecms/rich-text-widget']
        .sanitizeHtml(self.markdown.parse(marked), {
          ...SANITIZE,
          transformTags: getTransformTags(tokens)
        });
      return html.replace(PLACEHOLDER, (placeholder, index) => {
        return tokens[index] ? renderChip(tokens[index]) : '';
      });
    }
  };

  // A reply may name a document by any form of its id: what counts is its
  // document id and locale, as the harness's `findDraft` reads one
  function getKey(_id) {
    const [ aposDocId, locale ] = _id.split(':');
    return locale ? `${aposDocId}:${locale}` : aposDocId;
  }

  function renderChip({ title, mention }) {
    const escape = self.apos.util.escapeHtml;
    if (!mention) {
      return escape(title);
    }
    const label = `<span class="apos-assistant-chip__title">${escape(mention.title)}</span>`;
    const attributes = 'class="apos-assistant-chip apos-assistant-chip--action" ' +
      'data-apos-test="assistant-chip" ' +
      `data-kind="${escape(mention.kind)}" ` +
      `title="${escape(mention.title)}"`;
    return mention.url
      ? `<a ${attributes} href="${escape(mention.url)}">${label}</a>`
      : `<button type="button" ${attributes} data-id="${escape(mention._id)}" ` +
        `data-type="${escape(mention.type)}">${label}</button>`;
  }
};
