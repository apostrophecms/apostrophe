const { Parser } = require('htmlparser2');

module.exports = (self) => {
  return {
    // Records in `drops` (see `convert` in `@apostrophecms/schema`) the
    // markup a save of the rich text `html` at `path` removed, `sanitized`
    // being what it kept, as one `invalid` drop naming it
    addMarkupDrop(drops, path, html, sanitized) {
      const dropped = self.getMarkupDrops(html, sanitized);
      if (dropped.length) {
        drops.push({
          path,
          reason: 'invalid',
          message: `The save removed markup this rich text does not keep: ${dropped.join(', ')}.`
        });
      }
    },

    // The markup a save of `html` dropped, `sanitized` being what it kept:
    // tags (`h1`), classes (`p.lead`), inline style properties
    // (`span style "color"`) and attributes (`a "onclick"`), each listed
    // once, in the order `html` first uses them. Compares counts, so a
    // difference in how the same markup is written is no drop.
    getMarkupDrops(html, sanitized) {
      // Markup the save kept as given, as stored rich text resaved is
      if (html === sanitized) {
        return [];
      }
      const given = countMarkup(html);
      const kept = countMarkup(sanitized);
      return [ ...given.keys() ].filter(key => given.get(key) > (kept.get(key) || 0));

      // How many times `markup` uses each tag, class, style property and
      // attribute
      function countMarkup(markup) {
        const counts = new Map();
        const add = key => counts.set(key, (counts.get(key) || 0) + 1);
        const parser = new Parser({
          onopentag(tag, attributes) {
            add(tag);
            for (const [ name, value ] of Object.entries(attributes)) {
              if (name === 'class') {
                value.split(/\s+/).filter(Boolean).forEach(className => add(`${tag}.${className}`));
              } else if (name === 'style') {
                value.split(';')
                  .map(declaration => declaration.split(':')[0].trim().toLowerCase())
                  .filter(Boolean)
                  .forEach(property => add(`${tag} style "${property}"`));
              } else {
                add(`${tag} "${name}"`);
              }
            }
          }
        }, { decodeEntities: true });
        parser.end((typeof markup === 'string') ? markup : '');
        return counts;
      }
    }
  };
};
