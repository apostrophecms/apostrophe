const assert = require('assert');
const { execFileSync } = require('child_process');
const { isBuiltin } = require('module');
const path = require('path');
const sinon = require('sinon');

describe('sanitizeHtml', function() {
  let sanitizeHtml;
  it('should be successfully initialized', function() {
    sanitizeHtml = require('../index.js');
  });
  describe('custom escaping', function() {
    function escapeForXml(text, quote) {
      let escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      if (quote) {
        escaped = escaped.replace(/"/g, '&quot;');
      }
      return escaped;
    }

    it('should use a custom escaper for attribute values and text', function() {
      const escapeHtml = sinon.spy(escapeForXml);
      assert.equal(sanitizeHtml('<p title="a &amp; b &gt; c &quot;d&quot;">a &amp; b &gt; c</p>', {
        allowedAttributes: { p: [ 'title' ] },
        escapeHtml
      }), '<p title="a &amp; b > c &quot;d&quot;">a &amp; b > c</p>');
      sinon.assert.calledWithExactly(escapeHtml, 'a & b > c "d"', true);
      assert.equal(escapeHtml.getCalls().filter(call => !call.args[1]).map(call => call.args[0]).join(''), 'a & b > c');
    });

    it('should use the custom escaper for escaped disallowed tags and preserved attributes', function() {
      const escapeHtml = sinon.spy(escapeForXml);
      sanitizeHtml('<widget title="a &gt; b">c &gt; d</widget>', {
        allowedTags: [],
        disallowedTagsMode: 'escape',
        preserveEscapedAttributes: true,
        escapeHtml
      });
      sinon.assert.calledWithExactly(escapeHtml, 'a > b', true);
      sinon.assert.calledWithExactly(escapeHtml, '>', false);
      assert(escapeHtml.getCalls().some(call => call.args[0].startsWith('<widget')));
    });

    it('should use the custom escaper before textFilter', function() {
      const textFilter = sinon.spy(text => text);
      assert.equal(sanitizeHtml('<p>a &gt; b</p>', {
        escapeHtml: escapeForXml,
        textFilter
      }), '<p>a > b</p>');
      assert.equal(textFilter.getCalls().map(call => call.args[0]).join(''), 'a > b');
      assert(textFilter.getCalls().every(call => call.args[1] === 'p'));
    });

    it('should not change escaping for subsequent calls', function() {
      sanitizeHtml('<p>a &gt; b</p>', { escapeHtml: escapeForXml });
      assert.equal(sanitizeHtml('<p>a &gt; b</p>'), '<p>a &gt; b</p>');
    });

    it('should reject a non-function escaper', function() {
      for (const escapeHtml of [ null, false, 'escape', {} ]) {
        assert.throws(() => sanitizeHtml('<p>text</p>', { escapeHtml }), {
          name: 'TypeError',
          message: 'escapeHtml must be a function'
        });
      }
    });

    it('should reject a non-string result', function() {
      assert.throws(() => sanitizeHtml('<p>text</p>', { escapeHtml: () => undefined }), {
        name: 'TypeError',
        message: 'escapeHtml must return a string'
      });
    });

    it('should propagate errors from the custom escaper', function() {
      const error = new Error('escaping failed');
      assert.throws(() => sanitizeHtml('<p>text</p>', {
        escapeHtml: () => {
          throw error;
        }
      }), err => err === error);
    });
  });
  it('should escape self closing tags', () => {
    assert.equal(sanitizeHtml('before <img src="test.png" /> after', {
      disallowedTagsMode: 'escape',
      allowedTags: [],
      allowedAttributes: false
    }), 'before &lt;img src="test.png" /&gt; after');
  });
  it('should handle numbers as strings', () => {
    assert.equal(sanitizeHtml(5, {
      allowedTags: [ 'b', 'em', 'i', 's', 'small', 'strong', 'sub', 'sup', 'time', 'u' ],
      allowedAttributes: {},
      disallowedTagsMode: 'recursiveEscape'
    }), '5');
  });
  it('should pass through simple, well-formed markup', function() {
    assert.equal(sanitizeHtml('<div><p>Hello <b>there</b></p></div>'), '<div><p>Hello <b>there</b></p></div>');
  });
  it('should preserve col as a self closing tag', function() {
    assert.equal(
      sanitizeHtml(
        '<table><colgroup><col span="2"></colgroup></table>',
        {
          allowedTags: false,
          allowedAttributes: false
        }
      ),
      '<table><colgroup><col span="2" /></colgroup></table>'
    );
  });
  it('should not pass through any text outside html tag boundary since html tag is found and option is ON', function() {
    assert.equal(sanitizeHtml('Text before html tag<html><div><p>Hello <b>there</b></p></div></html>Text after html tag!P�X��[<p>paragraph after closing html</p>', {
      enforceHtmlBoundary: true
    }
    ), '<div><p>Hello <b>there</b></p></div>');
  });
  it('should pass through text outside html tag boundary since option is OFF', function() {
    assert.equal(sanitizeHtml('Text before html tag<html><div><p>Hello <b>there</b></p></div></html>Text after html tag!P�X��[<p>paragraph after closing html</p>', {
      enforceHtmlBoundary: false
    }
    ), 'Text before html tag<div><p>Hello <b>there</b></p></div>Text after html tag!P�X��[<p>paragraph after closing html</p>');
  });
  it('should pass through text outside html tag boundary since option is ON but html tag is not found', function() {
    assert.equal(sanitizeHtml('Text before div tag<div><p>Hello <b>there</b></p></div>Text after div tag!P�X��[<p>paragraph after closing div</p>', {
      enforceHtmlBoundary: true
    }
    ), 'Text before div tag<div><p>Hello <b>there</b></p></div>Text after div tag!P�X��[<p>paragraph after closing div</p>');
  });
  it('should pass through all markup if allowedTags and allowedAttributes are set to false', function() {
    assert.equal(sanitizeHtml('<div><wiggly worms="ewww">hello</wiggly></div>', {
      allowedTags: false,
      allowedAttributes: false
    }), '<div><wiggly worms="ewww">hello</wiggly></div>');
  });
  it('should not pass through any markup if allowedTags is set to undefined (falsy but not exactly false)', function() {
    assert.equal(sanitizeHtml('<div><wiggly worms="ewww">hello</wiggly></div>', {
      allowedTags: undefined
    }), 'hello');
  });
  it('should not pass through any markup if allowedTags is set to 0 (falsy but not exactly false)', function() {
    assert.equal(sanitizeHtml('<div><wiggly worms="ewww">hello</wiggly></div>', {
      allowedTags: 0
    }), 'hello');
  });
  it('should not pass through any markup if allowedTags is set to null (falsy but not exactly false)', function() {
    assert.equal(sanitizeHtml('<div><wiggly worms="ewww">hello</wiggly></div>', {
      allowedTags: null
    }), 'hello');
  });
  it('should not pass through any markup if allowedTags is set to empty string (falsy but not exactly false)', function() {
    assert.equal(sanitizeHtml('<div><wiggly worms="ewww">hello</wiggly></div>', {
      allowedTags: ''
    }), 'hello');
  });
  it('should respect text nodes at top level', function() {
    assert.equal(sanitizeHtml('Blah blah blah<p>Whee!</p>'), 'Blah blah blah<p>Whee!</p>');
  });
  it('should return an empty string when input is explicit "undefined"', function() {
    assert.equal(sanitizeHtml(undefined), '');
  });
  it('should return an empty string when input is explicit "null"', function() {
    assert.equal(sanitizeHtml(null), '');
  });
  it('should return an empty string when input is not provided', function() {
    assert.equal(sanitizeHtml(), '');
  });
  it('should return an empty string when input is an empty string', function() {
    assert.equal(sanitizeHtml(''), '');
  });
  it('should reject markup not allowlisted without destroying its text', function() {
    assert.equal(sanitizeHtml('<div><wiggly>Hello</wiggly></div>'), '<div>Hello</div>');
  });
  it('should escape markup not allowlisted', function() {
    assert.equal(sanitizeHtml('<div><wiggly>Hello</wiggly></div>', { disallowedTagsMode: 'escape' }), '<div>&lt;wiggly&gt;Hello&lt;/wiggly&gt;</div>');
  });
  it('should accept a custom list of allowed tags', function() {
    assert.equal(sanitizeHtml('<blue><red><green>Cheese</green></red></blue>', { allowedTags: [ 'blue', 'green' ] }), '<blue><green>Cheese</green></blue>');
  });
  it('should reject attributes not allowlisted', function() {
    assert.equal(sanitizeHtml('<a href="foo.html" whizbang="whangle">foo</a>'), '<a href="foo.html">foo</a>');
  });
  it('should accept a custom list of allowed attributes per element', function() {
    assert.equal(sanitizeHtml('<a href="foo.html" whizbang="whangle">foo</a>', { allowedAttributes: { a: [ 'href', 'whizbang' ] } }), '<a href="foo.html" whizbang="whangle">foo</a>');
  });
  it('should clean up unclosed img tags and p tags', function() {
    assert.equal(sanitizeHtml('<img src="foo.jpg"><p>Whee<p>Again<p>Wow<b>cool</b>', {
      allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'img' ])
    }), '<img src="foo.jpg" /><p>Whee</p><p>Again</p><p>Wow<b>cool</b></p>');
  });
  it('should reject hrefs that are not relative, ftp, http, https or mailto', function() {
    assert.equal(sanitizeHtml('<a href="http://google.com">google</a><a href="https://google.com">https google</a><a href="ftp://example.com">ftp</a><a href="mailto:test@test.com">mailto</a><a href="/relative.html">relative</a><a href="javascript:alert(0)">javascript</a>'), '<a href="http://google.com">google</a><a href="https://google.com">https google</a><a href="ftp://example.com">ftp</a><a href="mailto:test@test.com">mailto</a><a href="/relative.html">relative</a><a>javascript</a>');
  });
  it('should cope identically with capitalized attributes and tags and should tolerate capitalized schemes', function() {
    assert.equal(sanitizeHtml('<A HREF="http://google.com">google</a><a href="HTTPS://google.com">https google</a><a href="ftp://example.com">ftp</a><a href="mailto:test@test.com">mailto</a><a href="/relative.html">relative</a><a href="javascript:alert(0)">javascript</a>'), '<a href="http://google.com">google</a><a href="HTTPS://google.com">https google</a><a href="ftp://example.com">ftp</a><a href="mailto:test@test.com">mailto</a><a href="/relative.html">relative</a><a>javascript</a>');
  });
  it('should drop the content of script elements', function() {
    assert.equal(sanitizeHtml('<script>alert("ruhroh!");</script><p>Paragraph</p>'), '<p>Paragraph</p>');
  });
  it('should drop the content of style elements', function() {
    assert.equal(sanitizeHtml('<style>.foo { color: blue; }</style><p>Paragraph</p>'), '<p>Paragraph</p>');
  });
  it('should drop the content of textarea elements', function() {
    assert.equal(sanitizeHtml('<textarea>Nifty</textarea><p>Paragraph</p>'), '<p>Paragraph</p>');
  });
  it('should drop the content of option elements', function() {
    assert.equal(sanitizeHtml('<select><option>one</option><option>two</option></select><p>Paragraph</p>'), '<p>Paragraph</p>');
  });
  it('should drop the content of textarea elements but keep the closing parent tag, when nested', function() {
    assert.equal(sanitizeHtml('<p>Paragraph<textarea>Nifty</textarea></p>'), '<p>Paragraph</p>');
  });
  it('should drop the content of disallowed xmp elements rather than re-emit it as live markup', function() {
    // Regression test for GHSA-rpr9-rxv7-x643: htmlparser2 parses the contents
    // of <xmp> as raw text, so without xmp in nonTextTags the inner markup
    // would be re-emitted unescaped and become live HTML.
    assert.equal(sanitizeHtml('<xmp><script>alert(1)</script></xmp>'), '');
    assert.equal(sanitizeHtml('<xmp><img src=x onerror=alert(1)></xmp>'), '');
    assert.equal(sanitizeHtml('<xmp><svg><script>alert(1)</script></svg></xmp>'), '');
    assert.equal(sanitizeHtml('before<xmp><script>alert(1)</script></xmp>after'), 'beforeafter');
  });
  it('should retain the content of fibble elements by default', function() {
    assert.equal(sanitizeHtml('<fibble>Nifty</fibble><p>Paragraph</p>'), 'Nifty<p>Paragraph</p>');
  });
  it('should discard the content of fibble elements if specified for nonTextTags', function() {
    assert.equal(sanitizeHtml('<fibble>Nifty</fibble><p>Paragraph</p>', { nonTextTags: [ 'fibble' ] }), '<p>Paragraph</p>');
  });
  it('should retain allowed tags within a fibble element if fibble is not specified for nonTextTags', function() {
    assert.equal(sanitizeHtml('<fibble>Ni<em>f</em>ty</fibble><p>Paragraph</p>', {}), 'Ni<em>f</em>ty<p>Paragraph</p>');
  });
  it('should discard allowed tags within a fibble element if fibble is specified for nonTextTags', function() {
    assert.equal(sanitizeHtml('<fibble>Ni<em>f</em>ty</fibble><p>Paragraph</p>', { nonTextTags: [ 'fibble' ] }), '<p>Paragraph</p>');
  });
  it('should preserve textarea content if textareas are allowed', function() {
    assert.equal(sanitizeHtml('<textarea>Nifty</textarea><p>Paragraph</p>', {
      allowedTags: [ 'textarea', 'p' ]
    }), '<textarea>Nifty</textarea><p>Paragraph</p>');
  });
  it('should preserve entities as such', function() {
    assert.equal(sanitizeHtml('<a name="&lt;silly&gt;">&lt;Kapow!&gt;</a>'), '<a name="&lt;silly&gt;">&lt;Kapow!&gt;</a>');
  });
  it('should dump closing tags which do not have any opening tags.', function() {
    assert.equal(sanitizeHtml('<b><div/', {
      allowedTags: [ 'b' ]
    }), '<b>/</b>');

    assert.equal(sanitizeHtml('<b><b<<div/', {
      allowedTags: [ 'b' ]
    }), '<b>/</b>');
  });
  it('should tolerate not closed p tags', function() {
    assert.equal(sanitizeHtml('<div><p>inner text 1<p>inner text 2<p>inner text 3</div>'), '<div><p>inner text 1</p><p>inner text 2</p><p>inner text 3</p></div>');
  });
  it('should escape not closed p tags, if not in allowedTags array', function() {
    assert.equal(sanitizeHtml('<div><p>inner text 1<p>inner text 2<p>inner text 3</div>', {
      allowedTags: [ 'div' ]
    }), '<div>inner text 1inner text 2inner text 3</div>');
  });
  it('should dump comments', function() {
    assert.equal(sanitizeHtml('<p><!-- Blah blah -->Whee</p>'), '<p>Whee</p>');
  });
  it('should dump a sneaky encoded javascript url', function() {
    assert.equal(sanitizeHtml('<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;&#97;&#108;&#101;&#114;&#116;&#40;&#39;&#88;&#83;&#83;&#39;&#41;">Hax</a>'), '<a>Hax</a>');
  });
  it('should dump an uppercase javascript url', function() {
    assert.equal(sanitizeHtml('<a href="JAVASCRIPT:alert(\'foo\')">Hax</a>'), '<a>Hax</a>');
  });
  it('should dump a javascript URL with a comment in the middle (probably only respected by browsers in XML data islands, but just in case someone enables those)', function() {
    assert.equal(sanitizeHtml('<a href="java<!-- -->script:alert(\'foo\')">Hax</a>'), '<a>Hax</a>');
  });
  it('should not mess up a hashcode with a : in it', function() {
    assert.equal(sanitizeHtml('<a href="awesome.html#this:stuff">Hi</a>'), '<a href="awesome.html#this:stuff">Hi</a>');
  });
  it('should dump character codes 1-32 before testing scheme', function() {
    assert.equal(sanitizeHtml('<a href="java\0&#14;\t\r\n script:alert(\'foo\')">Hax</a>'), '<a>Hax</a>');
  });
  it('should dump character codes 1-32 even when escaped with padding rather than trailing ;', function() {
    // htmlparser2 10.x correctly decodes zero-padded numeric entities.
    // &#0000001 decodes to U+0001, which is stripped as a control char,
    // revealing the javascript: scheme
    assert.equal(sanitizeHtml('<a href="java&#0000001script:alert(\'foo\')">Hax</a>'), '<a>Hax</a>');
    // &#0000000 decodes to U+FFFD (replacement character per HTML spec),
    // which is not a control char, so the URL is preserved safely since
    // browsers don't interpret java�script: as javascript:
    assert.equal(sanitizeHtml('<a href="java&#0000000script:alert(\'foo\')">Hax</a>'), '<a href="java\uFFFDscript:alert(\'foo\')">Hax</a>');
  });
  it('should still like nice schemes', function() {
    assert.equal(sanitizeHtml('<a href="http://google.com/">Hi</a>'), '<a href="http://google.com/">Hi</a>');
  });
  it('should still like nice relative URLs', function() {
    assert.equal(sanitizeHtml('<a href="hello.html">Hi</a>'), '<a href="hello.html">Hi</a>');
  });
  it('should replace ol to ul', function() {
    assert.equal(sanitizeHtml('<ol><li>Hello world</li></ol>', { transformTags: { ol: 'ul' } }), '<ul><li>Hello world</li></ul>');
  });
  it('should replace ol to ul and add class attribute with foo value', function() {
    assert.equal(sanitizeHtml('<ol><li>Hello world</li></ol>', {
      transformTags: { ol: sanitizeHtml.simpleTransform('ul', { class: 'foo' }) },
      allowedAttributes: { ul: [ 'class' ] }
    }), '<ul class="foo"><li>Hello world</li></ul>');
  });
  it('should replace ol to ul, left attributes foo and bar untouched, remove baz attribute and add class attributte with foo value', function() {
    assert.equal(sanitizeHtml('<ol foo="foo" bar="bar" baz="baz"><li>Hello world</li></ol>', {
      transformTags: { ol: sanitizeHtml.simpleTransform('ul', { class: 'foo' }) },
      allowedAttributes: { ul: [ 'foo', 'bar', 'class' ] }
    }), '<ul foo="foo" bar="bar" class="foo"><li>Hello world</li></ul>');
  });
  it('should replace ol to ul and replace all attributes to class attribute with foo value', function() {
    assert.equal(sanitizeHtml('<ol foo="foo" bar="bar" baz="baz"><li>Hello world</li></ol>', {
      transformTags: { ol: sanitizeHtml.simpleTransform('ul', { class: 'foo' }, false) },
      allowedAttributes: { ul: [ 'foo', 'bar', 'class' ] }
    }), '<ul class="foo"><li>Hello world</li></ul>');
  });
  it('should replace ol to ul and add attribute class with foo value and attribute bar with bar value', function() {
    assert.equal(sanitizeHtml('<ol><li>Hello world</li></ol>', {
      transformTags: {
        ol: function(tagName, attribs) {
          attribs.class = 'foo';
          attribs.bar = 'bar';
          return {
            tagName: 'ul',
            attribs
          };
        }
      },
      allowedAttributes: { ul: [ 'bar', 'class' ] }
    }), '<ul class="foo" bar="bar"><li>Hello world</li></ul>');
  });

  it('should replace text and attributes when they are changed by transforming function', function () {
    assert.equal(sanitizeHtml('<a href="http://somelink">some text</a>', {
      transformTags: {
        a: function (tagName, attribs) {
          return {
            tagName,
            attribs,
            text: ''
          };
        }
      }
    }), '<a href="http://somelink"></a>');
  });
  it('should replace text and attributes when they are changed by transforming function and textFilter is set', function () {
    assert.equal(sanitizeHtml('<a href="http://somelink">some text</a>', {
      transformTags: {
        a: function (tagName, attribs) {
          return {
            tagName,
            attribs,
            text: 'some text need"to<be>filtered'
          };
        }
      },
      textFilter: function (text, tagName) {
        return text.replace(/\s/g, '_');
      }
    }), '<a href="http://somelink">some_text_need"to&lt;be&gt;filtered</a>');
  });

  it('should replace text and attributes when they are changed by transforming function and textFilter is not set', function () {
    assert.equal(sanitizeHtml('<a href="http://somelink">some text</a>', {
      transformTags: {
        a: function (tagName, attribs) {
          return {
            tagName,
            attribs,
            text: 'some good text'
          };
        }
      }
    }), '<a href="http://somelink">some good text</a>');
  });

  it('should preserve trailing text when replacing the tagName and adding new text via transforming function', function () {
    assert.equal(sanitizeHtml('<p>text before <br> text after</p>', {
      transformTags: {
        br: function (_tagName, _attribs) {
          return {
            tagName: 'span',
            text: ' '
          };
        }
      }
    }), '<p>text before <span> </span> text after</p>');
  });

  it('should add new text when not initially set and replace attributes when they are changed by transforming function', function () {
    assert.equal(sanitizeHtml('<a href="http://somelink"></a>', {
      transformTags: {
        a: function (tagName, attribs) {
          return {
            tagName,
            attribs,
            text: 'some new text'
          };
        }
      }
    }), '<a href="http://somelink">some new text</a>');
  });

  it('should add new text to an empty tag when transforming function sets it and an identity textFilter is present', function () {
    assert.equal(sanitizeHtml('<a></a>', {
      allowedTags: [ 'a' ],
      textFilter: function (text) {
        return text;
      },
      transformTags: {
        a: function (tagName, attribs) {
          return {
            tagName,
            attribs,
            text: 'some new text'
          };
        }
      }
    }), '<a>some new text</a>');
  });

  it('should preserve text when initially set and replace attributes when they are changed by transforming function', function () {
    assert.equal(sanitizeHtml('<a href="http://somelink">some initial text</a>', {
      transformTags: {
        a: function (tagName, attribs) {
          return {
            tagName,
            attribs
          };
        }
      }
    }), '<a href="http://somelink">some initial text</a>');
  });

  it('should skip an empty link', function() {
    assert.strictEqual(
      sanitizeHtml('<p>This is <a href="http://www.linux.org"></a><br/>Linux</p>', {
        exclusiveFilter: function (frame) {
          return frame.tag === 'a' && !frame.text.trim();
        }
      }),
      '<p>This is <br />Linux</p>'
    );
  });

  it('Should expose a node\'s inner text and inner HTML to the filter', function() {
    assert.strictEqual(
      sanitizeHtml('<p>12<a href="http://www.linux.org"><br/>3<br></a><audio>4</audio></p>', {
        exclusiveFilter: function(frame) {
          if (frame.tag === 'p') {
            assert.strictEqual(frame.text, '124');
          } else if (frame.tag === 'a') {
            assert.strictEqual(frame.text, '3');
            return true;
          } else if (frame.tag === 'br') {
            assert.strictEqual(frame.text, '');
          } else {
            assert.fail('p, a, br', frame.tag);
          }
          return false;
        }
      }),
      '<p>124</p>'
    );
  });

  it('Should collapse nested empty elements', function() {
    assert.strictEqual(
      sanitizeHtml('<p><a href="http://www.linux.org"><br/></a></p>', {
        exclusiveFilter: function(frame) {
          return (frame.tag === 'a' || frame.tag === 'p') && !frame.text.trim();
        }
      }),
      ''
    );
  });

  it('Should find child media elements that are in allowedTags', function() {
    const markup = '<a href="http://www.linux.org"><img /><video></video></a>';
    const sansVideo = '<a href="http://www.linux.org"><img /></a>';
    const sanitizedMarkup = sanitizeHtml(markup, {
      allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'img' ]),
      exclusiveFilter: function(frame) {
        if (frame.tag === 'a') {

          assert(frame.mediaChildren.length === 1);
        }

        return (frame.tag === 'a') && !frame.text.trim() && !frame.mediaChildren.length;
      }
    });

    assert.strictEqual(sanitizedMarkup, sansVideo);
  });

  it('Exclusive filter should not affect elements which do not match the filter condition', function () {
    assert.strictEqual(
      sanitizeHtml('I love <a href="www.linux.org" target="_hplink">Linux</a> OS',
        {
          exclusiveFilter: function (frame) {
            return (frame.tag === 'a') && !frame.text.trim();
          }
        }),
      'I love <a href="www.linux.org" target="_hplink">Linux</a> OS'
    );
  });

  it('Exclusive filter should not run for discarded tags', function () {
    assert.strictEqual(
      sanitizeHtml('this tag is <wiggly>discarded</wiggly>',
        {
          exclusiveFilter: function () {
            throw Error('this should not run');
          }
        }),
      'this tag is discarded'
    );
  });

  it('should keep inner text when exclusiveFilter returns "excludeTag"', function() {
    assert.strictEqual(
      sanitizeHtml('<p>These links <a href="javascript:alert(123)">hack</a> <a href="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">more hack</a> have disallowed href protocols</p>', {
        exclusiveFilter: function (frame) {
          return frame.tag === 'a' && !frame.attribs.src ? 'excludeTag' : false;
        }
      }),
      '<p>These links hack more hack have disallowed href protocols</p>'
    );
  });

  it('should keep inner tags when exclusiveFilter returns "excludeTag"', function() {
    assert.strictEqual(
      sanitizeHtml('This div is bad <div class="bad">but its <strong>content</strong><p>should be kept <em>as-is</em></p></div>.', {
        exclusiveFilter: function (frame) {
          return frame.tag === 'div' && frame.attribs.class && /\bbad\b/.test(frame.attribs.class) ? 'excludeTag' : false;
        }
      }),
      'This div is bad but its <strong>content</strong><p>should be kept <em>as-is</em></p>.'
    );
  });

  it('should work with escaped tags when exclusiveFilter returns "excludeTag"', function () {
    assert.strictEqual(
      sanitizeHtml('<strong>hello</strong> <wiggly>there. <em>General Kenobi</em></wiggly>!', {
        disallowedTagsMode: 'escape',
        exclusiveFilter: function (frame) {
          return frame.tag === 'wiggly' ? 'excludeTag' : false;
        }
      }),
      '<strong>hello</strong> there. <em>General Kenobi</em>!'
    );
  });

  it('should preserve preceding output when exclusiveFilter returns true for an escaped tag', function () {
    assert.strictEqual(
      sanitizeHtml('<strong>hello</strong> <wiggly>there. <em>General Kenobi</em></wiggly>!', {
        disallowedTagsMode: 'escape',
        exclusiveFilter: function (frame) {
          return frame.tag === 'wiggly';
        }
      }),
      '<strong>hello</strong> !'
    );
  });

  it('should preserve preceding output when exclusiveFilter returns true in recursiveEscape mode', function () {
    assert.strictEqual(
      sanitizeHtml('<p>Intro</p><wiggly>before <a></a> after</wiggly>', {
        disallowedTagsMode: 'recursiveEscape',
        exclusiveFilter: function (frame) {
          return frame.tag === 'a' && !frame.text.trim();
        }
      }),
      '<p>Intro</p>&lt;wiggly&gt;before  after&lt;/wiggly&gt;'
    );
    assert.strictEqual(
      sanitizeHtml('<p>Before</p><wiggly><p>drop me</p></wiggly><p>After</p>', {
        disallowedTagsMode: 'recursiveEscape',
        exclusiveFilter: function (frame) {
          return frame.tag === 'wiggly';
        }
      }),
      '<p>Before</p><p>After</p>'
    );
  });

  it('should preserve preceding output when exclusiveFilter returns true for self-closing or unclosed escaped tags', function () {
    assert.strictEqual(
      sanitizeHtml('<p>Before</p><input><p>After</p>', {
        disallowedTagsMode: 'escape',
        exclusiveFilter: function (frame) {
          return frame.tag === 'input';
        }
      }),
      '<p>Before</p><p>After</p>'
    );
    assert.strictEqual(
      sanitizeHtml('<p>Before</p><wiggly>drop', {
        disallowedTagsMode: 'escape',
        exclusiveFilter: function (frame) {
          return frame.tag === 'wiggly';
        }
      }),
      '<p>Before</p>'
    );
  });

  it('should preserve surrounding parent content and exclude filtered text when exclusiveFilter returns true for a nested escaped tag', function () {
    assert.strictEqual(
      sanitizeHtml('<p>Before <wiggly>drop</wiggly> after</p>', {
        disallowedTagsMode: 'escape',
        exclusiveFilter: function (frame) {
          if (frame.tag === 'p') {
            assert.strictEqual(frame.text, 'Before  after');
            return false;
          }
          return frame.tag === 'wiggly';
        }
      }),
      '<p>Before  after</p>'
    );
  });

  it('should disallow data URLs with default allowedSchemes', function() {
    assert.equal(
      sanitizeHtml(
        // teeny-tiny valid transparent GIF in a data URL
        '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" />',
        {
          allowedTags: [ 'img' ]
        }
      ),
      '<img />'
    );
  });
  it('should allow data URLs with custom allowedSchemes', function() {
    assert.equal(
      sanitizeHtml(
        // teeny-tiny valid transparent GIF in a data URL
        '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" />',
        {
          allowedTags: [ 'img', 'p' ],
          allowedSchemes: [ 'data', 'http' ]
        }
      ),
      '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" />'
    );
  });
  it('should allow specific classes when allowlisted with allowedClasses for a single tag', function() {
    assert.equal(
      sanitizeHtml(
        '<p class="nifty simple dippy">whee</p>',
        {
          allowedTags: [ 'p' ],
          allowedClasses: {
            p: [ 'nifty' ]
          }
        }
      ),
      '<p class="nifty">whee</p>'
    );
  });
  it('should allow specific classes when allowlisted with allowedClasses for all tags', function() {
    assert.equal(
      sanitizeHtml(
        '<p class="nifty simple dippy">whee</p><div class="dippy nifty simple"></div>',
        {
          allowedTags: [ 'p', 'div' ],
          allowedClasses: {
            '*': [ 'nifty' ]
          }
        }
      ),
      '<p class="nifty">whee</p><div class="nifty"></div>'
    );
  });
  it('should allow all classes that are allowlisted for a single tag or all tags', function() {
    assert.equal(
      sanitizeHtml(
        '<p class="nifty simple dippy">whee</p><div class="simple dippy nifty"></div>',
        {
          allowedTags: [ 'p', 'div' ],
          allowedClasses: {
            '*': [ 'simple' ],
            p: [ 'nifty' ],
            div: [ 'dippy' ]
          }
        }
      ),
      '<p class="nifty simple">whee</p><div class="simple dippy"></div>'
    );
  });
  it('should allow classes that match wildcards for a single tag or all tags', function() {
    assert.equal(
      sanitizeHtml(
        '<p class="nifty- nifty-a simple dippy dippy-a-simple">whee</p>',
        {
          allowedTags: [ 'p' ],
          allowedClasses: {
            '*': [ 'dippy-*-simple' ],
            p: [ 'nifty-*' ]
          }
        }
      ),
      '<p class="nifty- nifty-a dippy-a-simple">whee</p>'
    );
  });
  it('should allow all classes if `allowedClasses` contains a single `*`', function() {
    assert.equal(
      sanitizeHtml(
        '<p class="nifty simple dippy">whee</p>',
        {
          allowedTags: [ 'p' ],
          allowedClasses: {
            '*': [ '*' ]
          }
        }
      ),
      '<p class="nifty simple dippy">whee</p>'
    );
  });
  it('should allow all classes for a single tag if `allowedClasses` for the tag is false', function() {
    assert.equal(
      sanitizeHtml(
        '<p class="nifty simple dippy">whee</p>',
        {
          allowedTags: [ 'p' ],
          allowedClasses: {
            p: false
          }
        }
      ),
      '<p class="nifty simple dippy">whee</p>'
    );
  });
  it('should allow only classes that matches `allowedClasses` regex', function() {
    assert.equal(
      sanitizeHtml(
        '<p class="nifty33 nifty2 dippy">whee</p>',
        {
          allowedTags: [ 'p' ],
          allowedClasses: {
            p: [ /^nifty\d{2}$/, /^d\w{4}$/ ]
          }
        }
      ),
      '<p class="nifty33 dippy">whee</p>'
    );
  });
  it('should allow classes that match `allowedClasses` regex for all tags', function() {
    assert.equal(
      sanitizeHtml(
        '<p class="nifty33 nifty2 dippy">whee</p>',
        {
          allowedClasses: {
            '*': [ /^nifty\d{2}$/, /^d\w{4}$/ ]
          }
        }
      ),
      '<p class="nifty33 dippy">whee</p>'
    );
  });
  for (const flags of [ 'g', 'y' ]) {
    for (const tag of [ 'p', '*' ]) {
      it(`should test ${flags} class allowlist regexes independently for ${tag}`, function() {
        const expression = new RegExp('^keep[123]$', flags);
        const options = { allowedClasses: { [tag]: [ expression ] } };
        const html = '<p class="keep1 keep2 drop">one</p><p class="keep3">two</p>';
        const expected = '<p class="keep1 keep2">one</p><p class="keep3">two</p>';
        for (const lastIndex of [ 0, 2 ]) {
          expression.lastIndex = lastIndex;
          assert.equal(sanitizeHtml(html, options), expected);
          assert.equal(sanitizeHtml(html, options), expected);
          assert.equal(expression.lastIndex, lastIndex);
        }
      });

      it(`should test ${flags} style allowlist regexes independently for ${tag}`, function() {
        const expression = new RegExp('^(red|blue)$', flags);
        const options = {
          allowedAttributes: { p: [ 'style' ] },
          allowedStyles: { [tag]: { color: [ expression ] } }
        };
        const html = '<p style="color:red;color:blue">one</p><p style="color:red">two</p><p style="color:orange">three</p>';
        const expected = '<p style="color:red;color:blue">one</p><p style="color:red">two</p><p>three</p>';
        for (const lastIndex of [ 0, 2 ]) {
          expression.lastIndex = lastIndex;
          assert.equal(sanitizeHtml(html, options), expected);
          assert.equal(sanitizeHtml(html, options), expected);
          assert.equal(expression.lastIndex, lastIndex);
        }
      });
    }
  }

  it('should keep sticky class matching anchored to the beginning', function() {
    const expression = /keep/y;
    expression.lastIndex = 1;
    assert.equal(sanitizeHtml('<p class="xkeep keep">one</p>', {
      allowedClasses: { p: [ expression ] }
    }), '<p class="keep">one</p>');
    assert.equal(expression.lastIndex, 1);
  });

  it('should preserve class regex state when matching throws', function() {
    const expression = /keep/g;
    const error = new Error('class match failed');
    expression.lastIndex = 2;
    expression.test = function() {
      this.lastIndex = 4;
      throw error;
    };
    assert.throws(() => sanitizeHtml('<p class="keep">one</p>', {
      allowedClasses: { p: [ expression ] }
    }), err => err === error);
    assert.equal(expression.lastIndex, 2);
  });

  it('should preserve style regex state when matching throws', function() {
    const expression = /red/g;
    expression.lastIndex = 2;
    expression.test = function() {
      this.lastIndex = 3;
      throw new Error('style match failed');
    };
    assert.equal(sanitizeHtml('<p style="color:red">one</p>', {
      allowedAttributes: { p: [ 'style' ] },
      allowedStyles: { p: { color: [ expression ] } }
    }), '<p>one</p>');
    assert.equal(expression.lastIndex, 2);
  });

  it('should allow defining schemes on a per-tag basis', function() {
    assert.equal(
      sanitizeHtml(
        // teeny-tiny valid transparent GIF in a data URL
        '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" /><a href="https://www.example.com"></a>',
        {
          allowedTags: [ 'img', 'a' ],
          allowedSchemes: [ 'http' ],
          allowedSchemesByTag: {
            img: [ 'data' ],
            a: [ 'https' ]
          }
        }
      ),
      '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" /><a href="https://www.example.com"></a>'
    );
    assert.equal(
      sanitizeHtml(
        // teeny-tiny valid transparent GIF in a data URL
        '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" /><a href="https://www.example.com"></a>',
        {
          allowedTags: [ 'img', 'a' ],
          allowedSchemes: [ 'http' ],
          allowedSchemesByTag: {
            img: [],
            a: [ 'https' ]
          }
        }
      ),
      '<img /><a href="https://www.example.com"></a>'
    );
  });
  it('should not act weird when the class attribute is empty', function() {
    assert.equal(
      sanitizeHtml(
        '<p class="">whee</p>',
        {
          allowedTags: [ 'p' ],
          allowedClasses: {
            p: [ 'nifty' ]
          }
        }
      ),
      '<p>whee</p>'
    );
  });
  it('should not crash on bad markup', function() {
    assert.equal(
      sanitizeHtml(
        '<p a'
      ),
      ''
    );
  });
  it('should not allow a naked = sign followed by an unrelated attribute to result in one merged attribute with unescaped double quote marks', function() {
    assert.equal(
      sanitizeHtml(
        '<IMG SRC= onmouseover="alert(\'XSS\');">',
        {
          allowedTags: [ 'img' ],
          allowedAttributes: {
            img: [ 'src' ]
          }
        }
      ),
      // This is weird but not dangerous. Without the &quot there
      // would probably be some way to make it come out as a
      // separate attribute
      '<img src="onmouseover=&quot;alert(\'XSS\');&quot;" />'
    );
  });

  it('should deliver a warning if using vulnerable tags', function() {
    const spy = sinon.spy(console, 'warn');
    const message = 'Your `allowedTags` option includes `style`, which is ' +
      'inherently vulnerable to XSS attacks. Please remove it from ' +
      '`allowedTags`, or, to disable this warning, add the ' +
      '`allowVulnerableTags` option and ensure you are accounting for this ' +
      'risk.';

    sanitizeHtml(
      '<style></style>',
      {
        allowedTags: [ 'style' ]
      }
    );

    assert(spy.calledWith(message));
    // Restore the spied-upon method
    /* eslint-disable-next-line no-console */
    console.warn.restore();
  });

  it('should deliver warnings to the logger option instead of the console', function() {
    const spy = sinon.spy(console, 'warn');
    const warnings = [];

    sanitizeHtml(
      '<style></style>',
      {
        allowedTags: [ 'style' ],
        logger: {
          warn: (message) => warnings.push(message)
        }
      }
    );

    assert.equal(warnings.length, 1);
    assert(warnings[0].includes('`style`'));
    assert(spy.notCalled);
    // Restore the spied-upon method
    /* eslint-disable-next-line no-console */
    console.warn.restore();
  });

  it('should not deliver a warning if using the allowVulnerableTags option', function() {
    const spy = sinon.spy(console, 'warn');

    sanitizeHtml(
      '<style></style>',
      {
        allowVulnerableTags: true,
        allowedTags: [ 'style' ]
      }
    );

    assert(spy.notCalled);
    // Restore the spied-upon method
    /* eslint-disable-next-line no-console */
    console.warn.restore();
  });

  it('should allow only approved attributes, but to any tags, if tag is declared as  "*"', function() {
    assert.equal(
      sanitizeHtml(
        '<table bgcolor="1" align="left" notlisted="0"><img src="1.gif" align="center" alt="not listed too"/></table>',
        {
          allowedTags: [ 'table', 'img' ],
          allowedAttributes: {
            '*': [ 'bgcolor', 'align', 'src' ]
          }
        }
      ),
      '<table bgcolor="1" align="left"><img src="1.gif" align="center" /></table>'
    );
  });
  it('should not filter if exclusive filter does not match after transforming tags', function() {
    assert.equal(
      sanitizeHtml(
        '<a href="test.html">test</a>',
        {
          allowedTags: [ 'a' ],
          allowedAttributes: { a: [ 'href', 'target' ] },
          transformTags: {
            a: function (tagName, attribs) {
              if (!attribs.href) {
                return false;
              }
              return {
                tagName,
                attribs: {
                  target: '_blank',
                  href: attribs.href
                }
              };
            }
          },
          exclusiveFilter: function(frame) {
            return frame.tag === 'a' && frame.text.trim() === 'blah';
          }
        }
      ),
      '<a target="_blank" href="test.html">test</a>'
    );
  });
  it('should filter if exclusive filter does match after transforming tags', function() {
    assert.equal(
      sanitizeHtml(
        '<a href="test.html">blah</a>',
        {
          allowedTags: [ 'a' ],
          allowedAttributes: { a: [ 'href', 'target' ] },
          transformTags: {
            a: function (tagName, attribs) {
              if (!attribs.href) {
                return false;
              }
              return {
                tagName,
                attribs: {
                  target: '_blank',
                  href: attribs.href
                }
              };
            }
          },
          exclusiveFilter: function(frame) {
            return frame.tag === 'a' && frame.text.trim() === 'blah';
          }
        }
      ),
      ''
    );
  });
  it('should allow transform on all tags using \'*\'', function () {
    assert.equal(
      sanitizeHtml(
        '<p>Text</p>',
        {
          allowedTags: [ 'p' ],
          allowedAttributes: { p: [ 'style' ] },
          transformTags: {
            '*': function (tagName, attribs) {
              return {
                tagName,
                attribs: {
                  style: 'text-align: center'
                }
              };
            }
          }
        }
      ),
      '<p style="text-align:center">Text</p>'
    );
  });
  it('should not be faked out by double <', function() {
    assert.equal(
      sanitizeHtml('<<img src="javascript:evil"/>img src="javascript:evil"/>'
      ),
      '&lt;img src="javascript:evil"/&gt;'
    );
    assert.equal(
      sanitizeHtml('<<a href="javascript:evil"/>a href="javascript:evil"/>'
      ),
      '&lt;<a>a href="javascript:evil"/&gt;</a>'
    );
  });
  it('should allow attributes to be specified as globs', function() {
    assert.equal(
      sanitizeHtml('<a data-target="#test" data-foo="hello">click me</a>', {
        allowedTags: [ 'a' ],
        allowedAttributes: { a: [ 'data-*' ] }
      }), '<a data-target="#test" data-foo="hello">click me</a>'
    );
    assert.equal(
      sanitizeHtml('<a data-target="#test" data-my-foo="hello">click me</a>', {
        allowedTags: [ 'a' ],
        allowedAttributes: { a: [ 'data-*-foo' ] }
      }), '<a data-my-foo="hello">click me</a>'
    );
  });
  it('should quote regex chars in attributes specified as globs', function() {
    assert.equal(
      sanitizeHtml('<a data-b.c="#test" data-bcc="remove this">click me</a>', {
        allowedTags: [ 'a' ],
        allowedAttributes: { a: [ 'data-b.*' ] }
      }), '<a data-b.c="#test">click me</a>'
    );
  });
  it('should not escape inner content of script and style tags (when allowed)', function() {
    assert.equal(
      sanitizeHtml('<div>"normal text"</div><script>"this is code"</script>', {
        allowedTags: [ 'script' ]
      }), '"normal text"<script>"this is code"</script>'
    );
    assert.equal(
      sanitizeHtml('<div>"normal text"</div><style>body { background-image: url("image.test"); }</style>', {
        allowedTags: [ 'style' ]
      }), '"normal text"<style>body { background-image: url("image.test"); }</style>'
    );
  });
  it('should not unescape escapes found inside script tags', function() {
    assert.equal(
      sanitizeHtml('<script>alert("&quot;This is cool but just ironically so I quoted it&quot;")</script>',
        {
          allowedTags: [ 'script' ]
        }
      ),
      '<script>alert("&quot;This is cool but just ironically so I quoted it&quot;")</script>'
    );
  });
  it('should process text nodes with provided function', function() {
    assert.equal(
      sanitizeHtml('"normal text this should be removed"', {
        textFilter: function(text, tagName) {
          return text.replace(' this should be removed', '');
        }
      }), '"normal text"'
    );
  });
  it('should skip text nodes based on tagName', function() {
    assert.equal(
      sanitizeHtml('<a>normal text this should be removed</a><b>normal text this should be removed</b>', {
        textFilter: function(text, tagName) {
          if (tagName === 'a') {
            return text;
          };
          return text.replace(' this should be removed', '');
        }
      }), '<a>normal text this should be removed</a><b>normal text</b>'
    );
  });
  it('should respect htmlparser2 options when passed in', function() {
    assert.equal(
      sanitizeHtml('<Archer><Sterling>I am</Sterling></Archer>', {
        allowedTags: false,
        allowedAttributes: false
      }),
      '<archer><sterling>I am</sterling></archer>'
    );
    assert.equal(
      sanitizeHtml('<Archer><Sterling>I am</Sterling></Archer>', {
        allowedTags: false,
        allowedAttributes: false,
        parser: {
          lowerCaseTags: false
        }
      }),
      '<Archer><Sterling>I am</Sterling></Archer>'
    );
  });
  it('should not crash due to tag names that are properties of the universal Object prototype', function() {
    assert.equal(
      sanitizeHtml('!<__proto__>!'),
      '!&lt;__proto__&gt;!');
  });
  it('should correctly maintain escaping when allowing a nonTextTags tag other than script or style', function() {
    assert.equal(
      sanitizeHtml('!<textarea>&lt;/textarea&gt;&lt;svg/onload=prompt`xs`&gt;</textarea>!',
        { allowedTags: [ 'textarea' ] }
      ), '!<textarea>&lt;/textarea&gt;&lt;svg/onload=prompt`xs`&gt;</textarea>!'
    );
  });
  it('should not double-encode entities inside an allowed textarea element', function() {
    assert.equal(
      sanitizeHtml('<textarea>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</textarea>',
        { allowedTags: [ 'textarea' ] }
      ), '<textarea>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</textarea>'
    );
  });
  it('should allow protocol relative links by default', function() {
    assert.equal(
      sanitizeHtml('<a href="//cnn.com/example">test</a>'),
      '<a href="//cnn.com/example">test</a>'
    );
  });
  it('should not allow protocol relative links when allowProtocolRelative is false', function() {
    assert.equal(
      sanitizeHtml('<a href="//cnn.com/example">test</a>', { allowProtocolRelative: false }),
      '<a>test</a>'
    );
    assert.equal(
      sanitizeHtml('<a href="/\\cnn.com/example">test</a>', { allowProtocolRelative: false }),
      '<a>test</a>'
    );
    assert.equal(
      sanitizeHtml('<a href="\\\\cnn.com/example">test</a>', { allowProtocolRelative: false }),
      '<a>test</a>'
    );
    assert.equal(
      sanitizeHtml('<a href="\\/cnn.com/example">test</a>', { allowProtocolRelative: false }),
      '<a>test</a>'
    );
  });
  it('should still allow regular relative URLs when allowProtocolRelative is false', function() {
    assert.equal(
      sanitizeHtml('<a href="/welcome">test</a>', { allowProtocolRelative: false }),
      '<a href="/welcome">test</a>'
    );
  });
  it('should discard srcset by default', function() {
    assert.equal(
      sanitizeHtml('<img src="fallback.jpg" srcset="foo.jpg 100w 2x, bar.jpg 200w 1x" />', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'img' ])
      }),
      '<img src="fallback.jpg" />'
    );
  });
  it('should accept srcset if allowed', function() {
    assert.equal(
      sanitizeHtml('<img src="fallback.jpg" srcset="foo.jpg 100w, bar.jpg 200w" />', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'img' ]),
        allowedAttributes: { img: [ 'src', 'srcset' ] }
      }),
      '<img src="fallback.jpg" srcset="foo.jpg 100w, bar.jpg 200w" />'
    );
    assert.equal(
      sanitizeHtml('<img src="fallback.jpg" srcset="foo.jpg 2x, bar.jpg 1x" />', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'img' ]),
        allowedAttributes: { img: [ 'src', 'srcset' ] }
      }),
      '<img src="fallback.jpg" srcset="foo.jpg 2x, bar.jpg 1x" />'
    );
  });
  it('should drop bogus srcset', function() {
    assert.equal(
      sanitizeHtml('<img src="fallback.jpg" srcset="foo.jpg 100w, bar.jpg 200w, javascript:alert(1) 100w" />', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'img' ]),
        allowedAttributes: { img: [ 'src', 'srcset' ] }
      }),
      '<img src="fallback.jpg" srcset="foo.jpg 100w, bar.jpg 200w" />'
    );
  });
  it('should accept srcset with urls containing commas', function() {
    assert.equal(
      sanitizeHtml('<img src="fallback.jpg" srcset="/upload/f_auto,q_auto:eco,c_fit,w_1460,h_2191/abc.jpg 1460w, /upload/f_auto,q_auto:eco,c_fit,w_1360,h_2041/abc.jpg" />', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'img' ]),
        allowedAttributes: { img: [ 'src', 'srcset' ] }
      }),
      '<img src="fallback.jpg" srcset="/upload/f_auto,q_auto:eco,c_fit,w_1460,h_2191/abc.jpg 1460w, /upload/f_auto,q_auto:eco,c_fit,w_1360,h_2041/abc.jpg" />'
    );
  });
  it('should parse a srcset with a long run of commas in linear time', function() {
    this.timeout(30000);
    const commas = ','.repeat(100000);
    const options = {
      allowedTags: [ 'img', 'link' ],
      allowedAttributes: {
        img: [ 'srcset' ],
        link: [ 'imagesrcset' ]
      }
    };
    [
      [ `<img srcset="a${commas}x," />`, `<img srcset="a${commas}x" />` ],
      [ `<link imagesrcset="a${commas}x, b.jpg 2x" />`, `<link imagesrcset="a${commas}x, b.jpg 2x" />` ]
    ].forEach(([ input, expected ]) => {
      const start = Date.now();
      const output = sanitizeHtml(input, options);
      const elapsed = Date.now() - start;
      assert.strictEqual(output, expected);
      // Quadratic parsing takes several seconds here, linear a few milliseconds
      assert.ok(elapsed < 1000, `took ${elapsed}ms`);
    });
  });
  it('should apply allowedSchemesByTag restrictions to srcset URLs', function() {
    assert.equal(
      sanitizeHtml('<img src="https://example.com/fallback.jpg" srcset="https://example.com/foo.jpg 100w" />', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'img' ]),
        allowedAttributes: { img: [ 'src', 'srcset' ] },
        allowedSchemes: [ 'http', 'https' ],
        allowedSchemesByTag: { img: [] }
      }),
      '<img />'
    );
  });
  it('should drop javascript: in form action', function() {
    assert.equal(
      sanitizeHtml('<form action="javascript:alert(1)"><button>x</button></form>', {
        allowedTags: [ 'form', 'button' ],
        allowedAttributes: { form: [ 'action' ] }
      }),
      '<form><button>x</button></form>'
    );
  });
  it('should allow http(s) in form action', function() {
    assert.equal(
      sanitizeHtml('<form action="https://example.com/submit"><button>x</button></form>', {
        allowedTags: [ 'form', 'button' ],
        allowedAttributes: { form: [ 'action' ] }
      }),
      '<form action="https://example.com/submit"><button>x</button></form>'
    );
  });
  it('should drop javascript: in button formaction', function() {
    assert.equal(
      sanitizeHtml('<button formaction="javascript:alert(1)">x</button>', {
        allowedTags: [ 'button' ],
        allowedAttributes: { button: [ 'formaction' ] }
      }),
      '<button>x</button>'
    );
  });
  it('should allow http(s) in button formaction', function() {
    assert.equal(
      sanitizeHtml('<button formaction="https://example.com/submit">x</button>', {
        allowedTags: [ 'button' ],
        allowedAttributes: { button: [ 'formaction' ] }
      }),
      '<button formaction="https://example.com/submit">x</button>'
    );
  });
  it('should drop javascript: in object data', function() {
    assert.equal(
      sanitizeHtml('<object data="javascript:alert(1)"></object>', {
        allowedTags: [ 'object' ],
        allowedAttributes: { object: [ 'data' ] }
      }),
      '<object></object>'
    );
  });
  it('should allow http(s) in object data', function() {
    assert.equal(
      sanitizeHtml('<object data="https://example.com/file.pdf"></object>', {
        allowedTags: [ 'object' ],
        allowedAttributes: { object: [ 'data' ] }
      }),
      '<object data="https://example.com/file.pdf"></object>'
    );
  });
  it('should drop javascript: in SVG xlink:href', function() {
    assert.equal(
      sanitizeHtml('<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>', {
        allowedTags: [ 'svg', 'a', 'text' ],
        allowedAttributes: { a: [ 'xlink:href' ] }
      }),
      '<svg><a><text>x</text></a></svg>'
    );
  });
  it('should allow http(s) in SVG xlink:href', function() {
    assert.equal(
      sanitizeHtml('<svg><a xlink:href="https://example.com/"><text>x</text></a></svg>', {
        allowedTags: [ 'svg', 'a', 'text' ],
        allowedAttributes: { a: [ 'xlink:href' ] }
      }),
      '<svg><a xlink:href="https://example.com/"><text>x</text></a></svg>'
    );
  });
  it('should drop bogus imagesrcset', function() {
    assert.equal(
      sanitizeHtml('<link rel="preload" as="image" imagesrcset="foo.jpg 1x, javascript:alert(1) 2x" />', {
        allowedTags: [ 'link' ],
        allowedAttributes: { link: [ 'rel', 'as', 'imagesrcset' ] },
        selfClosing: [ 'link' ]
      }),
      '<link rel="preload" as="image" imagesrcset="foo.jpg 1x" />'
    );
  });
  it('should accept valid imagesrcset', function() {
    assert.equal(
      sanitizeHtml('<link rel="preload" as="image" imagesrcset="foo.jpg 1x, bar.jpg 2x" />', {
        allowedTags: [ 'link' ],
        allowedAttributes: { link: [ 'rel', 'as', 'imagesrcset' ] },
        selfClosing: [ 'link' ]
      }),
      '<link rel="preload" as="image" imagesrcset="foo.jpg 1x, bar.jpg 2x" />'
    );
  });

  it('text from transformTags should not specify tags', function() {
    const input = '<input value="&lt;script&gt;alert(1)&lt;/script&gt;">';
    const want = '<u class="inlined-input">&lt;script&gt;alert(1)&lt;/script&gt;</u>';
    // Runs the sanitizer with a policy that turns an attribute into
    // text.  A policy like this might be used to turn inputs into
    // inline elements that look like the original but which do not
    // affect form submissions.
    const got = sanitizeHtml(
      input,
      {
        allowedTags: [ 'u' ],
        allowedAttributes: { '*': [ 'class' ] },
        transformTags: {
          input: function (tagName, attribs) {
            return {
              tagName: 'u',
              attribs: { class: 'inlined-input' },
              text: attribs.value
            };
          }
        }
      });
    assert.equal(got, want);
  });
  it('drop attribute names with meta-characters', function() {
    assert.equal(
      sanitizeHtml('<span data-<script>alert(1)//>', {
        allowedTags: [ 'span' ],
        allowedAttributes: { span: [ 'data-*' ] }
      }),
      '<span>alert(1)//&gt;</span>'
    );
  });
  it('should sanitize styles correctly', function() {
    const sanitizeString = '<p dir="ltr"><strong>beste</strong><em>testestes</em><s>testestset</s><u>testestest</u></p><ul dir="ltr"> <li><u>test</u></li></ul><blockquote dir="ltr"> <ol> <li><u>test</u></li><li><u>test</u></li><li style="text-align: right"><u>test</u></li><li style="text-align: justify"><u>test</u></li></ol> <p><u><span style="color:#00FF00">test</span></u></p><p><span style="color:#00FF00"><span style="font-size:36px">TESTETESTESTES</span></span></p></blockquote>';
    const expected = '<p dir="ltr"><strong>beste</strong><em>testestes</em><s>testestset</s><u>testestest</u></p><ul dir="ltr"> <li><u>test</u></li></ul><blockquote dir="ltr"> <ol> <li><u>test</u></li><li><u>test</u></li><li style="text-align: right"><u>test</u></li><li style="text-align: justify"><u>test</u></li></ol> <p><u><span style="color:#00FF00">test</span></u></p><p><span style="color:#00FF00"><span style="font-size:36px">TESTETESTESTES</span></span></p></blockquote>';
    assert.equal(
      sanitizeHtml(sanitizeString, {
        allowedTags: false,
        allowedAttributes: {
          '*': [ 'dir' ],
          p: [ 'dir', 'style' ],
          li: [ 'style' ],
          span: [ 'style' ]
        },
        allowedStyles: {
          '*': {
            // Matches hex
            color: [ /#(0x)?[0-9a-f]+/i ],
            'text-align': [ /left/, /right/, /center/, /justify/, /initial/, /inherit/ ],
            'font-size': [ /36px/ ]
          }
        }
      }).replace(/ /g, ''), expected.replace(/ /g, '')
    );
  });
  it('Should remove empty style tags', function() {
    assert.equal(
      sanitizeHtml('<span style=\'\'></span>', {
        allowedTags: false,
        allowedAttributes: false
      }),
      '<span></span>'
    );
  });
  it('Should remove invalid styles', function() {
    assert.equal(
      sanitizeHtml('<span style=\'color: blue; text-align: justify\'></span>', {
        allowedTags: false,
        allowedAttributes: {
          span: [ 'style' ]
        },
        allowedStyles: {
          span: {
            color: [ /blue/ ],
            'text-align': [ /left/ ]
          }
        }
      }), '<span style="color:blue"></span>'
    );
  });
  it('Should ignore styles when options.parseStyleAttributes is false', function() {
    assert.equal(
      sanitizeHtml('<span style=\'color: blue; text-align: justify\'></span>', {
        allowedTags: false,
        allowedAttributes: {
          span: [ 'style' ]
        },
        parseStyleAttributes: false
      }), '<span style="color: blue; text-align: justify"></span>'
    );
  });
  it('Should throw an error if both allowedStyles is set and  && parseStyleAttributes is set to false', function() {
    try {
      sanitizeHtml('<span style=\'color: blue; text-align: justify\'></span>', {
        allowedTags: false,
        allowedAttributes: {
          span: [ 'style' ]
        },
        allowedStyles: {
          p: {
            'text-align': [ /^justify$/ ]
          }
        },
        parseStyleAttributes: false
      });
      assert(false);
    } catch (err) {
      assert.equal(err.message, 'allowedStyles option cannot be used together with parseStyleAttributes: false.');
    }
  });
  it('Should support !important styles', function() {
    assert.equal(
      sanitizeHtml('<span style=\'color: blue !important\'></span>', {
        allowedTags: false,
        allowedAttributes: {
          span: [ 'style' ]
        },
        allowedStyles: {
          span: {
            color: [ /blue/ ]
          }
        }
      }), '<span style="color:blue !important"></span>'
    );
  });
  it('Should allow a specific style from global', function() {
    assert.equal(
      sanitizeHtml('<span style=\'color: yellow; text-align: center; font-family: helvetica\'></span>', {
        allowedTags: false,
        allowedAttributes: {
          span: [ 'style' ]
        },
        allowedStyles: {
          '*': {
            color: [ /yellow/ ],
            'text-align': [ /center/ ]
          },
          span: {
            color: [ /green/ ],
            'font-family': [ /helvetica/ ]
          }
        }
      }), '<span style="color:yellow;text-align:center;font-family:helvetica"></span>'
    );
  });
  it('Should merge tag-specific and global styles without giving a __proto__ key special meaning', function() {
    // JSON.parse creates an own "__proto__" property, as configuration loaded
    // from a file would
    const allowedStyles = JSON.parse(`{
      "*": { "color": [], "__proto__": [ "inherited" ] },
      "span": { "__proto__": [ "inherited" ], "font-family": [] }
    }`);
    allowedStyles['*'].color.push(/yellow/);
    allowedStyles.span['font-family'].push(/helvetica/);
    assert.equal(
      sanitizeHtml('<span style=\'color: yellow; font-family: helvetica; inherited: true\'></span>', {
        allowedTags: false,
        allowedAttributes: {
          span: [ 'style' ]
        },
        allowedStyles
      }), '<span style="color:yellow;font-family:helvetica"></span>'
    );
    assert.equal(({}).length, undefined);
  });
  it('should delete the script tag', function() {
    assert.equal(sanitizeHtml('<script src="https://www.unauthorized.com/lib.js"></script>', {
      allowedTags: [ 'script' ],
      allowVulnerableTags: true,
      allowedAttributes: {
        script: [ 'src' ]
      },
      allowedScriptHostnames: [ 'www.authorized.com' ]
    }), '<script></script>');
  });
  it('should delete the script tag since src is not a valid URL', function() {
    assert.equal(sanitizeHtml('<script src="not-a-valid-url"></script>', {
      allowedTags: [ 'script' ],
      allowVulnerableTags: true,
      allowedAttributes: {
        script: [ 'src' ]
      },
      allowedScriptHostnames: [ 'www.unauthorized.com' ]
    }), '<script></script>');
  });
  it('Should allow domains in a script that are in allowedScriptDomains', function() {
    assert.equal(
      sanitizeHtml('<script src="https://www.safe.authorized.com/lib.js"></script>', {
        allowedTags: [ 'script' ],
        allowedAttributes: {
          script: [ 'src' ]
        },
        allowedScriptDomains: [ 'authorized.com' ]
      }), '<script src="https://www.safe.authorized.com/lib.js"></script>'
    );
  });
  it('should delete the script tag content', function() {
    assert.equal(sanitizeHtml('<script src="https://www.authorized.com/lib.js"> alert("evil") </script>', {
      allowedTags: [ 'script' ],
      allowVulnerableTags: true,
      allowedAttributes: {
        script: [ 'src' ]
      },
      allowedScriptHostnames: [ 'www.authorized.com' ]
    }), '<script src="https://www.authorized.com/lib.js"></script>');
  });
  it('should delete the script tag content from script tags with no src when allowedScriptHostnames is present', function() {
    assert.equal(sanitizeHtml('<script>alert("evil")</script>', {
      allowedTags: [ 'script' ],
      allowVulnerableTags: true,
      allowedAttributes: {
        script: [ 'src' ]
      },
      allowedScriptHostnames: [ 'www.authorized.com' ]
    }), '<script></script>');
  });
  it('should delete the script tag content from script tags with no src when allowedScriptDomains is present', function() {
    assert.equal(sanitizeHtml('<script>alert("evil")</script>', {
      allowedTags: [ 'script' ],
      allowVulnerableTags: true,
      allowedAttributes: {
        script: [ 'src' ]
      },
      allowedScriptDomains: [ 'www.authorized.com' ]
    }), '<script></script>');
  });
  it('Should allow hostnames in a script that are in allowedScriptHostnames', function() {
    assert.equal(sanitizeHtml('<script src="https://www.authorized.com/lib.js"></script>', {
      allowedTags: [ 'script' ],
      allowVulnerableTags: true,
      allowedAttributes: {
        script: [ 'src' ]
      },
      allowedScriptHostnames: [ 'www.authorized.com' ]
    }), '<script src="https://www.authorized.com/lib.js"></script>');
  });
  it('Should allow hostnames in an iframe that are in allowedIframeHostnames', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://www.youtube.com/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com', 'player.vimeo.com' ]
      }), '<iframe src="https://www.youtube.com/embed/c2IlcS7AHxM"></iframe>'
    );
  });
  it('Should remove iframe src urls that are not included in allowedIframeHostnames', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://www.embed.vevo.com/USUV71704255"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com', 'player.vimeo.com' ]
      }), '<iframe></iframe>'
    );
  });
  it('Should not allow iframe urls that do not have proper hostname', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://www.vimeo.com/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com', 'player.vimeo.com' ]
      }), '<iframe></iframe>'
    );
  });
  it('Should allow iframe through if no hostname option is set', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://www.vimeo.com/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        }
      }), '<iframe src="https://www.vimeo.com/embed/c2IlcS7AHxM"></iframe>'
    );
  });
  it('Should allow domains in an iframe that are in allowedIframeDomains', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://www.foo.us02web.zoom.us/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeDomains: [ 'zoom.us' ]
      }), '<iframe src="https://www.foo.us02web.zoom.us/embed/c2IlcS7AHxM"></iframe>'
    );
  });
  it('Should allow second-level domains in an iframe that are in allowedIframeDomains', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://zoom.us/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeDomains: [ 'zoom.us' ]
      }), '<iframe src="https://zoom.us/embed/c2IlcS7AHxM"></iframe>'
    );
  });
  it('Should remove iframe src urls that are not included in allowedIframeDomains', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://www.prefix.us02web.zoom.us/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeDomains: [ 'vimeo.com' ]
      }), '<iframe></iframe>'
    );
  });
  it('Should remove iframe src urls with host that ends as allowed domains but not preceded with a dot', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://www.zoomzoom.us/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeDomains: [ 'zoom.us' ]
      }), '<iframe></iframe>'
    );
  });
  it('Should allow hostnames in an iframe that are in allowedIframeHostnames and are not in allowedIframeDomains', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://www.youtube.com/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com', 'player.vimeo.com' ],
        allowedIframeDomains: [ 'zoom.us' ]
      }), '<iframe src="https://www.youtube.com/embed/c2IlcS7AHxM"></iframe>'
    );
  });
  it('Should allow hostnames in an iframe that are not in allowedIframeHostnames ' +
     'and are allowlisted in allowedIframeDomains', function() {
    assert.equal(
      sanitizeHtml('<iframe src="https://www.us02web.zoom.us/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com', 'player.vimeo.com' ],
        allowedIframeDomains: [ 'zoom.us' ]
      }), '<iframe src="https://www.us02web.zoom.us/embed/c2IlcS7AHxM"></iframe>'
    );
  });
  it('Should allow relative URLs for iframes by default', function() {
    assert.equal(
      sanitizeHtml('<iframe src="/foo"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        }
      }), '<iframe src="/foo"></iframe>'
    );
  });
  it('Should allow relative URLs for iframes', function() {
    assert.equal(
      sanitizeHtml('<iframe src="/foo"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowIframeRelativeUrls: true
      }), '<iframe src="/foo"></iframe>'
    );
  });
  it('Should remove relative URLs for iframes', function() {
    assert.equal(
      sanitizeHtml('<iframe src="/foo"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowIframeRelativeUrls: false
      }), '<iframe></iframe>'
    );
  });
  it('Should remove relative URLs for iframes when other hostnames are specified in allowedIframeHostnames', function() {
    assert.equal(
      sanitizeHtml('<iframe src="/foo"></iframe><iframe src="https://www.youtube.com/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com' ]
      }), '<iframe></iframe><iframe src="https://www.youtube.com/embed/c2IlcS7AHxM"></iframe>'
    );
  });
  it('Should allow relative and allowlisted hostname URLs for iframes', function() {
    assert.equal(
      sanitizeHtml('<iframe src="/foo"></iframe><iframe src="https://www.youtube.com/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowIframeRelativeUrls: true,
        allowedIframeHostnames: [ 'www.youtube.com' ]
      }), '<iframe src="/foo"></iframe><iframe src="https://www.youtube.com/embed/c2IlcS7AHxM"></iframe>'
    );
  });
  it('Should allow protocol-relative URLs for the right domain for iframes', function() {
    assert.equal(
      sanitizeHtml('<iframe src="//www.youtube.com/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com', 'player.vimeo.com' ]
      }), '<iframe src="//www.youtube.com/embed/c2IlcS7AHxM"></iframe>'
    );
  });
  it('Should not allow protocol-relative iframe urls that do not have proper hostname', function() {
    assert.equal(
      sanitizeHtml('<iframe src="//www.vimeo.com/embed/c2IlcS7AHxM"></iframe>', {
        allowedTags: [ 'p', 'iframe', 'a', 'img', 'i' ],
        allowedAttributes: {
          iframe: [ 'src', 'href' ],
          a: [ 'src', 'href' ],
          img: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com', 'player.vimeo.com' ]
      }), '<iframe></iframe>'
    );
  });
  it('Should only allow attributes to have any combination of specific values', function() {
    assert.equal(
      sanitizeHtml('<iframe name="IFRAME" allowfullscreen="true" sandbox="allow-forms allow-modals allow-orientation-lock allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation allow-same-origin allow-scripts allow-top-navigation"></iframe>', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'iframe' ]),
        allowedAttributes: {
          iframe: [
            {
              name: 'sandbox',
              multiple: true,
              values: [ 'allow-popups', 'allow-same-origin', 'allow-scripts' ]
            },
            'allowfullscreen'
          ]
        }
      }), '<iframe allowfullscreen="true" sandbox="allow-popups allow-same-origin allow-scripts"></iframe>');
  });
  it('Should only allow attributes that match a specific value', function() {
    assert.equal(
      sanitizeHtml('<iframe sandbox="allow-popups allow-modals"></iframe><iframe sandbox="allow-popups"></iframe><iframe sandbox="allow-scripts"></iframe>', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'iframe' ]),
        allowedAttributes: {
          iframe: [
            {
              name: 'sandbox',
              multiple: false,
              values: [ 'allow-popups', 'allow-same-origin', 'allow-scripts' ]
            }
          ]
        }
      }), '<iframe sandbox></iframe><iframe sandbox="allow-popups"></iframe><iframe sandbox="allow-scripts"></iframe>');
  }
  );
  it('Should apply value rules listed under the * wildcard to every tag', function() {
    assert.equal(
      sanitizeHtml('<p dir="rtl">a</p><p dir="evil">b</p><span dir="ltr">c</span>', {
        allowedTags: [ 'p', 'span' ],
        allowedAttributes: {
          '*': [
            {
              name: 'dir',
              values: [ 'ltr', 'rtl' ]
            }
          ]
        }
      }), '<p dir="rtl">a</p><p dir>b</p><span dir="ltr">c</span>');
  });
  it('Should apply * value rules when the tag has its own allowed attributes', function() {
    assert.equal(
      sanitizeHtml('<p class="x" dir="rtl">a</p><span dir="ltr">b</span>', {
        allowedTags: [ 'p', 'span' ],
        allowedAttributes: {
          p: [ 'class' ],
          '*': [
            {
              name: 'dir',
              values: [ 'ltr', 'rtl' ]
            }
          ]
        }
      }), '<p class="x" dir="rtl">a</p><span dir="ltr">b</span>');
  });
  it('Should allow a value allowed by either the tag or the * value rule', function() {
    assert.equal(
      sanitizeHtml('<p dir="auto">a</p><p dir="rtl">b</p><span dir="auto">c</span>', {
        allowedTags: [ 'p', 'span' ],
        allowedAttributes: {
          p: [
            {
              name: 'dir',
              values: [ 'auto' ]
            }
          ],
          '*': [
            {
              name: 'dir',
              values: [ 'ltr', 'rtl' ]
            }
          ]
        }
      }), '<p dir="auto">a</p><p dir="rtl">b</p><span dir>c</span>');
  });
  it('Should not allow cite urls that do not have an allowed scheme', function() {
    assert.equal(
      sanitizeHtml('<q cite="http://www.google.com">HTTP</q><q cite="https://www.google.com">HTTPS</q><q cite="mailto://www.google.com">MAILTO</q><q cite="tel://www.google.com">TEL</q><q cite="ms-calculator:">ms-calculator</q><q cite="ftp://www.google.com">FTP</q><q cite="data://www.google.com">DATA</q><q cite="ldap://www.google.com">LDAP</q><q cite="acrobat://www.google.com">ACROBAT</q><q cite="vbscript://www.google.com">VBSCRIPT</q><q cite="file://www.google.com">FILE</q><q cite="rlogin://www.google.com">RLOGIN</q><q cite="webcal://www.google.com">WEBCAL</q><q cite="javascript://www.google.com">JAVASCRIPT</q><q cite="mms://www.google.com">MMS</q>', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'q' ]),
        allowedAttributes: { q: [ 'cite' ] },
        allowedSchemes: sanitizeHtml.defaults.allowedSchemes.concat([ 'tel' ])
      }), '<q cite="http://www.google.com">HTTP</q><q cite="https://www.google.com">HTTPS</q><q cite="mailto://www.google.com">MAILTO</q><q cite="tel://www.google.com">TEL</q><q>ms-calculator</q><q cite="ftp://www.google.com">FTP</q><q>DATA</q><q>LDAP</q><q>ACROBAT</q><q>VBSCRIPT</q><q>FILE</q><q>RLOGIN</q><q>WEBCAL</q><q>JAVASCRIPT</q><q>MMS</q>');
  });
  it('Should encode &, <, > and where necessary, "', function() {
    assert.equal(sanitizeHtml('"< & >" <span class="&#34;test&#34;">cool</span>', {
      allowedTags: [ 'span' ],
      allowedAttributes: {
        span: [ 'class' ]
      }
    }), '"&lt; &amp; &gt;" <span class="&quot;test&quot;">cool</span>');
  });
  it('Should not pass through &0; unescaped if decodeEntities is true (the default)', function() {
    assert.equal(sanitizeHtml('<img src="<0&0;0.2&" />', { allowedTags: [ 'img' ] }), '<img src="&lt;0&amp;0;0.2&amp;" />');
  });
  it('Should not double encode ampersands on HTML entities if decodeEntities is false (TODO more tests, this is too loose to rely upon)', function() {
    const textIn = 'This &amp; & that &reg; &#x0000A; &#10; &plusmn; OK?';
    const expectedResult = 'This &amp; &amp; that &reg; &#x0000A; &#10; &plusmn; OK?';
    const sanitizeHtmlOptions = {
      parser: {
        decodeEntities: false
      }
    };
    assert.equal(sanitizeHtml(textIn, sanitizeHtmlOptions), expectedResult);
  });
  it('Should not double encode ampersands on named HTML entities longer than 20 characters if decodeEntities is false', function() {
    assert.equal(
      sanitizeHtml('&CounterClockwiseContourIntegral; &amp;', {
        parser: {
          decodeEntities: false
        }
      }),
      '&CounterClockwiseContourIntegral; &amp;'
    );
  });
  // TODO: make this test and similar tests for entities that are not
  // strictly valid pass, at which point decodeEntities: false is safe
  // to use.
  //
  // it('Should not pass through &0;
  // (a bogus entity) unescaped if decodeEntities is false', function() {
  //   assert.equal(sanitizeHtml(
  //     '<img src="<0&0;0.2&" />', {
  //       allowedTags: ['img'],
  //       parser: {
  //         decodeEntities: false
  //       }
  //     }), '<img src="&lt;0&amp;0;0.2&amp;" />');
  // });
  it('should escape markup not allowlisted and all its children in recursive mode', function() {
    assert.equal(
      sanitizeHtml('<div><wiggly>Hello<p>World</p></wiggly></div>', { disallowedTagsMode: 'recursiveEscape' }),
      '<div>&lt;wiggly&gt;Hello&lt;p&gt;World&lt;/p&gt;&lt;/wiggly&gt;</div>'
    );
  });
  it('should escape markup not allowlisted and but not its children', function() {
    assert.equal(
      sanitizeHtml('<div><wiggly>Hello<p>World</p></wiggly></div>', { disallowedTagsMode: 'escape' }),
      '<div>&lt;wiggly&gt;Hello<p>World</p>&lt;/wiggly&gt;</div>'
    );
  });
  it('should escape markup even when decodeEntities is false', function() {
    assert.equal(
      sanitizeHtml('<wiggly>Hello</wiggly>', {
        disallowedTagsMode: 'escape',
        parser: { decodeEntities: false }
      }),
      '&lt;wiggly&gt;Hello&lt;/wiggly&gt;'
    );
  });
  it('should escape markup not allowlisted even within allowed markup', function() {
    assert.equal(
      sanitizeHtml('<div><wiggly>Hello<p>World</p><tiggly>JS</tiggly></wiggly></div>', { disallowedTagsMode: 'recursiveEscape' }),
      '<div>&lt;wiggly&gt;Hello&lt;p&gt;World&lt;/p&gt;&lt;tiggly&gt;JS&lt;/tiggly&gt;&lt;/wiggly&gt;</div>'
    );
  });
  it('should escape markup not allowlisted even within allowed markup, but not the allowed markup itself', function() {
    assert.equal(
      sanitizeHtml('<div><wiggly>Hello<p>World</p><tiggly>JS</tiggly></wiggly></div>', { disallowedTagsMode: 'escape' }),
      '<div>&lt;wiggly&gt;Hello<p>World</p>&lt;tiggly&gt;JS&lt;/tiggly&gt;&lt;/wiggly&gt;</div>'
    );
  });
  it('allows markup of depth 6 with a nestingLimit of depth 6', function() {
    assert.equal(
      sanitizeHtml('<div><div><div><div><div><div></div></div></div></div></div></div>', { nestingLimit: 6 }),
      '<div><div><div><div><div><div></div></div></div></div></div></div>'
    );
  });
  it('disallows markup of depth 7 with a nestingLimit of depth 6', function() {
    assert.equal(
      // 7 divs here
      sanitizeHtml('<div><div><div><div><div><div><div>nested text</div></div></div></div></div></div></div>', { nestingLimit: 6 }),
      // only 6 kept
      '<div><div><div><div><div><div>nested text</div></div></div></div></div></div>'
    );
  });
  it('should not allow simple append attacks on iframe hostname validation', function() {
    assert.equal(
      sanitizeHtml('<iframe src=//www.youtube.comissocool>', {
        allowedTags: [ 'iframe' ],
        allowedAttributes: {
          iframe: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com' ]
      }),
      '<iframe></iframe>'
    );
  });
  it('should not allow IDNA (Internationalized Domain Name) iframe validation bypass attacks', function() {
    assert.equal(
      sanitizeHtml('<iframe src=//www.youtube.com%C3%9E.93.184.216.34.nip.io>', {
        allowedTags: [ 'iframe' ],
        allowedAttributes: {
          iframe: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com' ]
      }),
      '<iframe></iframe>'
    );
  });
  it('should parse path-rooted relative URLs sensibly', function() {
    assert.equal(
      sanitizeHtml('<a href="/foo"></a>'),
      '<a href="/foo"></a>'
    );
  });
  it('should parse bare relative URLs sensibly', function() {
    assert.equal(
      sanitizeHtml('<a href="foo"></a>'),
      '<a href="foo"></a>'
    );
  });
  it('should parse ../ relative URLs sensibly', function() {
    assert.equal(
      sanitizeHtml('<a href="../../foo"></a>'),
      '<a href="../../foo"></a>'
    );
  });
  it('should parse protocol relative URLs sensibly', function() {
    assert.equal(
      sanitizeHtml('<a href="//foo.com/foo"></a>'),
      '<a href="//foo.com/foo"></a>'
    );
  });
  it('should reject attempts to hack our use of a relative: protocol in our test base URL', function() {
    assert.equal(
      sanitizeHtml('<iframe src="relative://relative-test/aha">', {
        allowedTags: [ 'iframe' ],
        allowedAttributes: {
          iframe: [ 'src' ]
        }
      }),
      '<iframe></iframe>'
    );
  });
  it('Should prevent hostname bypass using protocol-relative src', function () {
    assert.strictEqual(
      sanitizeHtml('<iframe src="/\\example.com"></iframe>', {
        allowedTags: [ 'iframe' ],
        allowedAttributes: {
          iframe: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com' ],
        allowIframeRelativeUrls: true
      }), '<iframe></iframe>'
    );
    assert.strictEqual(
      sanitizeHtml('<iframe src="\\/example.com"></iframe>', {
        allowedTags: [ 'iframe' ],
        allowedAttributes: {
          iframe: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com' ],
        allowIframeRelativeUrls: true
      }), '<iframe></iframe>'
    );
    const linefeed = decodeURIComponent('%0A');
    assert.strictEqual(
      sanitizeHtml('<iframe src="/' + linefeed + '\\example.com"></iframe>', {
        allowedTags: [ 'iframe' ],
        allowedAttributes: {
          iframe: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com' ],
        allowIframeRelativeUrls: true
      }), '<iframe></iframe>'
    );
    const creturn = decodeURIComponent('%0D');
    assert.strictEqual(
      sanitizeHtml('<iframe src="/' + creturn + '\\example.com"></iframe>', {
        allowedTags: [ 'iframe' ],
        allowedAttributes: {
          iframe: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com' ],
        allowIframeRelativeUrls: true
      }), '<iframe></iframe>'
    );
    const tab = decodeURIComponent('%09');
    assert.strictEqual(
      sanitizeHtml('<iframe src="/' + tab + '\\example.com"></iframe>', {
        allowedTags: [ 'iframe' ],
        allowedAttributes: {
          iframe: [ 'src' ]
        },
        allowedIframeHostnames: [ 'www.youtube.com' ],
        allowIframeRelativeUrls: true
      }), '<iframe></iframe>'
    );
  });
  it('Should allow protocol-relative URLs for script tag', function() {
    assert.equal(
      sanitizeHtml('<script src="//example.com/script.js"></script>', {
        allowedTags: [ 'script' ],
        allowedAttributes: {
          script: [ 'src' ]

        }
      }), '<script src="//example.com/script.js"></script>'
    );
  });
  it('should not automatically attach close tag for escaped tags in escape mode', function() {
    assert.equal(sanitizeHtml('<test>Hello', {
      disallowedTagsMode: 'escape'
    }), '&lt;test&gt;Hello');
  });
  it('should not automatically attach close tag for escaped tags in recursiveEscape mode', function() {
    assert.equal(sanitizeHtml('<test><test><test><test><test>Hello', {
      disallowedTagsMode: 'recursiveEscape'
    }), '&lt;test&gt;&lt;test&gt;&lt;test&gt;&lt;test&gt;&lt;test&gt;Hello');
  });
  it('should discard unclosed disallowed tags', function() {
    assert.equal(sanitizeHtml('<test>Hello', {
      disallowedTagsMode: 'discard'
    }), 'Hello');
  });
  it('should escape unclosed tags without closing bracket in escape mode', function() {
    assert.equal(sanitizeHtml('<hello', {
      disallowedTagsMode: 'escape'
    }), '&lt;hello');
  });
  it('should escape unclosed tags without closing bracket in recursiveEscape mode', function() {
    assert.equal(sanitizeHtml('<hello', {
      disallowedTagsMode: 'recursiveEscape'
    }), '&lt;hello');
  });
  it('should escape unclosed tags with attributes but no closing bracket in escape mode', function() {
    assert.equal(sanitizeHtml('<hello you', {
      disallowedTagsMode: 'escape'
    }), '&lt;hello you');
  });
  it('should escape unclosed tags with attributes but no closing bracket in recursiveEscape mode', function() {
    assert.equal(sanitizeHtml('<hello you', {
      disallowedTagsMode: 'recursiveEscape'
    }), '&lt;hello you');
  });
  it('should discard unclosed tags without closing bracket in discard mode', function() {
    assert.equal(sanitizeHtml('<hello', {
      disallowedTagsMode: 'discard'
    }), '');
  });
  it('should escape text followed by unclosed tag in escape mode', function() {
    assert.equal(sanitizeHtml('Hello <world', {
      disallowedTagsMode: 'escape'
    }), 'Hello &lt;world');
  });
  it('should escape text followed by unclosed tag in recursiveEscape mode', function() {
    assert.equal(sanitizeHtml('Hello <world', {
      disallowedTagsMode: 'recursiveEscape'
    }), 'Hello &lt;world');
  });
  it('should remove non-boolean attributes that are empty', function() {
    assert.equal(sanitizeHtml('<a href target="_blank">hello</a>', {
    }), '<a target="_blank">hello</a>');
  });
  it('should not remove non-boolean attributes that are empty when disabled', function() {
    assert.equal(sanitizeHtml('<a href target="_blank">hello</a>', {
      nonBooleanAttributes: []
    }), '<a href target="_blank">hello</a>');
  });
  it('should not remove boolean attributes that are empty', function() {
    assert.equal(sanitizeHtml('<input checked form type="checkbox" />', {
      allowedTags: 'input',
      allowedAttributes: {
        input: [ 'checked', 'form', 'type' ]
      }
    }), '<input checked type="checkbox" />');
  });
  it('should remove boolean attributes that are empty when wildcard * passed in', function() {
    assert.equal(sanitizeHtml('<input checked form type="checkbox" />', {
      allowedTags: 'input',
      allowedAttributes: {
        input: [ 'checked', 'form', 'type' ]
      },
      nonBooleanAttributes: [ '*' ]
    }), '<input type="checkbox" />');
  });
  it('should not remove empty alt attribute value by default', function() {
    assert.equal(sanitizeHtml('<img alt="" src="https://example.com/" />', {
      allowedAttributes: { img: [ 'alt', 'src' ] },
      allowedTags: [ 'img' ]
    }), '<img alt="" src="https://example.com/" />');
  });
  it('should convert the implicit empty alt attribute value to be an empty string by default', function() {
    assert.equal(sanitizeHtml('<img alt src="https://example.com/" />', {
      allowedAttributes: { img: [ 'alt', 'src' ] },
      allowedTags: [ 'img' ]
    }), '<img alt="" src="https://example.com/" />');
  });
  it('should not remove empty alt attribute value by default when an empty nonBooleanAttributes option passed in', function() {
    assert.equal(sanitizeHtml('<img alt="" src="https://example.com/" />', {
      allowedAttributes: { img: [ 'alt', 'src' ] },
      allowedTags: [ 'img' ],
      nonBooleanAttributes: []
    }), '<img alt="" src="https://example.com/" />');
  });
  it('should not remove the empty attributes specified in allowedEmptyAttributes option', function() {
    assert.equal(sanitizeHtml('<img alt="" src="" />', {
      allowedAttributes: { img: [ 'alt', 'src' ] },
      allowedTags: [ 'img' ],
      allowedEmptyAttributes: [ 'alt', 'src' ]
    }), '<img alt="" src="" />');
  });
  it('should remove all the empty attributes when an empty allowedEmptyAttributes option passed in', function() {
    assert.equal(sanitizeHtml('<img alt="" src="https://example.com/" target="" />', {
      allowedAttributes: { img: [ 'alt', 'src' ] },
      allowedTags: [ 'img' ],
      allowedEmptyAttributes: []
    }), '<img src="https://example.com/" />');
  });
  it('should support SVG tags', () => {
    assert.equal(sanitizeHtml('<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><defs><linearGradient id="myGradient" gradientTransform="rotate(90)"><stop offset="5%" stop-color="gold"></stop><stop offset="95%" stop-color="red"></stop></linearGradient></defs><circle cx="5" cy="5" r="4" fill="url(\'#myGradient\')"></circle></svg>', {
      allowedTags: [ 'svg', 'g', 'defs', 'linearGradient', 'stop', 'circle' ],
      allowedAttributes: false,
      parser: {
        lowerCaseTags: false,
        lowerCaseAttributeNames: false
      }
    }), '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><defs><linearGradient id="myGradient" gradientTransform="rotate(90)"><stop offset="5%" stop-color="gold"></stop><stop offset="95%" stop-color="red"></stop></linearGradient></defs><circle cx="5" cy="5" r="4" fill="url(\'#myGradient\')"></circle></svg>');
  });
  it('should not process style sourceMappingURL with postCSS', () => {
    assert.equal(sanitizeHtml('<a style=\'background-image: url("/*# sourceMappingURL=../index.js */");\'></a>', {
      allowedAttributes: {
        ...sanitizeHtml.defaults.allowedAttributes,
        a: [ 'style' ]
      }
    }), '<a style="background-image:url(&quot;/*# sourceMappingURL=../index.js */&quot;)"></a>');
  });
  it('should completely remove disallowed tags with nested content', () => {
    const inputHtml = '<div>Some Text<p>Allowed content</p><script>var x = "Disallowed script";</script><span>More allowed content</span> Another Text</div>';
    const expectedOutput = '<p>Allowed content</p><span>More allowed content</span>';
    const sanitizedHtml = sanitizeHtml(inputHtml, {
      allowedTags: [ 'p', 'span' ],
      disallowedTagsMode: 'completelyDiscard'
    });
    assert.equal(sanitizedHtml, expectedOutput);
  });
  it('should remove top level tag\'s content', () => {
    const inputHtml = 'Some Text<p>paragraph content</p> content';
    const expectedOutput = '<p>paragraph content</p>';
    const sanitizedHtml = sanitizeHtml(inputHtml, {
      allowedTags: [ 'p' ],
      disallowedTagsMode: 'completelyDiscard'
    });
    assert.equal(sanitizedHtml, expectedOutput);
  });
  it('should completely remove disallowed tag with unclosed tag', () => {
    const inputHtml = '<div>Some Text<p>paragraph content</p>some text';
    const expectedOutput = '<p>paragraph content</p>';
    const sanitizedHtml = sanitizeHtml(inputHtml, {
      allowedTags: [ 'p' ],
      disallowedTagsMode: 'completelyDiscard'
    });

    assert.equal(sanitizedHtml, expectedOutput);
  });
  it('should transform text content of tags even if they originally had none', () => {
    const inputHtml = '<div></div>';
    const expectedOutput = 'new content';
    const sanitizedHtml = sanitizeHtml(inputHtml, {
      allowedTags: [],
      transformTags: {
        div: () => ({ text: 'new content' })
      }
    });

    assert.equal(sanitizedHtml, expectedOutput);
  });
  it('should call onOpenTag and onCloseTag callbacks', () => {
    const onOpenTag = sinon.spy();
    const onCloseTag = sinon.spy();
    const inputHtml = '<div id="one">Some Text<p id="two">paragraph content</p><p id="three">some text</div>';
    sanitizeHtml(inputHtml, {
      allowedTags: [ 'p' ],
      onOpenTag,
      onCloseTag
    });
    assert.equal(onOpenTag.callCount, 3);
    assert.equal(onOpenTag.getCall(0).calledWith('div', { id: 'one' }), true);
    assert.equal(onOpenTag.getCall(1).calledWith('p', { id: 'two' }), true);
    assert.equal(onOpenTag.getCall(2).calledWith('p', { id: 'three' }), true);
    assert.equal(onCloseTag.callCount, 3);
    assert.equal(onCloseTag.getCall(0).calledWith('p', false), true);
    assert.equal(onCloseTag.getCall(1).calledWith('p', true), true);
    assert.equal(onCloseTag.getCall(2).calledWith('div', false), true);
  });
  it('should insert spaces between removed tags whose content we keep', () => {
    const inputHtml = 'Text&#39;s here<div>it&#39;s here</div><div><p>it&#39;s there</p></div>and <b>also</b> here';
    const expectedOutput = 'Text\'s here it\'s here it\'s there and <b>also</b> here';
    const allowedTags = [ 'b' ];
    let addSpace = false;
    const sanitizedHtml = sanitizeHtml(
      inputHtml,
      {
        allowedTags,
        onOpenTag: (tag) => {
          addSpace = !allowedTags.includes(tag);
        },
        onCloseTag: (tag) => {
          addSpace = !allowedTags.includes(tag);
        },
        textFilter: (text) => {
          if (addSpace) {
            addSpace = false;
            return ' ' + text;
          }
          return text;
        }
      }
    );
    assert.equal(sanitizedHtml, expectedOutput);
  });
  it('should not preserve attributes on escaped disallowed tags when `preserveEscapedAttributes` is false', () => {
    const inputHtml = '<div class="foo">Some Text</div>';
    const expectedOutput = '&lt;div&gt;Some Text&lt;/div&gt;';
    const sanitizedHtml = sanitizeHtml(inputHtml, {
      allowedTags: [],
      disallowedTagsMode: 'escape',
      preserveEscapedAttributes: false
    });

    assert.equal(sanitizedHtml, expectedOutput);
  });
  it('should preserve attributes on escaped disallowed tags when `preserveEscapedAttributes` is true', () => {
    const inputHtml = '<div class="foo">Some Text</div>';
    const expectedOutput = '&lt;div class="foo"&gt;Some Text&lt;/div&gt;';
    const sanitizedHtml = sanitizeHtml(inputHtml, {
      allowedTags: [],
      disallowedTagsMode: 'escape',
      preserveEscapedAttributes: true
    });

    assert.equal(sanitizedHtml, expectedOutput);
  });
  it('should ignore the `preserveEscapedAttributes` option when discarding diallowed tags (rather than escaping)', () => {
    const inputHtml = '<div class="foo">Some Text</div>';
    const sanitizedHtmlPreservedAttrsTrue = sanitizeHtml(inputHtml, {
      allowedTags: [],
      disallowedTagsMode: 'discard',
      preserveEscapedAttributes: true
    });
    const sanitizedHtmlPreservedAttrsFalse = sanitizeHtml(inputHtml, {
      allowedTags: [],
      disallowedTagsMode: 'discard',
      preserveEscapedAttributes: false
    });

    assert.equal(sanitizedHtmlPreservedAttrsTrue, sanitizedHtmlPreservedAttrsFalse);
  });
  it('should not allow script tag injection via escaped entities in option tag', () => {
    const inputHtml = '<option>&lt;script&gt;alert(1)&lt;/script&gt;</option>';
    const result = sanitizeHtml(inputHtml, { allowedTags: [ 'option' ] });
    assert.strictEqual(result, '<option>&lt;script&gt;alert(1)&lt;/script&gt;</option>');
  });
  it('should not double-encode entities inside an allowed option element', function() {
    assert.equal(
      sanitizeHtml('<option>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</option>',
        { allowedTags: [ 'option' ] }
      ), '<option>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</option>'
    );
  });
  it('should not double-encode entities inside an allowed xmp element', function() {
    assert.equal(
      sanitizeHtml('<xmp>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</xmp>',
        { allowedTags: [ 'xmp' ] }
      ), '<xmp>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</xmp>'
    );
  });
  it('should correctly maintain escaping when allowing an xmp element', function() {
    assert.equal(
      sanitizeHtml('!<xmp>&lt;/xmp&gt;&lt;svg/onload=prompt`xs`&gt;</xmp>!',
        { allowedTags: [ 'xmp' ] }
      ), '!<xmp>&lt;/xmp&gt;&lt;svg/onload=prompt`xs`&gt;</xmp>!'
    );
  });
  it('should not reuse a discarded tag\'s transformed name for a later closing tag', function() {
    // A transform renames some links to a tag that is not allowed. The discarded
    // tag must not leave its new name behind for the next tag closed at that depth.
    const options = {
      allowedTags: [ 'a', 'p' ],
      allowedAttributes: { a: [ 'href' ] },
      transformTags: {
        a: (tagName, attribs) => (attribs.href
          ? {
            tagName,
            attribs
          }
          : {
            tagName: 'span',
            attribs: {}
          })
      }
    };
    assert.equal(
      sanitizeHtml('<p><a>no link</a> then <a href="https://example.com">link</a></p>', options),
      '<p>no link then <a href="https://example.com">link</a></p>'
    );
    assert.equal(
      sanitizeHtml('<p><a>one</a> <a>two</a> <a href="https://example.com">three</a></p>', options),
      '<p>one two <a href="https://example.com">three</a></p>'
    );
  });

  it('should sanitize away disallowed iframe without escaping fallback html', function() {
    // Regression for #5550: htmlparser2 treats iframe as raw-text, so an
    // unclosed iframe's following markup arrives as text and must be
    // re-sanitized rather than escaped when the iframe is discarded.
    assert.equal(
      sanitizeHtml('<iframe src="http://nono.ohno"><i>test</i>'),
      '<i>test</i>'
    );
  });
  it('should re-sanitize closed disallowed iframe fallback html', function() {
    assert.equal(
      sanitizeHtml('<iframe src="http://nono.ohno"><i>test</i></iframe>'),
      '<i>test</i>'
    );
  });
  it('should not allow XSS via disallowed iframe fallback markup', function() {
    assert.equal(
      sanitizeHtml('<iframe src="http://evil"><img src=x onerror=alert(1)><b>ok</b>'),
      '<b>ok</b>'
    );
  });
  describe('GHSA-c9rx-x947-fp3h: nested discarded iframe fallback', function() {
    it('should not overflow the stack on deeply nested unclosed iframes', function() {
      assert.doesNotThrow(function() {
        sanitizeHtml('<iframe>'.repeat(20000));
      });
    });

    it('should not overflow the stack on deeply nested unclosed iframes followed by text', function() {
      let result;
      assert.doesNotThrow(function() {
        result = sanitizeHtml('<iframe>'.repeat(20000) + 'x');
      });
      assert(!/<iframe/i.test(result));
    });

    it('should still keep the fallback of a few nested discarded iframes', function() {
      assert.strictEqual(
        sanitizeHtml('<iframe><p>a</p><iframe><p>b</p><iframe><p>c</p>'),
        '<p>a</p><p>b</p><p>c</p>'
      );
    });

    it('should enforce nestingLimit across a discarded iframe fallback', function() {
      assert.strictEqual(
        sanitizeHtml('<iframe><b><b><iframe><b><b>x', {
          allowedTags: [ 'b' ],
          nestingLimit: 3
        }),
        '<b><b>x</b></b>'
      );
    });

    it('should cap output nesting at nestingLimit with many nested discarded iframes', function() {
      const input = ('<iframe>' + '<b>'.repeat(3)).repeat(50) + 'x';
      const result = sanitizeHtml(input, {
        allowedTags: [ 'b' ],
        nestingLimit: 3
      });
      let depth = 0;
      let max = 0;
      result.replace(/<(\/?)b>/g, function(match, closing) {
        depth += closing ? -1 : 1;
        max = Math.max(max, depth);
        return match;
      });
      assert(max <= 3, `nesting depth ${max} exceeds nestingLimit`);
      assert(result.includes('x'));
    });
  });

  describe('CVE-2026-44990 regression and raw-text edge cases', function() {
    it('should escape raw-text inner content when xmp tag is disallowed and discarded under custom nonTextTags', function() {
      assert.strictEqual(
        sanitizeHtml('<xmp><script>alert(1)</script></xmp>', {
          nonTextTags: [ 'script', 'style' ]
        }),
        '&lt;script&gt;alert(1)&lt;/script&gt;'
      );
    });

    it('should escape raw-text inner content when script tag is disallowed and discarded under empty nonTextTags', function() {
      assert.strictEqual(
        sanitizeHtml('<script><svg onload=alert(1)></script>', {
          nonTextTags: []
        }),
        '&lt;svg onload=alert(1)&gt;'
      );
    });

    it('should escape raw-text inner content when textarea tag is disallowed and discarded', function() {
      assert.strictEqual(
        sanitizeHtml('<textarea><script>alert(1)</script></textarea>', {
          nonTextTags: []
        }),
        '&lt;script&gt;alert(1)&lt;/script&gt;'
      );
    });

    it('should escape raw-text inner content when style tag is disallowed and discarded', function() {
      assert.strictEqual(
        sanitizeHtml('<style><a onload=alert(1)></style>', {
          nonTextTags: []
        }),
        '&lt;a onload=alert(1)&gt;'
      );
    });

    it('should handle malformed or unclosed raw-text tags correctly', function() {
      assert.strictEqual(
        sanitizeHtml('<xmp><script>alert(1)', {
          nonTextTags: [ 'script', 'style' ]
        }),
        '&lt;script&gt;alert(1)'
      );
    });

    it('should handle sibling raw-text elements correctly without leaking states', function() {
      // htmlparser2 >= 11 treats <noembed> as a raw-text element, so its inner
      // `<script>...</script>` arrives as literal text and is escaped (inert)
      // rather than unwrapped. <noscript> content is still parsed normally, so
      // its disallowed <style> is dropped and only `body{}` is kept. Either way
      // nothing executable leaks.
      assert.strictEqual(
        sanitizeHtml('<noembed><script>alert(1)</script></noembed><noscript><style>body{}</style></noscript>', {
          nonTextTags: []
        }),
        '&lt;script&gt;alert(1)&lt;/script&gt;body{}'
      );
    });
  });

  describe('GHSA-jxwj-j7wr-gfrw: literal-solidus RCDATA end-tag bypass in raw-text tags', function() {
    // Original vulnerability: htmlparser2 <= 10.x did not recognize an end tag
    // with a trailing solidus (e.g. `</textarea/>` or `</xmp/>`) as closing a
    // raw-text element, so it kept everything after it as raw text. A
    // spec-compliant browser (parse5/WHATWG) DOES treat `</textarea/>` as a
    // valid close, so any markup after it is parsed as a live element. Because
    // textarea/xmp content was re-emitted without escaping, that smuggled live
    // markup passed through — an allowedTags bypass / mutation-XSS.
    //
    // This is now defended at two layers, so the whole family of solidus
    // breakouts is inert:
    //   1. htmlparser2 >= 11 fixes the tokenization, so `</textarea/>` closes
    //      the element and the trailing markup becomes a separate,
    //      non-allowlisted tag that is dropped (output `<textarea></textarea>`).
    //   2. sanitize-html still escapes any raw text it emits for these tags, so
    //      even a mis-tokenizing parser cannot leak a live `<`. textarea is an
    //      RCDATA element (htmlparser2 decodes its entities) and is escaped like
    //      normal text via escapeHtml; xmp is a raw-text element (entities not
    //      decoded) and has only its angle brackets escaped to avoid
    //      double-encoding already-encoded entities.
    it('should neutralize a </textarea/> solidus close that smuggles an img/onerror sink', function() {
      const out = sanitizeHtml('<textarea></textarea/><img src=x onerror="alert(document.domain)">', {
        allowedTags: [ 'textarea' ]
      });
      assert.strictEqual(out, '<textarea></textarea>');
      // Defense in depth: no live sink element may survive in the output.
      assert.ok(!/<img/i.test(out), 'a live <img> must not survive: ' + out);
    });

    it('should neutralize the advisory PoC with the default allowedTags plus textarea', function() {
      const out = sanitizeHtml('<textarea></textarea/><img src=x onerror="alert(document.domain)">', {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'textarea' ])
      });
      assert.strictEqual(out, '<textarea></textarea>');
      assert.ok(!/<img/i.test(out), 'a live <img> must not survive: ' + out);
    });

    it('should neutralize a case-insensitive </TEXTAREA/> solidus close', function() {
      assert.strictEqual(
        sanitizeHtml('<textarea></TEXTAREA/><img src=x onerror=alert(1)>', {
          allowedTags: [ 'textarea' ]
        }),
        '<textarea></textarea>'
      );
    });

    it('should neutralize a solidus close with trailing junk (</textarea/foo>)', function() {
      assert.strictEqual(
        sanitizeHtml('<textarea></textarea/foo><img src=x onerror=alert(1)>', {
          allowedTags: [ 'textarea' ]
        }),
        '<textarea></textarea>'
      );
    });

    it('should neutralize a <script> sink smuggled after </textarea/>', function() {
      assert.strictEqual(
        sanitizeHtml('<textarea></textarea/><script>alert(1)</script>', {
          allowedTags: [ 'textarea' ]
        }),
        '<textarea></textarea>'
      );
    });

    it('should neutralize an <svg onload> sink smuggled after </textarea/>', function() {
      assert.strictEqual(
        sanitizeHtml('<textarea></textarea/><svg onload=alert(1)>', {
          allowedTags: [ 'textarea' ]
        }),
        '<textarea></textarea>'
      );
    });

    it('should neutralize an <iframe> javascript: sink smuggled after </textarea/>', function() {
      assert.strictEqual(
        sanitizeHtml('<textarea></textarea/><iframe src=javascript:alert(1)>', {
          allowedTags: [ 'textarea' ]
        }),
        '<textarea></textarea>'
      );
    });

    it('should neutralize a </xmp/> solidus close that smuggles an img/onerror sink', function() {
      const out = sanitizeHtml('<xmp></xmp/><img src=x onerror=alert(1)>', {
        allowedTags: [ 'xmp' ]
      });
      assert.strictEqual(out, '<xmp></xmp>');
      assert.ok(!/<img/i.test(out), 'a live <img> must not survive: ' + out);
    });

    it('should neutralize a <script> sink smuggled after </xmp/>', function() {
      assert.strictEqual(
        sanitizeHtml('<xmp></xmp/><script>alert(1)</script>', {
          allowedTags: [ 'xmp' ]
        }),
        '<xmp></xmp>'
      );
    });

    it('should escape literal raw markup inside an allowed xmp so it cannot go live', function() {
      // Exercises the xmp raw-text escaping directly: <xmp> is a raw-text
      // element, so htmlparser2 hands us `<img ...>` as literal text; escaping
      // the angle brackets keeps it inert when the output is re-parsed.
      const out = sanitizeHtml('<xmp><img src=x onerror=alert(1)></xmp>', {
        allowedTags: [ 'xmp' ]
      });
      assert.strictEqual(out, '<xmp>&lt;img src=x onerror=alert(1)&gt;</xmp>');
      assert.ok(!/<img/i.test(out), 'a live <img> must not survive: ' + out);
    });

    it('should round-trip decoded entities inside an allowed textarea without under- or double-encoding', function() {
      // Exercises the textarea RCDATA escaping directly: htmlparser2 decodes
      // `&lt;` and `&amp;` to `<` and `&`, and escapeHtml must re-encode both.
      assert.strictEqual(
        sanitizeHtml('<textarea>a &lt; b &amp; c</textarea>', {
          allowedTags: [ 'textarea' ]
        }),
        '<textarea>a &lt; b &amp; c</textarea>'
      );
    });

    it('should still not double-encode already-encoded entities inside an allowed textarea', function() {
      assert.strictEqual(
        sanitizeHtml('<textarea>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</textarea>', {
          allowedTags: [ 'textarea' ]
        }),
        '<textarea>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</textarea>'
      );
    });

    it('should still not double-encode already-encoded entities inside an allowed xmp', function() {
      assert.strictEqual(
        sanitizeHtml('<xmp>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</xmp>', {
          allowedTags: [ 'xmp' ]
        }),
        '<xmp>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</xmp>'
      );
    });
  });

  describe('SVG/MathML foreign-content raw-text XSS (allowlist bypass)', function() {
    // Background: sanitize-html reads the content of raw-text elements
    // (<textarea>, <xmp>) as plain text, because in the HTML namespace a browser
    // does the same. That assumption breaks inside SVG/MathML foreign content,
    // where the HTML5 parser treats <textarea>/<xmp> as ordinary foreign
    // elements and parses their contents as live markup — an allowlist bypass
    // if a sanitizer keeps the raw text (e.g.
    // `<svg><textarea><img src=x onerror=alert(1)></textarea></svg>`).
    //
    // htmlparser2 >= 11 is namespace-aware and closes this differential in the
    // parser: inside <svg>/<math> it also parses <textarea>/<xmp> as ordinary
    // elements, so a nested <img> arrives as a real CHILD element and is dropped
    // by the allowlist (or has its handler attributes stripped) instead of
    // surviving as text. At HTML integration points (<foreignObject>, <mtext>)
    // and everywhere outside foreign content these tags are still raw-text, and
    // sanitize-html escapes that text (GHSA-jxwj-j7wr-gfrw, see the suite
    // above). Either path neutralizes the payload; the tests below pin the exact
    // safe output for each. The precondition for the original bug was an
    // allowedTags that paired an svg/math root with textarea or xmp.

    it('should drop an <img> parsed as a real child of a <textarea> directly inside <svg>', function() {
      // In foreign content htmlparser2 >= 11 parses <img> as a real element,
      // not textarea raw-text, so the allowlist drops it (it is not allowed).
      const out = sanitizeHtml('<svg><textarea><img src=x onerror=alert(1)></textarea></svg>', {
        allowedTags: [ 'svg', 'textarea' ],
        allowedAttributes: {}
      });
      assert.strictEqual(out, '<svg><textarea></textarea></svg>');
      assert.ok(!/onerror/i.test(out), 'no live sink may survive: ' + out);
    });

    it('should drop an <img> parsed as a real child of a <textarea> directly inside <math>', function() {
      const out = sanitizeHtml('<math><textarea><img src=x onerror=alert(1)></textarea></math>', {
        allowedTags: [ 'math', 'textarea' ],
        allowedAttributes: {}
      });
      assert.strictEqual(out, '<math><textarea></textarea></math>');
      assert.ok(!/onerror/i.test(out), 'no live sink may survive: ' + out);
    });

    it('should drop an <img> parsed as a real child of an <xmp> directly inside <svg>', function() {
      const out = sanitizeHtml('<svg><xmp><img src=x onerror=alert(1)></xmp></svg>', {
        allowedTags: [ 'svg', 'xmp' ],
        allowedAttributes: {}
      });
      assert.strictEqual(out, '<svg><xmp></xmp></svg>');
      assert.ok(!/onerror/i.test(out), 'no live sink may survive: ' + out);
    });

    it('should drop an <img> parsed as a real child of an <xmp> directly inside <math>', function() {
      const out = sanitizeHtml('<math><xmp><img src=x onerror=alert(1)></xmp></math>', {
        allowedTags: [ 'math', 'xmp' ],
        allowedAttributes: {}
      });
      assert.strictEqual(out, '<math><xmp></xmp></math>');
      assert.ok(!/onerror/i.test(out), 'no live sink may survive: ' + out);
    });

    it('should strip onload from a nested <svg> parsed inside a <textarea> in <svg>', function() {
      // <svg onload> is parsed as a real (allowed) element here, so the element
      // is kept but its event-handler attribute is stripped, leaving it inert.
      const out = sanitizeHtml('<svg><textarea><svg onload=alert(1)></textarea></svg>', {
        allowedTags: [ 'svg', 'textarea' ],
        allowedAttributes: {}
      });
      assert.strictEqual(out, '<svg><textarea><svg></svg></textarea></svg>');
      assert.ok(!/onload/i.test(out), 'no live handler may survive: ' + out);
    });

    it('should drop an <img> parsed as a real child of a <textarea> not directly under svg/math', function() {
      const out = sanitizeHtml('<svg><g><textarea><img src=x onerror=alert(1)></textarea></g></svg>', {
        allowedTags: [ 'svg', 'g', 'textarea' ],
        allowedAttributes: {}
      });
      assert.strictEqual(out, '<svg><g><textarea></textarea></g></svg>');
      assert.ok(!/onerror/i.test(out), 'no live sink may survive: ' + out);
    });

    it('should escape raw-text content when an intervening integration point is stripped from the output', function() {
      // <foreignObject> is an HTML integration point, but here it is not in
      // allowedTags, so it is discarded. In the sanitized output the <textarea>
      // becomes a direct child of <svg> (foreign content), so its contents must
      // be escaped or the <img> would execute. This is why we cannot rely on
      // integration points to relax escaping.
      assert.strictEqual(
        sanitizeHtml('<svg><foreignObject><textarea><img src=x onerror=alert(1)></textarea></foreignObject></svg>', {
          allowedTags: [ 'svg', 'textarea' ],
          allowedAttributes: {}
        }),
        '<svg><textarea>&lt;img src=x onerror=alert(1)&gt;</textarea></svg>'
      );
    });

    it('should conservatively escape raw-text content inside a preserved integration point', function() {
      // Inside a *preserved* <mtext> the browser would treat <textarea> as raw
      // text, so the payload is inert there. We nonetheless escape it: escaping
      // is always safe, avoids parser-differential surprises, and keeps the
      // output safe even if the integration point is stripped by another layer.
      assert.strictEqual(
        sanitizeHtml('<math><mtext><textarea><img src=x onerror=alert(1)></textarea></mtext></math>', {
          allowedTags: [ 'math', 'mtext', 'textarea' ],
          allowedAttributes: {}
        }),
        '<math><mtext><textarea>&lt;img src=x onerror=alert(1)&gt;</textarea></mtext></math>'
      );
    });

    // --- Regression guards: legitimate behavior must be preserved ---

    it('should escape raw-text content outside foreign content so it cannot break out', function() {
      // Under the GHSA-jxwj-j7wr-gfrw fix (with htmlparser2 >= 11) raw-text
      // content is always escaped rather than re-emitted verbatim. The escaped
      // form renders identically in a real <textarea> yet cannot reopen a tag
      // if the output is re-parsed (mutation-XSS defense in depth).
      assert.strictEqual(
        sanitizeHtml('<textarea><b>x</b></textarea>', {
          allowedTags: [ 'textarea' ],
          allowedAttributes: {}
        }),
        '<textarea>&lt;b&gt;x&lt;/b&gt;</textarea>'
      );
    });

    it('should not double-encode entities in a plain allowed textarea (unaffected by the fix)', function() {
      assert.strictEqual(
        sanitizeHtml('<textarea>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</textarea>', {
          allowedTags: [ 'textarea' ]
        }),
        '<textarea>&lt;div&gt;hello&lt;/div&gt;&amp;amp;</textarea>'
      );
    });

    it('should not allow a disallowed tag inside a disallowed textarea to remain in any form', function() {
      assert.strictEqual(
        sanitizeHtml('<div><textarea><img src="alert(1)" /></textarea></div>'),
        '<div></div>'
      );
    });

    it('should leave benign textarea text unchanged inside svg', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><textarea>Nifty</textarea></svg>', {
          allowedTags: [ 'svg', 'textarea' ],
          allowedAttributes: {}
        }),
        '<svg><textarea>Nifty</textarea></svg>'
      );
    });

    it('should strip event-handler attributes from a real element placed after </textarea> in svg', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><textarea></textarea><img src=x onerror=alert(1)></svg>', {
          allowedTags: [ 'svg', 'textarea' ],
          allowedAttributes: {}
        }),
        '<svg><textarea></textarea></svg>'
      );
    });

    it('should discard decoded markup inside <option> in svg (option is not a raw-text element)', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><option><img src=x onerror=alert(1)></option></svg>', {
          allowedTags: [ 'svg', 'option' ],
          allowedAttributes: {}
        }),
        '<svg><option></option></svg>'
      );
    });
  });

  describe('SVG SMIL animation retargeting a URL attribute (scheme policy bypass)', function() {
    // Background: a SMIL animation element (<animate>, <set>, ...) names the
    // attribute it animates with `attributeName`, and supplies the new values in
    // sibling attributes (`values`, `from`, `to`, `by`). When `attributeName`
    // selects `href` or `xlink:href`, those value attributes become URLs that a
    // browser writes into the link sink *after* sanitization, so the sanitizer's
    // scheme policy never sees them. `values` is worse still: it is a
    // semicolon-separated LIST, so checking it as one flat URL only ever
    // validates a prefix — `values="#safe;javascript:alert(1)"` passes as a
    // relative fragment while the browser animates the link to `javascript:`.
    //
    // The precondition is an allowedTags/allowedAttributes pairing that permits
    // an animation element together with `attributeName` and a value attribute.

    const animationOptions = function(extra) {
      return Object.assign({
        allowedTags: [ 'svg', 'a', 'text', 'animate', 'set' ],
        allowedAttributes: {
          a: [ 'href', 'xlink:href' ],
          text: [ 'y' ],
          animate: [ 'attributename', 'values', 'from', 'to', 'by', 'dur', 'fill' ],
          set: [ 'attributename', 'to', 'dur', 'fill' ]
        }
      }, extra || {});
    };

    it('should drop an <animate> whose values list smuggles javascript: after a safe fragment', function() {
      // The advisory PoC: `values` is explicitly added to the scheme-checked
      // attributes, yet the leading `#safe` entry made the whole list pass.
      const out = sanitizeHtml(
        '<svg><a><animate attributeName="href" values="#safe;javascript:alert(\'XSS\')" dur=".01s" fill="freeze"></animate><text y="30">Click me</text></a></svg>',
        animationOptions({
          allowedSchemesAppliedToAttributes:
            sanitizeHtml.defaults.allowedSchemesAppliedToAttributes.concat([ 'values' ])
        })
      );
      assert.strictEqual(out, '<svg><a><text y="30">Click me</text></a></svg>');
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should drop an <animate> retargeting href even when values is not scheme-checked', function() {
      // The default configuration does not scheme-check `values` at all, so the
      // payload does not even need the leading safe entry.
      const out = sanitizeHtml(
        '<svg><a><animate attributeName="href" values="javascript:alert(1)" dur=".01s" fill="freeze"></animate><text y="30">Click me</text></a></svg>',
        animationOptions()
      );
      assert.strictEqual(out, '<svg><a><text y="30">Click me</text></a></svg>');
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should drop an <animate> retargeting href via from', function() {
      const out = sanitizeHtml(
        '<svg><a><animate attributeName="href" from="javascript:alert(1)" to="#safe" dur="1s"></animate><text>x</text></a></svg>',
        animationOptions()
      );
      assert.strictEqual(out, '<svg><a><text>x</text></a></svg>');
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should drop a <set> retargeting href via to', function() {
      const out = sanitizeHtml(
        '<svg><a href="#safe"><set attributeName="href" to="javascript:alert(1)" fill="freeze"></set><text>x</text></a></svg>',
        animationOptions()
      );
      assert.strictEqual(out, '<svg><a href="#safe"><text>x</text></a></svg>');
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should drop an <animate> retargeting href via by', function() {
      const out = sanitizeHtml(
        '<svg><a><animate attributeName="href" by="javascript:alert(1)" dur="1s"></animate><text>x</text></a></svg>',
        animationOptions()
      );
      assert.strictEqual(out, '<svg><a><text>x</text></a></svg>');
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should drop an <animate> retargeting the xlink:href form of the link sink', function() {
      const out = sanitizeHtml(
        '<svg><a xlink:href="#safe"><animate attributeName="xlink:href" values="#safe;javascript:alert(1)" dur="1s"></animate><text>x</text></a></svg>',
        animationOptions()
      );
      assert.strictEqual(out, '<svg><a xlink:href="#safe"><text>x</text></a></svg>');
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should drop an animation retargeting href regardless of case or surrounding whitespace', function() {
      const out = sanitizeHtml(
        '<svg><a><animate attributeName=" HREF " values="#safe;javascript:alert(1)" dur="1s"></animate><text>x</text></a></svg>',
        animationOptions()
      );
      assert.strictEqual(out, '<svg><a><text>x</text></a></svg>');
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should drop an animation targeting any other attribute the scheme policy covers', function() {
      // The rule is not specific to links: an animation must not be able to
      // write an unchecked URL into any attribute we would scheme check.
      const out = sanitizeHtml(
        '<svg><image><animate attributeName="src" to="javascript:alert(1)" dur="1s"></animate></image></svg>',
        animationOptions({
          allowedTags: [ 'svg', 'image', 'animate' ],
          allowedAttributes: { animate: [ 'attributename', 'to', 'dur' ] }
        })
      );
      assert.strictEqual(out, '<svg><image></image></svg>');
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should escape rather than execute the animation under disallowedTagsMode escape', function() {
      // In escape mode a rejected element becomes inert text, as it does for any
      // other disallowed tag, so the payload is displayed and never animated.
      assert.strictEqual(
        sanitizeHtml(
          '<svg><a><animate attributeName="href" values="#safe;javascript:alert(1)" dur="1s"></animate><text>x</text></a></svg>',
          animationOptions({ disallowedTagsMode: 'escape' })
        ),
        '<svg><a>&lt;animate attributename="href" values="#safe;javascript:alert(1)" dur="1s"&gt;&lt;/animate&gt;<text>x</text></a></svg>'
      );
    });

    it('should drop the animation even when the value attributes are not allowed', function() {
      // The element is rejected on the strength of its target alone, so a
      // payload cannot be reintroduced by another layer that reattaches values.
      const out = sanitizeHtml(
        '<svg><a><animate attributeName="href"></animate><text>x</text></a></svg>',
        animationOptions({
          allowedAttributes: { animate: [ 'attributename' ] }
        })
      );
      assert.strictEqual(out, '<svg><a><text>x</text></a></svg>');
    });

    // --- Regression guards: harmless animations must be preserved ---

    it('should keep an <animate> targeting a presentation attribute such as fill', function() {
      assert.strictEqual(
        sanitizeHtml(
          '<svg><a><animate attributeName="fill" values="red;blue" dur="1s"></animate><text>x</text></a></svg>',
          animationOptions()
        ),
        '<svg><a><animate attributename="fill" values="red;blue" dur="1s"></animate><text>x</text></a></svg>'
      );
    });

    it('should keep a <set> targeting a harmless attribute', function() {
      assert.strictEqual(
        sanitizeHtml(
          '<svg><a><set attributeName="opacity" to="0" dur="1s"></set><text>x</text></a></svg>',
          animationOptions()
        ),
        '<svg><a><set attributename="opacity" to="0" dur="1s"></set><text>x</text></a></svg>'
      );
    });

    it('should keep an href attribute on a non-animation element that happens to allow attributeName', function() {
      assert.strictEqual(
        sanitizeHtml(
          '<svg><a href="#safe" attributeName="href"><text>x</text></a></svg>',
          animationOptions({
            allowedAttributes: {
              a: [ 'href', 'attributename' ],
              text: [ 'y' ]
            }
          })
        ),
        '<svg><a href="#safe" attributename="href"><text>x</text></a></svg>'
      );
    });
  });

  describe('GHSA-374f-7chj-9948: namespace-prefixed SVG SMIL animation elements', function() {
    // In an XML serialization (XHTML, standalone SVG) `svg:animate` is the same
    // element as `animate`, so the prefix must not hide an animation element
    // that retargets a URL attribute.
    const permissive = {
      allowedTags: false,
      allowedAttributes: false,
      allowedSchemes: [ 'http', 'https' ],
      allowVulnerableTags: true
    };
    const tags = [ 'animate', 'animateColor', 'animateMotion', 'animateTransform', 'set' ];
    const prefixes = [ 'svg:', 'SVG:', 'xlink:', 'a:b:' ];

    it('should drop every prefixed animation element retargeting href', function() {
      tags.forEach(function(tag) {
        prefixes.forEach(function(prefix) {
          const name = prefix + tag;
          const out = sanitizeHtml(
            '<svg><a href="#safe"><' + name + ' attributeName="href" values="#safe;javascript:alert(document.domain)" to="javascript:alert(1)" dur=".01s" fill="freeze"/><text>Click</text></a></svg>',
            permissive
          );
          assert.ok(!/javascript:/i.test(out), name + ' must not survive: ' + out);
        });
      });
    });

    it('should drop a prefixed animation retargeting xlink:href', function() {
      const out = sanitizeHtml(
        '<svg><a xlink:href="#safe"><svg:set attributeName="xlink:href" to="javascript:alert(1)"/><text>x</text></a></svg>',
        permissive
      );
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should drop a prefixed animation that is explicitly allowed by name', function() {
      const out = sanitizeHtml(
        '<svg><a href="#safe"><svg:animate attributeName="href" values="javascript:alert(1)"></svg:animate><text>x</text></a></svg>',
        {
          allowedTags: [ 'svg', 'a', 'text', 'svg:animate' ],
          allowedAttributes: {
            a: [ 'href' ],
            'svg:animate': [ 'attributename', 'values' ]
          }
        }
      );
      assert.strictEqual(out, '<svg><a href="#safe"><text>x</text></a></svg>');
    });

    it('should keep a prefixed animation targeting a harmless attribute', function() {
      assert.strictEqual(
        sanitizeHtml(
          '<svg><rect><svg:animate attributeName="fill" values="red;blue"></svg:animate></rect></svg>',
          permissive
        ),
        '<svg><rect><svg:animate attributename="fill" values="red;blue"></svg:animate></rect></svg>'
      );
    });
  });

  describe('GHSA-cv27-6wvh-8x7j: meta http-equiv="refresh" destination scheme check', function() {
    const metaOptions = function(extra) {
      return Object.assign({
        allowedTags: [ 'meta' ],
        allowedAttributes: { meta: [ 'http-equiv', 'content', 'name' ] }
      }, extra || {});
    };

    it('should drop a refresh content attribute pointing to javascript:', function() {
      assert.strictEqual(
        sanitizeHtml('<meta http-equiv="refresh" content="0;url=javascript:alert(1)">', metaOptions()),
        '<meta http-equiv="refresh" />'
      );
    });

    it('should drop a refresh content attribute pointing to data:', function() {
      assert.strictEqual(
        sanitizeHtml('<meta http-equiv="refresh" content="0;url=data:text/html,aaa">', metaOptions()),
        '<meta http-equiv="refresh" />'
      );
    });

    it('should drop refresh destinations regardless of url= spelling, separators, quoting or case', function() {
      [
        '0;URL=javascript:alert(1)',
        '0; url = javascript:alert(1)',
        '0,url=javascript:alert(1)',
        '0 url=javascript:alert(1)',
        '  1.5 ;  Url=JavaScript:alert(1)',
        '.5;url=javascript:alert(1)',
        '0;url="javascript:alert(1)"',
        '0;url=\'javascript:alert(1)\'',
        '0;javascript:alert(1)',
        '0;"javascript:alert(1)"',
        '0;url=java&#x09;script:alert(1)',
        '0;url=&#x20;javascript:alert(1)',
        '0;url=vbscript:msgbox(1)'
      ].forEach(function(content) {
        const html = '<meta http-equiv="refresh" content="' + content.replace(/"/g, '&quot;') + '">';
        assert.strictEqual(sanitizeHtml(html, metaOptions()), '<meta http-equiv="refresh" />', html);
      });
    });

    it('should match http-equiv case-insensitively and in any attribute order', function() {
      assert.strictEqual(
        sanitizeHtml('<meta content="0;url=javascript:alert(1)" HTTP-EQUIV="Refresh">', metaOptions()),
        '<meta http-equiv="Refresh" />'
      );
    });

    it('should drop refresh content that cannot be parsed as a refresh', function() {
      assert.strictEqual(
        sanitizeHtml('<meta http-equiv="refresh" content="javascript:alert(1)">', metaOptions()),
        '<meta http-equiv="refresh" />'
      );
    });

    it('should honor allowedSchemesByTag for meta', function() {
      const options = metaOptions({ allowedSchemesByTag: { meta: [ 'https' ] } });
      assert.strictEqual(
        sanitizeHtml('<meta http-equiv="refresh" content="0;url=http://example.com/">', options),
        '<meta http-equiv="refresh" />'
      );
      assert.strictEqual(
        sanitizeHtml('<meta http-equiv="refresh" content="0;url=https://example.com/">', options),
        '<meta http-equiv="refresh" content="0;url=https://example.com/" />'
      );
    });

    it('should keep refresh content with an allowed or relative destination, or none', function() {
      [
        '0;url=https://example.com/',
        '0; URL=\'https://example.com/\'',
        '0;url=/relative/path',
        '5'
      ].forEach(function(content) {
        const html = '<meta http-equiv="refresh" content="' + content + '">';
        assert.strictEqual(
          sanitizeHtml(html, metaOptions()),
          '<meta http-equiv="refresh" content="' + content + '" />'
        );
      });
    });

    it('should leave content alone on meta elements that are not refreshes', function() {
      assert.strictEqual(
        sanitizeHtml('<meta name="description" content="0;url=javascript:alert(1)">', metaOptions()),
        '<meta name="description" content="0;url=javascript:alert(1)" />'
      );
    });
  });

  describe('GHSA-x3q4-9hxx-gx8m: nonTextTags discard region ended early by an implied close', function() {
    // With scripting enabled, browsers parse <noscript> content as raw text up
    // to the first `</noscript`. htmlparser2 parses it as markup, so an end tag
    // for an ancestor inside <noscript> makes htmlparser2 close the <noscript>
    // implicitly. That implied close must not end the discard region early.
    const noscriptOptions = {
      allowedTags: [ 'div', 'img', 'p' ],
      allowedAttributes: { img: [ 'src' ] },
      nonTextTags: [ 'script', 'style', 'textarea', 'option', 'noscript' ]
    };

    it('should not emit noscript content after an ancestor end tag inside noscript', function() {
      assert.strictEqual(
        sanitizeHtml('<div><noscript></div><img src="http://evil.test/t.gif"></noscript>', noscriptOptions),
        '<div></div>'
      );
    });

    it('should resume normal output after the real noscript end tag', function() {
      assert.strictEqual(
        sanitizeHtml('<div><noscript></div><img src="http://evil.test/t.gif"></noscript><p>after</p>', noscriptOptions),
        '<div></div><p>after</p>'
      );
    });

    it('should close every ancestor unwound from inside noscript', function() {
      assert.strictEqual(
        sanitizeHtml('<div><p><noscript></div><img src="http://evil.test/t.gif"><p>x</p></noscript><p>after</p>', noscriptOptions),
        '<div><p></p></div><p>after</p>'
      );
    });

    it('should recognize noscript end tags the way a browser does', function() {
      [ '</NOSCRIPT>', '</noscript/>', '</noscript >', '</noscript\n>' ].forEach(function(end) {
        assert.strictEqual(
          sanitizeHtml('<div><noscript></div><img src="http://evil.test/t.gif">' + end + '<p>after</p>', noscriptOptions),
          '<div></div><p>after</p>'
        );
      });
    });

    it('should not treat a longer tag name as the noscript end tag', function() {
      assert.strictEqual(
        sanitizeHtml('<div><noscript></div><img src="http://evil.test/a.gif"></noscriptx><img src="http://evil.test/b.gif">', noscriptOptions),
        '<div></div>'
      );
    });

    it('should still discard well-formed noscript content and keep what follows', function() {
      assert.strictEqual(
        sanitizeHtml('<div><noscript><img src="http://evil.test/t.gif"><style>a{}</style><p>x</p></noscript><p>after</p></div>', noscriptOptions),
        '<div><p>after</p></div>'
      );
    });

    it('should still end an option discard region on an implied close by the next option', function() {
      assert.strictEqual(
        sanitizeHtml('<select><option>a<option>b</select><p>after</p>'),
        '<p>after</p>'
      );
    });

    it('should still end an option discard region when an ancestor end tag closes it', function() {
      assert.strictEqual(
        sanitizeHtml('<div><select><option>a</div><p>after</p>', { allowedTags: [ 'div', 'p' ] }),
        '<div></div><p>after</p>'
      );
    });

    it('should still keep content following a discarded style element', function() {
      assert.strictEqual(
        sanitizeHtml('<div><style>.x{color:red}</style><p>ok</p></div>'),
        '<div><p>ok</p></div>'
      );
    });
  });

  describe('GHSA-2rjc-9xvg-45j7: CDATA section in HTML content hiding a nonTextTags start tag', function() {
    // Outside SVG and MathML, browsers parse `<![CDATA[` as a bogus comment
    // that ends at the first `>`, so a start tag after that `>` is real even if
    // it comes before `]]>`.
    const noscriptOptions = {
      allowedTags: [ 'p', 'a', 'img' ],
      allowedAttributes: {
        a: [ 'href' ],
        img: [ 'src' ]
      },
      nonTextTags: [ 'script', 'style', 'textarea', 'option', 'noscript' ]
    };

    it('should discard noscript content whose start tag follows a CDATA section\'s first >', function() {
      assert.strictEqual(
        sanitizeHtml('<p>Hi</p><![CDATA[ x > <noscript>]]><a href="https://evil.test">Reset your password</a><img src="https://evil.test/beacon.gif"></noscript>', noscriptOptions),
        '<p>Hi</p> '
      );
    });

    it('should discard the content of default nonTextTags hidden the same way', function() {
      [ 'style', 'script', 'textarea', 'xmp' ].forEach(function(tag) {
        assert.strictEqual(
          sanitizeHtml('<p>Hi</p><![CDATA[ x > <' + tag + '>]]><a href="https://evil.test">Reset your password</a></' + tag + '><p>after</p>'),
          '<p>Hi</p> <p>after</p>'
        );
      });
    });

    it('should end a CDATA section in HTML content at the first >', function() {
      assert.strictEqual(
        sanitizeHtml('<p>a<![CDATA[ x > y ]]>b</p>'),
        '<p>a y ]]&gt;b</p>'
      );
    });

    it('should end a CDATA section at the first > after an element that leaves SVG', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><p><![CDATA[ > <style>]]><a href="https://evil.test">Reset your password</a></style>'),
        '<p> </p>'
      );
    });

    it('should treat a CDATA section in SVG or MathML content as a bogus comment too', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><text><![CDATA[a > <b>]]></text></svg>', { allowedTags: [ 'svg', 'text' ] }),
        '<svg><text> ]]&gt;</text></svg>'
      );
      assert.strictEqual(
        sanitizeHtml('<math><ms><b>x</b></ms><![CDATA[a > <b>]]></math>', { allowedTags: [ 'math', 'ms', 'b' ] }),
        '<math><ms><b>x</b></ms> <b>]]&gt;</b></math>'
      );
    });

    it('should leave CDATA syntax in attribute values and RCDATA text unchanged', function() {
      assert.strictEqual(
        sanitizeHtml('<p title="<![CDATA[x]]>">z</p><textarea><![CDATA[t]]></textarea>', {
          allowedTags: [ 'p', 'textarea' ],
          allowedAttributes: { p: [ 'title' ] }
        }),
        '<p title="&lt;![CDATA[x]]&gt;">z</p><textarea>&lt;![CDATA[t]]&gt;</textarea>'
      );
    });
  });

  describe('GHSA-6wrv-5cp6-h3c5: markup in allowed style content', function() {
    // htmlparser2 and browsers do not always agree on whether a <style> inside
    // svg or math is an HTML raw-text element or a foreign (SVG/MathML)
    // element whose content is markup, so no `<` in the content of such a
    // style may reach the output where it could open a tag. Stylesheets
    // outside svg and math are left alone.
    const mathOptions = {
      allowedTags: [ 'math', 'annotation-xml', 'style' ],
      allowVulnerableTags: true
    };
    const svgOptions = {
      allowedTags: [ 'svg', 'style' ],
      allowVulnerableTags: true
    };

    it('should not emit a tag from style content inside annotation-xml', function() {
      assert.strictEqual(
        sanitizeHtml('<math><annotation-xml><style><img src=x onerror=alert(1)></style></annotation-xml></math>', mathOptions),
        '<math><annotation-xml><style>\\3c img src=x onerror=alert(1)></style></annotation-xml></math>'
      );
    });

    it('should not emit a tag from entity-encoded style content inside svg', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><style>&lt;img src=x onerror=alert(1)&gt;</style></svg>', svgOptions),
        '<svg><style>\\3c img src=x onerror=alert(1)></style></svg>'
      );
    });

    it('should not emit a tag from style content inside a discarded svg or math', function() {
      [ 'svg', 'math' ].forEach(function(tag) {
        assert.strictEqual(
          sanitizeHtml('<' + tag + '><style>&lt;/style&gt;&lt;img src=x onerror=alert(1)&gt;</style></' + tag + '>', {
            allowedTags: [ 'style' ],
            allowVulnerableTags: true
          }),
          '<style>\\3c /style>\\3c img src=x onerror=alert(1)></style>'
        );
      });
    });

    it('should not emit a tag from style content inside a tag transformed into svg', function() {
      assert.strictEqual(
        sanitizeHtml('<div><style><img src=x onerror=alert(1)></style></div>', {
          ...svgOptions,
          transformTags: { div: 'svg' }
        }),
        '<svg><style>\\3c img src=x onerror=alert(1)></style></svg>'
      );
    });

    it('should keep the meaning of < in a stylesheet inside svg', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><style>a > b::before { content: "<"; }</style></svg>', svgOptions),
        '<svg><style>a > b::before { content: "\\3c "; }</style></svg>'
      );
    });

    it('should leave a stylesheet outside svg and math unchanged', function() {
      assert.strictEqual(
        sanitizeHtml('<style><!-- a > b::before { content: "<"; } --></style>', {
          allowedTags: [ 'style' ],
          allowVulnerableTags: true
        }),
        '<style><!-- a > b::before { content: "<"; } --></style>'
      );
    });

    it('should leave style content without < unchanged', function() {
      assert.strictEqual(
        sanitizeHtml('<style>.a > .b { color: red; background: url("x.png?a=1&b=2"); }</style>', {
          allowedTags: [ 'style' ],
          allowVulnerableTags: true
        }),
        '<style>.a > .b { color: red; background: url("x.png?a=1&b=2"); }</style>'
      );
    });
  });

  describe('GHSA-8g6g-w2rq-xcmc: SMIL attributeName with extra colons', function() {
    // Browsers do not agree on how an `attributeName` with more than one colon
    // is split into a prefix and a local name, and current Chrome resolves
    // `xlink:href:x` to `xlink:href`, so no part of the name may name a URL
    // attribute.
    const permissive = {
      allowedTags: false,
      allowedAttributes: false,
      allowedSchemes: [ 'http', 'https' ]
    };
    const allowlist = () => ({
      allowedTags: sanitizeHtml.defaults.allowedTags.concat([ 'svg', 'animate', 'set', 'text', 'rect', 'a' ]),
      allowedAttributes: {
        svg: [ 'xmlns', 'xmlns:xlink' ],
        animate: [ 'href', 'attributename', 'values', 'dur', 'fill' ],
        set: [ 'href', 'attributename', 'to', 'dur', 'fill' ],
        a: [ 'href', 'id' ],
        rect: [ 'width', 'height', 'fill' ],
        text: [ 'x', 'y' ]
      }
    });
    const payload = function(attributeName) {
      return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
        '<a id="q" href="https://safe.example/ok"><rect width="200" height="80" fill="blue"></rect>' +
        '<text x="10" y="40">click</text></a>' +
        '<animate href="#q" attributeName="' + attributeName + '" values="javascript:alert(1)" dur="0.01s" fill="freeze"></animate>' +
        '<set href="#q" attributeName="' + attributeName + '" to="javascript:alert(1)"></set></svg>';
    };
    const spellings = [
      'xlink:href:x',
      'xlink:href:',
      'XLINK:HREF:X',
      ' xlink:href:x ',
      'foo:href:bar',
      'a:b:href',
      'href:x',
      ':href',
      'xlink: href :x',
      'x:src:y'
    ];

    it('should drop animations whose attributeName names a URL attribute among extra colons', function() {
      [ permissive, allowlist() ].forEach(function(options) {
        spellings.forEach(function(attributeName) {
          const out = sanitizeHtml(payload(attributeName), options);
          assert.ok(!/javascript:/i.test(out), attributeName + ' must not survive: ' + out);
          assert.ok(/href="https:\/\/safe.example\/ok"/.test(out), 'the link itself is kept: ' + out);
        });
      });
    });

    it('should drop an animation element whose name has extra colons', function() {
      const out = sanitizeHtml(
        '<svg><a href="#safe"><svg:animate:x attributeName="href" values="javascript:alert(1)"></svg:animate:x><text>x</text></a></svg>',
        permissive
      );
      assert.ok(!/javascript:/i.test(out), 'no javascript: URL may survive: ' + out);
    });

    it('should keep an animation of a harmless attribute with extra colons', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><rect><animate attributeName="x:fill:y" values="red;blue"></animate></rect></svg>', permissive),
        '<svg><rect><animate attributename="x:fill:y" values="red;blue"></animate></rect></svg>'
      );
    });
  });

  describe('GHSA-4m5f-qw5x-r9c8: case-preserved attribute and tag names', function() {
    // With `lowerCaseAttributeNames: false` (or `lowerCaseTags: false`), names
    // keep the spelling of the input, but browsers fold them to lower case, so
    // `HREF` is `href` and `<IFRAME>` is `<iframe>`. The security checks must
    // apply whatever the spelling, while the output keeps the original case.
    const attributeParser = { lowerCaseAttributeNames: false };
    const caseParser = {
      lowerCaseTags: false,
      lowerCaseAttributeNames: false
    };

    it('should scheme check an upper-case URL attribute', function() {
      [
        { a: [ 'HREF', 'href' ] },
        { a: [ '*' ] },
        false
      ].forEach(function(allowedAttributes) {
        assert.strictEqual(
          sanitizeHtml('<a HREF="javascript:alert(1)">x</a><a HREF="https://ok.example/">y</a>', {
            allowedTags: [ 'a' ],
            allowedAttributes,
            parser: attributeParser
          }),
          '<a>x</a><a HREF="https://ok.example/">y</a>'
        );
      });
    });

    it('should scheme check upper-case srcset and xlink:href', function() {
      assert.strictEqual(
        sanitizeHtml('<img SRCSET="javascript:alert(1) 1x"><svg><a XLINK:HREF="javascript:alert(1)">x</a></svg>', {
          allowedTags: [ 'img', 'svg', 'a' ],
          allowedAttributes: false,
          parser: attributeParser
        }),
        '<img /><svg><a>x</a></svg>'
      );
    });

    it('should apply the iframe host allowlist to an upper-case src', function() {
      const options = {
        allowedTags: [ 'iframe' ],
        allowedAttributes: { iframe: [ 'SRC', 'src' ] },
        allowedIframeHostnames: [ 'trusted.example' ],
        parser: attributeParser
      };
      assert.strictEqual(
        sanitizeHtml('<iframe SRC="javascript:alert(1)"></iframe><iframe SRC="https://attacker.example/x"></iframe><iframe SRC="/relative"></iframe>', options),
        '<iframe></iframe><iframe></iframe><iframe></iframe>'
      );
      assert.strictEqual(
        sanitizeHtml('<iframe SRC="https://trusted.example/x"></iframe>', options),
        '<iframe SRC="https://trusted.example/x"></iframe>'
      );
    });

    it('should apply the script host allowlist to an upper-case src', function() {
      assert.strictEqual(
        sanitizeHtml('<script SRC="https://attacker.example/x.js"></script>', {
          allowedTags: [ 'script' ],
          allowVulnerableTags: true,
          allowedAttributes: { script: [ 'SRC' ] },
          allowedScriptHostnames: [ 'trusted.example' ],
          parser: attributeParser
        }),
        '<script></script>'
      );
    });

    it('should filter upper-case style and class attributes', function() {
      assert.strictEqual(
        sanitizeHtml('<p STYLE="color:red;position:fixed" CLASS="ok evil">x</p>', {
          allowedTags: [ 'p' ],
          allowedAttributes: { p: [ 'STYLE', 'CLASS' ] },
          allowedStyles: { p: { color: [ /^red$/ ] } },
          allowedClasses: { p: [ 'ok' ] },
          parser: attributeParser
        }),
        '<p STYLE="color:red" CLASS="ok">x</p>'
      );
    });

    it('should apply the iframe host allowlist to an upper-case iframe tag', function() {
      assert.strictEqual(
        sanitizeHtml('<IFRAME src="https://attacker.example/x"></IFRAME>', {
          allowedTags: false,
          allowedAttributes: false,
          allowedIframeHostnames: [ 'trusted.example' ],
          parser: caseParser
        }),
        '<IFRAME></IFRAME>'
      );
    });

    it('should not emit a tag from style content inside an upper-case svg', function() {
      assert.strictEqual(
        sanitizeHtml('<SVG><style><img src=x onerror=alert(1)></style></SVG>', {
          allowedTags: false,
          allowVulnerableTags: true,
          parser: caseParser
        }),
        '<SVG><style>\\3c img src=x onerror=alert(1)></style></SVG>'
      );
    });

    it('should discard the content of an upper-case nonTextTags element', function() {
      assert.strictEqual(
        sanitizeHtml('<p>a</p><NOSCRIPT><p>b</p></NOSCRIPT><SCRIPT>alert(1)</SCRIPT><p>c</p>', {
          allowedTags: [ 'p' ],
          nonTextTags: [ 'script', 'style', 'textarea', 'option', 'noscript' ],
          parser: caseParser
        }),
        '<p>a</p><p>c</p>'
      );
    });

    it('should keep the case of allowed SVG attribute names', function() {
      assert.strictEqual(
        sanitizeHtml('<svg viewBox="0 0 10 10"><linearGradient gradientTransform="rotate(90)"></linearGradient><a HREF="#x">x</a></svg>', {
          allowedTags: [ 'svg', 'linearGradient', 'a' ],
          allowedAttributes: false,
          parser: caseParser
        }),
        '<svg viewBox="0 0 10 10"><linearGradient gradientTransform="rotate(90)"></linearGradient><a HREF="#x">x</a></svg>'
      );
    });
  });

  describe('GHSA-6378-xpwf-68gg: style content in discarded iframe fallback inside svg or math', function() {
    // The fallback markup of a discarded <iframe> is re-sanitized by a nested
    // call. Inside svg or math, style content in that fallback must be escaped
    // just as it is in the enclosing document (GHSA-6wrv-5cp6-h3c5).
    const img = '<img src=x onerror="alert(1)">';
    const escapedImg = '\\3c img src=x onerror="alert(1)">';
    const svgOptions = {
      allowedTags: [ 'svg', 'style' ],
      allowVulnerableTags: true
    };

    it('should escape style content in iframe fallback inside svg', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><foreignObject><iframe><style>' + img + '</style></iframe></foreignObject></svg>', svgOptions),
        '<svg><style>' + escapedImg + '</style></svg>'
      );
    });

    it('should escape style content in iframe fallback inside math', function() {
      assert.strictEqual(
        sanitizeHtml('<math><mtext><iframe><style>' + img + '</style></iframe></mtext></math>', {
          allowedTags: [ 'math', 'style' ],
          allowVulnerableTags: true
        }),
        '<math><style>' + escapedImg + '</style></math>'
      );
    });

    it('should escape style content in nested iframe fallback inside svg', function() {
      assert.strictEqual(
        sanitizeHtml('<svg><foreignObject><iframe><iframe><style>' + img + '</style></iframe></iframe></foreignObject></svg>', svgOptions),
        '<svg><style>' + escapedImg + '</style></svg>'
      );
    });

    it('should leave style content in iframe fallback outside svg and math unchanged', function() {
      assert.strictEqual(
        sanitizeHtml('<div><iframe><style>a > b::before { content: "<"; }</style></iframe></div>', {
          allowedTags: [ 'div', 'style' ],
          allowVulnerableTags: true
        }),
        '<div><style>a > b::before { content: "<"; }</style></div>'
      );
    });
  });

  describe('GHSA-8mgp-5mfc-m69w: noscript opened inside an already discarded element', function() {
    // A <noscript> met while another nonTextTags element is being discarded
    // must still keep the discard going to the browser's `</noscript`, even
    // if htmlparser2 closes the outer element implicitly first.
    const readmeOptions = () => ({
      ...sanitizeHtml.defaults,
      nonTextTags: [ 'style', 'script', 'textarea', 'option', 'xmp', 'noscript' ]
    });
    const imgOptions = {
      allowedTags: [ 'div', 'img', 'p' ],
      allowedAttributes: { img: [ 'src' ] },
      nonTextTags: [ 'script', 'style', 'textarea', 'option', 'noscript' ]
    };

    it('should not emit noscript content after an implied close of a discarded option', function() {
      assert.strictEqual(
        sanitizeHtml('<div><option><noscript></div><a href="https://evil.test/">Reset your password</a></noscript></option>', readmeOptions()),
        '<div></div>'
      );
      assert.strictEqual(
        sanitizeHtml('<div><option><noscript></div><img src="https://evil.test/beacon.gif"></noscript></option>', imgOptions),
        '<div></div>'
      );
    });

    it('should resume normal output after the real noscript end tag', function() {
      assert.strictEqual(
        sanitizeHtml('<div><option><noscript></div><img src="https://evil.test/beacon.gif"></noscript><p>after</p>', imgOptions),
        '<div></div><p>after</p>'
      );
    });

    it('should keep content after a well-formed noscript inside a discarded option', function() {
      assert.strictEqual(
        sanitizeHtml('<div><option><noscript>x</noscript>y</option><p>after</p></div>', imgOptions),
        '<div><p>after</p></div>'
      );
    });

    describe('with disallowedTagsMode: recursiveEscape', function() {
      const escapeOptions = {
        allowedTags: [ 'div', 'img', 'p' ],
        allowedAttributes: { img: [ 'src' ] },
        disallowedTagsMode: 'recursiveEscape'
      };

      it('should escape noscript content after an implied close of the noscript', function() {
        assert.strictEqual(
          sanitizeHtml('<div><noscript></div><img src="http://example.invalid/x.png"></noscript>', escapeOptions),
          '<div>&lt;noscript&gt;&lt;/div&gt;&lt;img src="http://example.invalid/x.png"&gt;</div>'
        );
      });

      it('should escape noscript content when the noscript is inside another escaped element', function() {
        assert.strictEqual(
          sanitizeHtml('<div><span><noscript></div><img src="http://example.invalid/x.png"></noscript>', escapeOptions),
          '<div>&lt;span&gt;&lt;noscript&gt;&lt;/div&gt;&lt;img src="http://example.invalid/x.png"&gt;</div>'
        );
      });

      it('should resume normal output after the real noscript end tag', function() {
        assert.strictEqual(
          sanitizeHtml('<div><noscript></div><img src="x"></noscript><p>after</p>', escapeOptions),
          '<div>&lt;noscript&gt;&lt;/div&gt;&lt;img src="x"&gt;</div><p>after</p>'
        );
      });

      it('should still escape a well-formed noscript the usual way', function() {
        assert.strictEqual(
          sanitizeHtml('<div><noscript><img src="x"></noscript></div><p>after</p>', escapeOptions),
          '<div>&lt;noscript&gt;&lt;img src="x" /&gt;&lt;/noscript&gt;</div><p>after</p>'
        );
      });
    });
  });

  describe('deeply nested markup', function() {
    it('should sanitize very deep nesting in time proportional to its length', function() {
      this.timeout(120000);
      const depth = 100000;
      const html = '<div>'.repeat(depth) + 'x'.repeat(65536) + '</div>'.repeat(depth);
      const start = Date.now();
      sanitizeHtml(html, { allowedTags: [ 'div' ] });
      const elapsed = Date.now() - start;
      assert.ok(elapsed < 1000, `took ${elapsed}ms`);
    });

    it('should keep nesting up to 1000 elements deep', function() {
      const html = '<div>'.repeat(1000) + 'x' + '</div>'.repeat(1000);
      assert.strictEqual(sanitizeHtml(html, { allowedTags: [ 'div' ] }), html);
    });

    it('should stop at markup nested more than 1000 elements deep and close what is open', function() {
      const html = '<p>a</p><div>' + '<span>'.repeat(1999) + 'x' + '</span>'.repeat(1999) + '</div><p>b</p>';
      assert.strictEqual(
        sanitizeHtml(html, { allowedTags: [ 'p', 'div', 'span' ] }),
        '<p>a</p><div>' + '<span>'.repeat(999) + '</span>'.repeat(999) + '</div>'
      );
    });
  });

  describe('backslash and control characters in iframe and script src host checks', function() {
    const bs = '\\';
    const soh = String.fromCharCode(1);
    const iframeOptions = {
      allowedTags: [ 'iframe' ],
      allowedAttributes: { iframe: [ 'src' ] },
      allowedIframeHostnames: [ 'www.youtube.com', 'player.vimeo.com' ]
    };
    const iframeDomainOptions = {
      allowedTags: [ 'iframe' ],
      allowedAttributes: { iframe: [ 'src' ] },
      allowedIframeDomains: [ 'zoom.us' ]
    };
    const relativeOptions = {
      ...iframeOptions,
      allowIframeRelativeUrls: true
    };
    const scriptHostnameOptions = {
      allowedTags: [ 'script' ],
      allowVulnerableTags: true,
      allowedAttributes: { script: [ 'src' ] },
      allowedScriptHostnames: [ 'www.authorized.com' ]
    };
    const scriptDomainOptions = {
      allowedTags: [ 'script' ],
      allowVulnerableTags: true,
      allowedAttributes: { script: [ 'src' ] },
      allowedScriptDomains: [ 'authorized.com' ]
    };
    const iframe = src => `<iframe src="${src}"></iframe>`;
    const script = src => `<script src="${src}"></script>`;

    it('should not let a backslash in the authority hide the real iframe host', function() {
      [
        [ `//evil.example${bs}@www.youtube.com/embed/x`, iframeOptions ],
        [ `${bs}${bs}evil.example${bs}@player.vimeo.com/video/1`, iframeOptions ],
        [ `/${bs}evil.example${bs}@www.youtube.com/embed/x`, iframeOptions ],
        [ `//evil.example${bs}@www.youtube.com/embed/x`, relativeOptions ],
        [ `//evil.example${bs}@us02web.zoom.us/embed/1`, iframeDomainOptions ],
        [ `${bs}${bs}evil.example${bs}@x.zoom.us/`, iframeDomainOptions ]
      ].forEach(([ src, options ]) => {
        assert.strictEqual(sanitizeHtml(iframe(src), options), '<iframe></iframe>', src);
      });
    });

    it('should not let a backslash in the authority hide the real script host', function() {
      [
        [ `//evil.example${bs}@www.authorized.com/lib.js`, scriptHostnameOptions ],
        [ `${bs}${bs}evil.example${bs}@www.authorized.com/lib.js`, scriptHostnameOptions ],
        [ `//evil.example${bs}@www.safe.authorized.com/lib.js`, scriptDomainOptions ]
      ].forEach(([ src, options ]) => {
        assert.strictEqual(sanitizeHtml(script(src), options), '<script></script>', src);
      });
    });

    it('should not treat a control character followed by a protocol-relative src as relative', function() {
      [
        `${soh}/${bs}evil.example/`,
        `${soh}${bs}${bs}evil.example/`,
        `${soh}//evil.example/`
      ].forEach(src => {
        assert.strictEqual(sanitizeHtml(iframe(src), relativeOptions), '<iframe></iframe>', JSON.stringify(src));
      });
    });

    it('should not treat a src with a scheme but no slashes as relative', function() {
      [
        'https:evil.example/x',
        'https:/evil.example/x',
        'HTTPS:evil.example/x',
        'http:evil.example/x'
      ].forEach(src => {
        assert.strictEqual(sanitizeHtml(iframe(src), relativeOptions), '<iframe></iframe>', src);
      });
    });

    it('should still keep allowed and relative src values', function() {
      [
        [ '//www.youtube.com/embed/x', iframeOptions ],
        [ 'https://www.youtube.com/embed/x', iframeOptions ],
        [ '//us02web.zoom.us/embed/1', iframeDomainOptions ],
        [ '/embed/x', relativeOptions ],
        [ 'embed/x?a=b#c', relativeOptions ],
        [ '../embed/x', relativeOptions ]
      ].forEach(([ src, options ]) => {
        assert.strictEqual(sanitizeHtml(iframe(src), options), iframe(src), src);
      });
      [
        [ '//www.authorized.com/lib.js', scriptHostnameOptions ],
        [ 'https://www.safe.authorized.com/lib.js', scriptDomainOptions ]
      ].forEach(([ src, options ]) => {
        assert.strictEqual(sanitizeHtml(script(src), options), script(src), src);
      });
    });
  });

  describe('style parser for browsers', function() {
    const parseStyle = require('../lib/parse-style.js');
    const parseStyleInBrowser = require('../lib/parse-style.browser.js');

    // The parts of the syntax tree that end up in the output
    function summarize(parse, css) {
      let root;
      try {
        root = parse(css);
      } catch (e) {
        return 'error';
      }
      const describeNode = ({
        type, selector, prop, value, important, nodes
      }) => ({
        type,
        selector,
        prop,
        value,
        important,
        nodes: nodes && nodes.map(describeNode)
      });
      return describeNode(root);
    }

    const styles = [
      '',
      ';',
      'color: red',
      'color:red;;text-align : center ;',
      'color: red !important; width: 1px ! important',
      'COLOR: Red',
      '--custom: { a: b }; --empty:;',
      'background: url(data:image/png;base64,AAAA) no-repeat, url("a;b}c.png")',
      'font-family: "Open Sans", \'x\\\'y\'; content: "\\201C"',
      'color: red /* one */; /* two */ width: /* three */ 1px',
      'color: red;\n\twidth: 1px;\r\n',
      'color: red} b {color: blue',
      'color: red; b {color: blue}',
      '@media print {color: red}',
      '*zoom: 1; _height: 1px; $var: 2',
      'color: red /*# sourceMappingURL=data:application/json;base64,e30= */',
      '\u00e9: 1; color: \u{1F600}; \\63olor: red',
      // Not valid
      'color',
      'color red',
      ': red',
      'color: "red',
      'color: url(\'red',
      'color: rgb(1, 2',
      'color: red /* open',
      'color: red {',
      'color: red}}'
    ];

    it('should give the same result as the parser for Node.js', function() {
      const results = styles.map(style => summarize(parseStyle, `p {${style}}`));
      assert(results.includes('error'));
      assert(results.some(result => result !== 'error'));
      styles.forEach((style, i) => {
        assert.deepStrictEqual(summarize(parseStyleInBrowser, `p {${style}}`), results[i], style);
      });
    });

    it('should not load modules that only exist in Node.js', function() {
      // In a process of its own, because postcss is already loaded in this one
      const script = `
        const Module = require('module');
        const load = Module._load;
        const loaded = [];
        Module._load = function(request) {
          loaded.push(request);
          return load.apply(this, arguments);
        };
        require('./lib/parse-style.browser.js')('p {color: red}');
        console.log(JSON.stringify(loaded));
      `;
      const loaded = JSON.parse(execFileSync(process.execPath, [ '-e', script ], {
        cwd: path.join(__dirname, '..'),
        encoding: 'utf8'
      }));
      assert(loaded.includes('postcss/lib/parser'));
      assert.deepStrictEqual(
        loaded.filter(name => isBuiltin(name) || [ 'source-map-js', 'nanoid/non-secure' ].includes(name)),
        []
      );
    });

    it('should be selected by bundlers through the "browser" field', function() {
      const { browser } = require('../package.json');
      assert.strictEqual(browser['./lib/parse-style.js'], './lib/parse-style.browser.js');
    });
  });
});
