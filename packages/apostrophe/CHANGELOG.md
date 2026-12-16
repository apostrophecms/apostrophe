# Changelog

## 4.35.0 (2026-12-16)

### Adds

- Added Amazon Bedrock adapters to `apos.ai` (`bedrock-anthropic`, `bedrock-openai`, `bedrock-openai-compatible`); a provider's `apiKey` may now be an async function, and the OpenAI adapters declare GPT-5.6 Terra.
- Add AI localization. When `@apostrophecms/ai` has a provider configured, the Localize dialog asks which "Content to update" and defaults to "New and modified content only": an AI agent brings each locale's copy up to date with what changed in the source since it was last localized, keeping edits made in that locale alone, while documents new to a locale are copied in full. The "Translate content" checkbox (renamed from "Translate text content") is offered whenever automatic translation or AI is available, for either choice: checked, what is carried over is translated; unchecked, it goes in as the source has it, for translating later. With "All content", automatic translation still does the whole job when installed; without it, AI copies each document whole and translates it. Related documents follow the same policy. Long documents, such as a terms and conditions page, are handled in full: long fields are read and written in parts, rich text split between whole blocks (down to list items or table rows when one block is long), and the agent's step budget grows with the document. The first step's questions are reworded ("Documents to include", "Content to update") with a description under each, its help text uses a gray that meets WCAG contrast, and when translating uses AI, the translation setting carries the new AI indicator (`AposAiIndicator`) and says "Uses AI. Review the draft before publishing.", as do the "New and modified content only" choice and its related documents counterpart. Localize Content now moves to a Localizing step, for every way of localizing a single document: one phrase at a time while it runs, then a one-line summary with the stages collapsed under "Localized in …". The dialog stays open while it runs, and Cancel stops it at once. Failures are listed by document and locale and never reported as success, and a page whose parent page is missing from a chosen locale is stopped before anything changes, with a message saying to localize the parent page first. Done ends with the usual localization notification. Related documents that were already up to date are named while they are checked but not in the result. Localizing back the other way (for instance fr → en after editing the French copy directly) compares from the last localization in either direction. A module can offer the agent a translation service by registering an AI tool tagged `ai-localize-translate`; the agent then leaves the wording to it, otherwise it translates on its own. The new `@apostrophecms/ai-localize` module registers the agent's tools with `apos.ai` under the `ai-localize` tag and keeps a record of each localization, written by AI passes and by the classic Localize flow alike.
- Adds the Content Management Assistant, `@apostrophecms/assistant`: an AI chat panel in the admin UI where editors ask and the model reads and edits the site's content for them, every change saved as a draft, marked as made by AI and revertable. Off until enabled by adding `enabled: true` to the module's configuration, outside of `options`, as in `'@apostrophecms/assistant': { enabled: true }`; until then it is not loaded and adds nothing to the admin UI build.
- Adds `apos.cache.incr(namespace, key, lifetime)`, which atomically adds 1 to a number in the cache and returns the result, starting over at 1 when there is no number or it has expired. Simultaneous calls are each counted, which makes it suitable for counting attempts against a limit. `@apostrophecms/cache-redis` implements it as well. Other alternative cache implementations should implement it too; until they do, Apostrophe falls back to their `get` and `set` methods under an Apostrophe lock.
- The `@apostrophecms/login` module has a new `logOut(req)` method that logs out the request's user, as the logout route does. Use it in code that must log a user out.
- The login page accepts a `returnTo` query parameter: after logging in, the user is sent to that path instead of the home page. Only a path on this site is accepted; anything that could lead off the site is ignored. A user who is already logged in is sent there directly. The project name and environment label shown in the login page's header are now available to other pages through `apos.login.getProjectHeader()`. Override `getProjectHeader()` to change the name or label on both the login page and the OAuth pages.
- Adds an MCP server, `@apostrophecms/mcp`, so outside AI tools such as Claude, ChatGPT or an AI assistant in an IDE can work on a site's content for a user. The user copies the server's URL from "Connected Tools" in their account menu, pastes it into the tool as a custom connector, approves the tool once on the site and can disconnect it at any time. Only users who can view drafts (contributors, editors and admins) can connect a tool. A connected tool can do only what that user may do, never reads fields the user may not view, never reads or changes users or permission groups, and it brings its own AI model, so it never spends the site's AI budget. It saves every change as a draft, except in types that go live on save, such as Global Styles, where the change is live at once. Every change is marked as made by AI and recorded in a change log, and it can't overwrite edits made after it read a document. It can also add images to the media library and, when the user may, publish. AI agents that run on a server, with no one there to sign in, can connect with an API key instead, set in the module's `apiKeys` option with a role of its own. The server is off until it is enabled by adding `enabled: true` to the module's configuration, outside of `options`, as in `'@apostrophecms/mcp': { enabled: true }`.
- Modules can now be turned off by adding `enabled: false` to their configuration, outside of `options`, as in `'module-name': { enabled: false }`. A module that is turned off is never instantiated, so its routes, tasks, event handlers, browser code and translations are all left out, but other modules can still extend it. A module that ships with `enabled: false` can be turned on with `enabled: true` in `app.js` or in the project level `modules/module-name/index.js`, and the most derived setting wins, so a subclass of a module that is turned off is also off unless it says otherwise. Putting `enabled` in `options` by mistake, for a module that has no such option, triggers a developer warning, as does configuring a module that is turned off by default without turning it on.
- Limits OAuth client registration with `@apostrophecms/oauth`. One address may register 20 clients an hour by default (the `registrationThrottle` option), with an IPv6 address counted by its /64. Registration stops while 10,000 clients wait for approval (the `maxUnapprovedClients` option), and a client no user approves is removed after an hour (the `unapprovedClientLifetime` option). An approved client is kept as long as its longest connection.
- Limits how many client metadata documents one address can make `@apostrophecms/oauth` fetch. The authorize endpoint fetches the document of whatever client a request names, before anyone logs in, so a script could use a site to send requests to other sites. One address may now cause 20 fetches an hour by default (the `documentFetchThrottle` option, counted per address as registrations are). Documents already cached don't count, so tools in use are not held back.
- Adds `@apostrophecms/oauth`, an OAuth 2.1 authorization server that lets outside tools, such as AI clients, act on a site as a user with that user's approval. Users approve each tool on the site and can see and disconnect their tools under "Connected Tools", which also shows the URL to paste into a tool to connect it, with a Copy button. A new password, whether set by the user or by an admin, disconnects all of that user's tools. Other modules can accept its tokens on their own routes; the new MCP server is the first to do so.
- Radio field choices accept `help`: a line of text shown under that choice's label, as checkbox choices already do.
- Improvements to the rich text insert menu (the "/" menu).

  Features:

  - In a rich text widget, the menu now offers the other widgets its area accepts, with the descriptions the area's own "add" menu shows. Choosing one splits the rich text widget at the slash and places the new widget between the two halves, or simply before or after the rich text widget when the slash is on its first or last line. A widget with an editor modal is added only once the modal is saved. Undo takes the whole change back in one step. Rich text fields, which are not widgets in an area, do not offer widgets.
  - Typing after the slash now narrows the menu to a choice: when what was typed starts the label of just one choice, ignoring case, that choice is selected and Enter inserts it. Backspace shortens what was typed, and the menu closes once no label starts with it. While the menu is open, the slash and the text typed after it are lightly shaded. Choosing an item removes them along with it.

  Fixes:

  - The menu no longer picks up the text alignment of the page around it. Placed in a section the site centers, its titles were centered while their descriptions were not.
  - The menu no longer opens underneath the "+" buttons and other controls of the widget it belongs to.
  - The menu no longer shifts or slides as you type, stays clear of the admin bar, and scrolls when its list is long.
  - The menu opens only when a slash is typed on a blank line. Backspacing "/foo" to "/" no longer brings it back, and a slash after other text no longer opens it.
  - Escape closes the menu and leaves you typing after the slash, instead of also leaving the widget. Escape closes the menu even when the cursor is in the text rather than in the menu, and a Backspace typed quickly after Escape deletes one character rather than the whole slash.
  - The menu's inline image is now labeled "Inline Image", to tell it apart from the image widget.
  - Redoing an edit that changed a rich text widget's text from outside the editor, such as an area-level undo, now shows the redone text in the editor.

- Added See Changes to Document Versions: switched on from the More Options menu in edit mode, it marks every change the current draft makes since its last publication on the page and lists them in a floating window, where editors can restore or edit each change.
- Adds an `afterPasswordChange` event to `@apostrophecms/user`, emitted as `(req, user)` once an existing user's new password is saved, whether it was set by the user, by an admin, by a password reset or by the `change-password` task. Handle it to end access that a password should guard, beyond the sessions and bearer tokens Apostrophe already invalidates.
- Widget operations can set `multiple: true` to be offered when several widgets are selected. A modal operation then receives `widgets`, an array of `{ widget, widgetSchema, widgetOptions }`, and an action receives `widgetIds`. Operations that do not set it work as before. Create widget operations (`apos.area.addCreateWidgetOperation`) may now resolve to an array of widgets, which are inserted in order as one undo step.
- Apostrophe now warns at startup when a relationship field's slug query builder has the same name as another field of the same doc type. A relationship field such as `_author` gets query builders named `author` and `authorAnd`, which accept slugs of the related documents. If the same doc type also has a field named `author`, only one of the two fields gets the `author` query builder, so filtering by the other does not work as expected. Rename one of the two fields to resolve this.

### Changes

- Replacing an image in the media manager is simpler: the "Replace" button opens the file picker directly, and a file can be dropped on the image preview to replace it. The full attachment field with its file list is no longer shown.
- The Google AI adapter now offers Gemini Nano Banana 2.1 (`gemini-nano-banana-2.1`) in place of Gemini 3.1 Flash Image (`gemini-3.1-flash-image`), which Google has deprecated. Nano Banana 2.1 supports the same aspect ratios and costs about half as much per image. A site whose `image` setting still names `gemini-3.1-flash-image` keeps working until Google shuts that model down, but requested aspect ratios are no longer matched to the nearest ratio the model supports. Change the `model` to `gemini-nano-banana-2.1`.
- The OpenAI and OpenAI-compatible AI adapters now offer GPT Image 2.6 Sunburst (`gpt-image-2.6-sunburst`), for detailed images and editing, and GPT Image 2.6 Flare (`gpt-image-2.6-flare`), for fast iteration. They replace GPT Image 2 (`gpt-image-2`), which OpenAI has deprecated and will shut down on February 10, 2027, and GPT Image 1 (`gpt-image-1`), which OpenAI shut down on October 23, 2026. Both new models support the same aspect ratios as GPT Image 2 and cost the same per token.

  A site whose `image` setting names `gpt-image-2` keeps working until OpenAI shuts that model down, but requested aspect ratios are no longer matched to the nearest ratio the model supports. Change the `model` to `gpt-image-2.6-sunburst` before February 10, 2027. A site that names `gpt-image-1` already gets errors from OpenAI and should make the same change.

- `followingIgnore` is deprecated and unnecessary, and Apostrophe now warns at startup in development when a field sets it. It existed so that a field could list another field in `following` only to use it in an `if` or `requiredIf` condition, without copying its value. Conditions never need `following`: they read sibling fields directly, and parent fields with `<` paths. Developers should remove `followingIgnore`, and remove `following` where it was used only to support `if` or `requiredIf`.
- The MCP server's `save_image_to_media` tool now tells AI clients that can run code to encode the image with it, rather than writing the base64 out themselves, which is slow and error-prone.
- Switching a page from Edit to Preview now releases its lock right away, so another tab, another editor or an AI tool connected through the MCP server can change the page without waiting. Previously the browser kept the page locked for as long as it stayed open. Switching to Published mode or to another locale also releases the lock on the document you leave. Anything still being typed or saved is saved first, while the page is still locked. When you return to Edit and someone else has saved the page in the meantime, the undo history starts over, so undoing can't overwrite their changes. A component that releases its advisory lock with `unlock()` no longer keeps refreshing the lock afterward.
- Disabling or archiving a user now ends their login sessions and bearer tokens for good, as a new password does, so none of them works again if the user is later enabled or rescued from the archive. Tools the user connected through `@apostrophecms/oauth` are disconnected too. The user module emits a new `afterLoginBarred` event when such a user is saved.

### Fixes

- Accessibility fixes. The "See Changes" buttons on document version change markers now include their visible change badges, such as "Modified" or "AI assisted", in their accessible name, so voice control users can activate them by the words they see. The hidden file input behind the media manager's "Replace" button now has an accessible label.
- The Anthropic AI adapter now sends an effort level, not a thinking-token budget, when a project routes to Claude Fable 5.2 (`claude-fable-5-2`) with a `reasoning` level. Fable 5.2 rejects a token budget, so these requests previously failed unless the project added the model to the adapter's `adaptiveModels` option itself.
- Saving an array field with a `unique` subfield is much faster for large arrays. The check for duplicate values now takes linear time instead of quadratic time. Duplicates are still rejected with the same error.
- The most recent message in an Assistant chat no longer stays pinned to the top of the thread as you scroll, where it could cover the reply.
- Several large libraries are now loaded when first used rather than when their module loads: `googleapis` in `@apostrophecms/form-submission-google` (about 64MB of heap), `jsdom` in the attachment module (16MB), the xlsx library in `@apostrophecms/import-export-xlsx` (12MB) and the database drivers in the db module (9MB). Tasks that never use them, such as the asset build, no longer pay for them, so the asset build needs less memory.
- `if` and `requiredIf` conditions in array and object subfields that read a containing field with a `<` path, such as `if: { '<projectType': 'client' }`, no longer need that field in the subfield's `following` setting. Before, without `following`, the editor ignored these conditions and the server did not enforce a required subfield shown by `if`. Adding `following` to work around this made string-based subfields, such as string, integer and float, copy the followed value into themselves. Now a subfield copies a value only when it lists that field in `following` itself.
- The change navigator in the document versions dialog no longer scrolls the whole editor out of its frame. The visually hidden "See changes" label added to change markers for screen readers was positioned against an ancestor outside the editor's scrolling pane, which made the dialog itself scrollable.
- A logged-out visitor opening a page with `?aposMode=draft` in the browser now gets a plain "Forbidden" 403 response instead of a raw JSON body. API and external front requests still get the JSON answer.
- A page request from an external front end, such as Astro, and an ordinary browser request for the same URL that arrive at the same time no longer share a single response through cache-on-demand. Previously the browser could receive the JSON meant for the external front end, or the external front end could receive HTML. `express-cache-on-demand` now exports its default hasher as `expressHasher`, so that a custom hasher can build on its rules.
- A request whose `aposLocale` query parameter is not a plain string, such as `?aposLocale[a]=1` or a repeated `aposLocale`, no longer fails with a 500 error. It is ignored, just as if the parameter were missing, and the locale is chosen from the hostname and path prefix as usual. Thanks to [Ofri Peretz](https://github.com/ofri-peretz) for the fix.
- Switching to a locale served from another hostname now keeps the user logged in when the cache is provided by `@apostrophecms/cache-redis` or another alternative cache implementation. The token that carries the session to the other hostname is now removed with the public `apos.cache.delete` method, rather than by accessing the default cache's MongoDB collection directly. `apos.cache.delete` now resolves to the number of entries removed, as it already did in `@apostrophecms/cache-redis`.
- In the Localize dialog, Cancel, Back, Next and Localize Content stay in view at the bottom of the dialog when a step is taller than the window. Only the step's content scrolls, as on the Localizing step.
- Localizing a page into a locale its previous sibling page has not been localized into no longer fails with "notfound" when the request is made in published mode, for instance from the Localize dialog while viewing the published page.
- Fixed a bug where the Localize dialog never offered to localize related documents, such as images, when it was opened while viewing the published version of a document. This commonly happens when localizing from the admin bar's locale switcher. Related documents are now offered whether you start from the draft or the published version.
- Fixed the Localize dialog briefly showing the question about related documents and then taking it away for a document with no related documents, which was noticeable on a slower connection. Changing a setting right after opening the dialog could also make the option to localize related documents, such as images, disappear when there were some. The dialog now shows its questions once it knows whether there are related documents.
- When startup fails with something other than an `Error`, the log now says what went wrong. Schema validation throws an array of field errors, and some older code throws strings, so a migration refused by validation used to log a `startup-error` line with no message and no stack. The line now lists each failing field by path, carries them as `errors`, and includes the stack of the first one, which shows what was converting the document. The same applies to errors during `beforeExit`.
- Notifications and browser bus events are no longer lost when several processes write them at the same moment. Each poll now also reads a short time below the newest notification the browser tab has received (the new `lookback` option of `@apostrophecms/notification`, 2 seconds by default), and the browser tab tells the server what it already holds in that range so nothing is sent twice. That list travels on the poll's query string. As a safety measure, when a burst makes it long the same poll is sent as a POST with the query in its body, so it is never refused for its length.
- ChatGPT can now connect to the MCP server. Its client metadata document prefers `private_key_jwt` but also lists `none` in `token_endpoint_auth_methods_supported`, and such a client is now accepted as a public client.
- Fix `apos.util.onReady` not running again after an editor refresh in release builds, when the project `ui/src` bundle runs before the admin UI bundle creates `apos.bus`. Thanks to [Michael Lip](https://github.com/theluckystrike).
- An optional `integer`, `float` or `string` field with a `min` can be left empty again. Before, an empty field showed a "min" error and blocked saving, as if it were required, on a new document or on one saved with the field empty.
- Faster page rendering, especially with an external front such as Astro. The ids that scope each widget's styles are now cheap random ids instead of `apos.util.generateId()` (cuid2), which cost about 120µs per widget on every render. When page data is sent to an external front, each object is now annotated once, even though `page` contains its own `_ancestors` and `_children` and, below the home page, `home` is `_ancestors[0]`; previously these were annotated two or three times. In production, when the release id comes from a `release-id` file, the project path or git rather than an environment variable, it is now worked out once rather than on every request, which previously ran `git rev-parse` several times per page when falling back to git.
- A PATCH request can no longer save a document that a save of the whole document would refuse because of conditional fields. Fields the patch does not name are now validated too whenever their `if`, `requiredIf` or dynamic `choices` depend on a field the patch changes, including array and object subfields that depend on it via `<`. For instance, a patch that sets a boolean to `true` is refused if another field is `requiredIf` that boolean and is empty. Fields that depend on nothing the patch changes are not revisited, so patches stay fast and a document that was already invalid in unrelated ways can still be patched. A page PATCH that changes the page's type validates every field of the new type. Code that applies patches in memory to check or simulate them should call the new `applyPatches(req, doc, patches)` method of the page or piece type module, which throws exactly what the PATCH route would, rather than `applyPatch`.
- The `fetchRelationships: false` option of a piece type's `convertPatchAndRefresh` method is now honored, as it already was for pages. Previously it was ignored, so relationships to documents that did not exist yet were silently dropped from the patch.
- In the Localize dialog, the "Related Documents Settings" heading on Confirm Settings uses the same style as the other section headings (black label text, no divider), instead of light gray text.
- A required `string`, `float` or `range` field sent to the server as `null` now gets a "required" error, as an `integer` field already did. Before, saving failed with a TypeError.
- `requiredIf` conditions in array and object subfields can now read the fields that contain them via `<` paths, such as `requiredIf: { '<published': true }`, as `if` conditions already could. Previously the value a `<` path pointed to was always read as missing.
- The rich text link dialog now respects a project-level `def` for the `updateTitle` field. Before this fix, the "Update Title" checkbox for links to pages and pieces was always checked by default. To make it unchecked by default, configure it in `modules/@apostrophecms/rich-text-widget/index.js`:

  ```js
  module.exports = {
    linkFields(self) {
      return {
        add: {
          updateTitle: {
            ...self.linkFields.updateTitle,
            def: false,
          },
        },
      };
    },
  };
  ```

  Also, editing a link whose page or piece no longer exists now switches the dialog to "URL" as intended.

  When "Update Title" is checked, the rendered link text is now fully replaced by the linked page or piece title even if the link text contains formatting such as bold or italic. Before, the title was inserted next to the formatted text.

- The See Changes window no longer overflows when the selected group's path is longer than the window is wide.
- The editor no longer applies `if` and `requiredIf` conditions in a widget that read fields outside the widget with a `<` path, such as `if: { '<title': 'Home' }`. The server never did, because widgets are independent of the document that contains them so that they can be copied and pasted into any document that allows their type. The editor showed or required such fields when the area field listed the outside field in `following`, while the server treated them as hidden or optional. Both now treat those keys as having no value, and Apostrophe warns about them at startup in development.

### Security

- The tools of an AI localization pass now read the source and target documents as the editor who started the localization may view them, the same way REST API responses do. Previously they read fields hidden from that editor by `viewPermission`, sent them to the AI provider, and could carry them into content the editor can see, for instance by copying a widget of a hidden area into a visible one. Saves still keep the stored values of hidden fields. This never affected a released version.

  Thanks to [Rex Liu](https://github.com/rexpository) for reporting the issue.

- An aliased `openai-compatible` provider entry, such as one for Groq, no longer sends the OpenAI key (`APOS_OPENAI_KEY`) to its own service or lists OpenAI's models as its own. **BREAKING CHANGE**, shipped in a patch release because it is a security fix: the `openai-compatible` adapter no longer reads `APOS_OPENAI_KEY`, so an entry that relied on it now fails at startup until it sets its own `apiKey` or `envKey`. `envKey: 'APOS_OPENAI_KEY'` restores the old behavior.
- The widget validation and rendering routes of `@apostrophecms/area`, which exist for the editing UI, were available to logged out visitors. Sanitizing a rich text widget's `import.html` downloads its images before checking upload permission, so on sites that configure a nonempty `imageImportAllowedHostnames` list, a logged out visitor could make the server download any number of files from the listed hosts. The response was not returned to the visitor. These routes now require a user who can view drafts (CWE-862, GHSA-vq82-pjqv-jgjm).

  Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.

- The attachment crop route only required permission to upload attachments, so a user with that permission who knew an attachment's id could create new crops of an archived attachment, which were not made inaccessible like the rest of the archived attachment on storage backends such as S3, or of an attachment held in a field hidden from them by `viewPermission`, and receive its URLs. The crop route now refuses archived attachments and requires that the attachment be either not yet used by any document or present in a live document the user can view, in a field they may view. Attachment ids are random and not guessable, which limited exposure (CWE-862, CWE-284, GHSA-hj66-cwv7-m9g2).

  Thanks to [Rex Liu](https://github.com/rexpository) and [glyphanchor](https://github.com/glyphanchor) for reporting the vulnerability.

- An image upload is stored with the type detected from its content, which can differ from its file extension, while SVG sanitization was chosen from the extension alone. With the non-default uploadfs option `orientOriginals: false`, a user with permission to upload attachments could upload unsanitized SVG content under a `.jpg`, `.png`, `.gif` or `.webp` name and have it stored and served as SVG. With the default settings such an upload failed with an error instead. Uploads with an image extension whose content is not a GIF, JPEG, PNG or WebP image are now rejected; JPEG, PNG, GIF and WebP files with the wrong one of those extensions are still corrected automatically, and SVG files must be uploaded with the `.svg` extension, which sanitizes them (CWE-79, CWE-434, GHSA-5247-wwgr-9x98).

  Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.

- The color field's shape check used a regular expression with quadratic backtracking on long runs of whitespace, so a user with permission to edit a document or widget containing a color field could submit a padded color value that blocked the Node.js event loop for minutes. The expression now runs in linear time and accepts exactly the same values as before. Exploitation required an authenticated user with edit access to a color field (CWE-1333, CWE-400, GHSA-gjf4-m5h9-f26j).

  Thanks to [Ofri Peretz](https://github.com/ofri-peretz) for reporting the vulnerability.

- A schema field with both an `editPermission` and a `viewPermission` could be written by a user who had only the `viewPermission`, so a permission meant only for reading the field also allowed changing it. On a localized `autopublish` type this let an editor without publish rights, for instance, make a login-required piece public. A field's `editPermission` is now always required to write it. A field the user may view but not edit is still shown in the editor, read-only. Fields with only a `viewPermission` are unchanged: users who may view them may still edit them (CWE-863, GHSA-v72h-jjxw-p6qh).

  Thanks to [glacieraxiom](https://github.com/glacieraxiom) for reporting the vulnerability.

- With `prettyUrls: true` on `@apostrophecms/file`, the pretty file URL route fetched local uploads from the site itself, resolving the upload's relative URL against `req.baseUrl`. When no `baseUrl` and no locale hostname are configured, `req.baseUrl` falls back to the request's `Host` header, so an unauthenticated request could make the server fetch from a server and path of the requester's choosing and return the response. The route now reads local uploads directly through uploadfs and no longer makes a request whose destination is derived from the incoming request. Sites that configure `baseUrl` (as recommended for production) or locale hostnames, or that do not enable `prettyUrls` for files, were not affected (CWE-918, GHSA-mc5w-wm6j-r8cx).

  Thanks to [Rex Liu](https://github.com/rexpository), [EZO Labs Security](https://github.com/superbot-helper), and [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.

- Batch and long-running job routes accepted non-string values in the `messages` object of the request body and passed them on as notification options, so an authenticated user who can start a batch operation could deliver a notification carrying a browser event to another user, causing that user's admin UI to perform an action with their own permissions. Only string values are now accepted for the job notification messages, `icon` and `resultsEventName`; the notification recipient is always the user who started the job (CWE-862, CWE-915, GHSA-c338-pvqm-qf83).

  Thanks to [glenaster](https://github.com/glenaster) for reporting the vulnerability.

- Jobs started through `job.run` and `job.runBatch`, including core batch operations (publish, archive, unpublish, localize, image tagging) and `@apostrophecms/import-export` batch exports, did not record the user who started them, so any logged-in user with `view-draft` permission who knew a job's id could read its status and results, including the download URL of another user's export archive. These jobs are now owned by the user who made the request unless the caller passes its own `userId`, so only that user can read or cancel them. Jobs started without a logged-in user (command line tasks, API keys) keep the previous behavior. Job ids are random and not guessable, which limited exposure (CWE-639, CWE-862, GHSA-xh4g-qppx-w4x9).

  Thanks to [Santh](https://github.com/santhreal) and [garnetarc](https://github.com/garnetarc) for reporting the vulnerability.

- The `json` Nunjucks filter, and the `apos.template.jsonForHtml()` method behind it, escaped only the exact `</script>` spelling, so a script end tag with trailing whitespace such as `</script >` in editor-supplied content could close a `<script>` element in which a project template embedded that data, allowing stored cross-site scripting. No core template embeds data this way. Every `<` is now escaped as `<`, which keeps the JSON valid and neutralizes all script end tags and comment openers. The output is otherwise unchanged and `undefined` still renders as `null` (CWE-79, CWE-116, GHSA-cf4c-75pc-88hx).

  Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.

- The `striptags` Nunjucks filter used a regular expression that took quadratic time on input containing many unclosed `<` characters, so a project template that pipes visitor-supplied text through `| striptags` could be made to block the Node.js event loop. No core template uses this filter. The filter now runs in linear time and strips tags exactly as before (CWE-1333, GHSA-cxp8-r8mc-6crq).

  Thanks to [Nishadhul Hasan](https://github.com/nishadhulhasan) for reporting the vulnerability.

- The login route is exempt from CSRF protection, so a page on another site could submit a login form with the attacker's own credentials and `session: true`, replacing a visitor's session with one logged into the attacker's account and capturing whatever the visitor then entered there (login CSRF). Session logins are now refused when the browser reports, via the `Sec-Fetch-Site` header, that they come from another origin, other than an origin listed in the `allowedOrigins` subproperty of the `@apostrophecms/express` module's `csrf` option. Bearer token logins, which do not create a session, first-visit logins without the CSRF cookie, non-browser clients and external front ends such as `@apostrophecms/apostrophe-astro`, which proxy same-origin requests, are unaffected. The attacker needed an account on the site (CWE-352, GHSA-wfvq-8qrq-c9qx).

  Thanks to [Santh](https://github.com/santhreal) for reporting the vulnerability.

- The login attempt throttle (`throttle.allowedAttempts`) did not reliably limit password guesses per account. Attempts were counted under the name typed in, so the username and the email address of an account each had their own budget; attempts were counted only after the password was checked, so simultaneous requests could all slip under the limit; and with `@apostrophecms/cache-redis` the count stopped at 1 because the throttle wrote directly to the MongoDB cache collection. The same race affected late login requirements such as `@apostrophecms/login-totp`. Each attempt is now counted atomically before it is verified, under the account's username when the name typed in matches an account (otherwise under the name itself, as before), and a successful login still clears the count. A correct password or requirement value was still required in every case. Attempts are counted with `apos.cache.incr()`, which works with `@apostrophecms/cache-redis` and every other cache implementation (CWE-307, CWE-362, GHSA-qfxf-mvx7-pp4c).

  Thanks to [Santh](https://github.com/santhreal), [iski01](https://github.com/iski01), [glenaster](https://github.com/glenaster), [Rex Liu](https://github.com/rexpository), and [F1Security Team HLML](https://github.com/HLMLSAMDO) for reporting the vulnerability.

- Moves to version 7 of the MongoDB Node.js driver, which fixes a critical vulnerability with `mongodb+srv://` connection strings ([CVE-2026-126837](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c)). Project code that passes values from its own 6.x `mongodb` or `bson` installation to the database, such as an `ObjectId`, must move to the 7.x versions of those packages.
- Any logged-in user who can view drafts could see the status of, and cancel, a background job that has no owning user, such as one started by a command line task. Such jobs are now visible to and cancelable by admins only. Jobs with an owner remain limited to that user (CWE-862, GHSA-8546-fp82-4hxv).

  Thanks to [Gelato Armada](https://github.com/gelatoarmada) for reporting the vulnerability.

- A user can no longer change the type of a page to a type they are allowed to publish when they are not allowed to publish the page as its current type. Previously a user who could edit a page draft, but not publish it because its type has a stricter `publishRole`, could switch the draft to a compatible page type they are allowed to publish and then publish it, bypassing the original type's publication requirement. This applies to the page REST `PUT` and `PATCH` routes (including imports, which use them) and to localizing a page over an existing page of another type. Only sites with page types that set a stricter `publishRole` than other page types were exposed. Users who can publish neither type, such as contributors, can still change a page's type (CWE-863, GHSA-j233-vh8c-gvw2).

  Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.

- Locales configured with `private: true` were hidden from logged out visitors only when selected by URL. A logged out visitor could still read published documents in a private locale through the REST APIs by giving a document `_id` (or `_ids`) with that locale's suffix, could be redirected to a document's URL in a private locale through the `:_id/locale/:toLocale` route and the locale switching route, could list private locales through `GET /api/v1/@apostrophecms/i18n/locales`, and could download a private locale's global stylesheet through the `@apostrophecms/styles` `stylesheet/locale/:locale/:mode` route. These now treat private locales as unknown for logged out visitors, and an `aposLocale` query parameter naming a private locale now falls back to the default locale for them instead of causing a server error. Only sites with private locales were affected, and reading document content through the REST APIs required a `publicApiProjection` on the type (CWE-639, CWE-200, CWE-862, GHSA-xwxc-8rv8-frrj).

  Thanks to [Rex Liu](https://github.com/rexpository), [iski01](https://github.com/iski01), [tikisan\_](https://github.com/tikipiya), and [glacieraxiom](https://github.com/glacieraxiom) for reporting the vulnerability.

- A `project` query parameter that includes some fields and also excludes `_id`, such as `{ _id: 0, secret: 1 }`, was mistaken for an exclusion projection. As a result `type` and `metaType` were not fetched, and fields the user may not view according to their `viewPermission` were not removed from REST API responses. Such projections are now correctly treated as inclusion projections. Exploiting this required a logged-in user able to access the REST APIs, such as a contributor (CWE-862, GHSA-xv69-2mq2-qrx2).

  Thanks to [glacieraxiom](https://github.com/glacieraxiom) for reporting the vulnerability.

- The piece type REST API accepted any `perPage` value, so on a piece type with a `publicApiProjection` an anonymous caller could ask for very large pages and make the server load and send huge result sets. Requests limited to the `publicApiProjection` now have `perPage` reduced to the new `publicApiMaxPerPage` option of piece types, which defaults to `100`. Requests with full REST API access (users who can edit, or guests when `guestApiAccess` is enabled, including via API keys and bearer tokens) are not limited. Only piece types with a `publicApiProjection` were affected (CWE-770, GHSA-6c53-5v48-jp45).

  Thanks to [garnetarc](https://github.com/garnetarc) for reporting the vulnerability.

- Relationship fields accepted the same related document many times, and every repeat was loaded and returned in full wherever the relationship was output, including anonymous REST API responses and page renders. A user with permission to edit a document could store thousands of repeats so that each public request for it produced a very large response, consuming server memory and CPU. Relationship fields now keep each related document only once, at its first position. Exploitation required an authenticated user with edit permission; documents saved with repeated relationship entries before this release keep them until they are saved again (CWE-400, CWE-770, GHSA-p5wf-q4pj-fvv4).

  Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.

- The `render-widget` API route, which renders a widget preview and is reachable without logging in, rendered the widget with its related documents before removing the fields the user may not view according to their `viewPermission`. A widget template that displays such a field of a related document could therefore show it to any visitor. The related documents are now cleaned up before rendering, as is already done when rendering areas for the REST APIs. Only sites whose widget templates display `viewPermission`-protected fields of related documents were affected (CWE-200, CWE-863, GHSA-3h26-j5j5-wgww).

  Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.

- Query builders and sort keys supplied in request parameters (for instance to the REST APIs and to piece index and search pages) now ignore schema fields the current user may not view according to the field's `viewPermission`. Previously only fields excluded by `publicApiProjection` were ignored, so a logged-in user without permission to view such a field could still filter, count and sort by it and work out its values without ever receiving them. The `choices` and `counts` builders already enforced this rule (CWE-200, CWE-863, GHSA-8wp5-gpc5-r7f4).

  Thanks to [Vinod Kumar Bontha](https://github.com/Zero2Root-VK) for reporting the vulnerability.

- The schema routes used by the admin UI to fetch a field's dynamic choices (`/api/v1/@apostrophecms/schema/choices`) and to evaluate a field's external conditions (`/api/v1/@apostrophecms/schema/evaluate-external-condition`) did not check permissions. A visitor who was not logged in could invoke a field's dynamic `choices` method or its external condition methods, including for fields protected by `viewPermission`, and could have the `following` values sent to the choices route converted, which can be expensive for large arrays. Both routes now require a logged in user, and refuse fields whose `viewPermission` the user does not satisfy. Only projects with fields using dynamic `choices` methods or external conditions were affected (CWE-862, CWE-400, GHSA-73vv-w4cv-5frq).

  Thanks to [EZO Labs Security](https://github.com/superbot-helper) and [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.

- When users changed their own password, for instance through the password subform of `@apostrophecms/settings`, their other login sessions and bearer tokens stayed valid, so anyone already holding one of them kept access to the account. Previously, other logins were only invalidated when someone else changed the password, or when it was reset by email. Now every password change logs out the account's other sessions and invalidates its other bearer tokens, while the session or bearer token used to make the change stays logged in. An attacker needed a session or bearer token for the account already (CWE-613, GHSA-fcf5-q8hx-h5mv).

  Thanks to [Santh](https://github.com/santhreal) and [glyphanchor](https://github.com/glyphanchor) for reporting the vulnerability.

- Sanitizing an uploaded SVG file could take gigabytes of memory or minutes of processing, even for a file of a few kilobytes, and could crash the process. Anyone allowed to upload SVG files could trigger this, including anonymous visitors when a public form has a file field that accepts SVG. SVG sanitization now runs in a worker thread, and the upload is rejected as invalid if it needs more than 512 MB of memory or 30 seconds. These limits can be changed with the `svgSanitizationLimits: { memory, time }` option of `@apostrophecms/attachment`, in megabytes and milliseconds (CWE-400, CWE-770, GHSA-gf24-m75m-823q).

  Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.

- The tooltip of a document version's author, and the tooltip listing the other authors of a change in See Changes, inserted the authors' display names as HTML. Where users can change their own display name (the `displayName` subform of `@apostrophecms/settings`, not enabled by default), a user could run script in the browser of another user viewing the document's versions. Display names are now escaped in these tooltips (CWE-79, GHSA-xgc7-74v8-2jf2).

  Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.

- The built-in YouTube playlist support in `@apostrophecms/oembed` took the playlist id from the URL with a pattern that also captured the URL fragment, and copied it unescaped into the `src` attribute of the iframe it generated. A user able to edit a video widget could therefore add event handler attributes to the iframe, which the video widget inserts into the published page, resulting in stored cross-site scripting for visitors once the content is published. The playlist id is now read from the URL's query string, must consist only of the characters YouTube uses for playlist ids, and is encoded when building the iframe (CWE-79, GHSA-5h3p-33hw-4g26).

  Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.

## 4.34.1 (2026-11-11)

### Fixes

- `edit: false` on an area now also applies to the areas nested inside its widgets, at any depth. Previously a nested area became editable in context on its own.
- Saving a document whose attachment field points at an attachment record that is missing from the database (for example, after the documents were copied to a new database without `aposAttachments`) now fails with an `invalid` error naming the attachment, instead of silently erasing the reference. Also fixes a missing `return` after the no-`_id` branch in the attachment field type's `convert()`. Fixes #4713. Thanks to [Gary Bailey](https://github.com/bulldoguk) for the contribution.
- Keyboard shortcuts such as cut and copy now work on a widget selected from the breadcrumb of a widget inside it, for example a layout selected from one of its columns' widgets.
- A `checkboxes` field with `hideLabel` and more than one choice now hides only its own label, not the labels of its choices.
- Each module now gets its own copy of the nested objects and arrays in the options it inherits, so a module that changes something like `self.options.nested.value` no longer changes the options of its base class and sibling subclasses. Functions and class instances in options are still shared by reference.
- The CSRF cookie now lasts one year, as intended. Its `maxAge` was given in seconds, but Express expects milliseconds, so the cookie expired after about nine hours.
- The `rowstart` and `rowspan` fields of layout columns are limited to 1, the only value layouts support, so generated or imported content can no longer set other values.
- Uploading an image in the media manager now selects it even when the relationship's `max` is already reached, replacing the most recent selection instead of being ignored. Thanks to [Vlad Bisceanu](https://github.com/vladbisceanu) for reporting the issue.
- Chained `before` options on middleware and routes now resolve transitively. If module A's middleware asks to run before module B, and B's middleware asks to run before module C, A's middleware now runs first; previously it ran last.
- A module name with a slash that isn't an npm-style `@namespace/name`, such as `nested/stuff`, now produces a clear startup warning recommending the `nestedModuleSubdirs: true` option. These modules still load as before. The misleading "unused module" warning about the parent folder (`modules/nested`) no longer appears.
- Startup errors about configured bundles, such as a bundle that is installed but not listed as a dependency in `package.json`, are thrown as real errors, so the log shows their message and stack instead of `startup-error` with nothing more.
- Fix a server error when a nested array has the same name as its parent array and the parent's items contain an area. Nested objects that share a name with their parent object are fixed as well. When docs are loaded or saved, array items and objects are now annotated with the `_id` of their own field as `_arrayFieldId` or `_objectFieldId`, so each is matched to its own schema. Like other properties beginning with `_`, these are not stored. `scopedArrayName` and `scopedObjectName` are no longer written or read, so the `arrayName` and `objectName` field options no longer have any effect, `apos.schema.getArrayManager` and `getObjectManager` now take a field `_id` and return the field itself, and the `apos.schema.arrayManagers` and `objectManagers` properties have been removed. `apos.util.getManagerOf` throws an error for an array item or object that was not annotated, such as content read directly from the database; call `apos.schema.annotateFieldIds(doc)` on such content first. Thanks to [Michael Lip](https://github.com/theluckystrike) for bringing this issue to our attention.
- Fix duplicating a widget that relates to its own page deleting or corrupting the other widgets of the area: `@` references in a patch no longer resolve into loaded relationships.
- A `{% render %}` or `{% component %}` tag at the top level of a template brought in with `{% import %}` no longer crashes the page with "Cannot read properties of undefined (reading 'data')". Nunjucks discards that output anyway, so the tag is skipped and a one-time warning explains how to fix the template.
- SVG uploads keep bitmaps embedded with `<image xlink:href="data:image/png;base64,...">`, as exported by many design tools. Previously the SVG sanitizer removed these elements, so parts of the image disappeared. Embedded SVG documents and external references are still removed.
- Leftover documents of a page or piece type whose module was removed from the project no longer break the admin UI or the upgrade. Page and piece REST responses that include them, such as the page tree, no longer fail with a 500 error. The document versions upgrade migrations skip them with a warning instead of stopping, and their version history still loads. Copying a document that holds a widget of a removed type no longer fails: the copy drops that widget with a warning, as saving the document already did. Thanks to [Alt Studios](https://github.com/apostrophecms/apostrophe/issues/5705) for the report.
- Undoing a widget edit or widget styles edit in the context bar now restores the widget to its state before the editor opened when live preview is enabled, rather than keeping the last previewed state. Thanks to [pnposch](https://github.com/pnposch) for reporting the issue.
- Document versions no longer list a change between two empty values, such as a field missing from an older document and saved empty since; recorded change counts are updated on upgrade. A `range` field without a default saved with no value is now unset, as in the editor, instead of `0`.
- Fixes a `debounce:canceled` error when a widget with live preview failed validation on save and was then edited again. Also fixes undo of a padding or margin change made in a widget's styles: the box field no longer changes the widget on the page before the edit is saved.

### Security

- The bearer token middleware did not check that the token was a string. Because query string parameters are parsed with bracket syntax, an unauthenticated request could supply a database query operator in place of the `access_token` parameter, match an existing valid bearer token and act as its owner, including administrators. Bearer tokens that are not strings are now rejected with a 401 response. Exploitation required at least one unexpired bearer token to exist, i.e. a `session: false` login within the token lifetime (two weeks by default). All database adapters were affected (CWE-943, CWE-287, GHSA-jj89-69wm-jj39).

  Thanks to [Srikanth . T](https://github.com/Srikanth786369) for reporting the vulnerability.

- Query parameter names were checked against the list of query builders with a lookup that treats dots as a property path, so names such as `sort.launder` passed the check and then caused an uncaught error. Any visitor could trigger a 500 response and a stack trace in the server log on every request to the public REST API of a piece type with `publicApiProjection` set, the search page and piece index pages. The same flaw affected the `choices` query parameter, the `apiKeys` check (which required a valid key name) and `apos.util.orderById`. These checks now use an own-property lookup, so such names are ignored or rejected. The process did not crash and no data was exposed (CWE-248, CWE-400, GHSA-w4qx-qgqh-6qm5).

  Thanks to [hackeronerishithehacker-dev](https://github.com/hackeronerishithehacker-dev) for reporting the vulnerability.

- The attachment crop route accepted crops with a zero width or height, which always failed during image processing, and a failed crop left behind a full-size temporary copy of the original image. Repeating the request could fill the server's disk. Zero-area crops are now rejected as invalid, and the temporary copy is always removed, whether or not cropping succeeds. Exploitation required a logged-in user with permission to upload attachments (contributor or above) (CWE-400, CWE-459, GHSA-cqpf-ff9v-mx8x).

  Thanks to [Jace](https://github.com/manus-use) for reporting the vulnerability.

- CSRF protection relied on `SameSite=Lax` cookies, which browsers also send on requests from other origins of the same site, such as a sibling subdomain. A page on another subdomain of the same registrable domain could therefore submit unsafe requests as a logged-in user. Unsafe requests that the browser marks as coming from another origin (via the `Sec-Fetch-Site` header) are now rejected. Exploitation required the attacker to control a page on a sibling subdomain, and normal permission checks still applied. Non-browser clients, API keys, bearer tokens and `csrfExceptions` are unaffected. If a separate frontend on another origin of the same site legitimately makes unsafe requests with the user's session cookie, list its origin in the new `allowedOrigins` subproperty of the `csrf` option of `@apostrophecms/express`. Server-side `Astro.locals.aposFetch` calls in `@apostrophecms/apostrophe-astro` no longer forward the `Sec-Fetch-*` headers of the page request (CWE-352, GHSA-3fm4-523m-gcr5).

  Thanks to [goku](https://github.com/Ka7arotto) for reporting the vulnerability.

- The `dynamicChoices` parameter of the piece type REST API ran the choices method of any requested manager filter without the checks that the `choices` and `counts` query builders apply, so the public API (for piece types with a `publicApiProjection`) and logged-in users lacking a field's `viewPermission` could receive those filter choices. `dynamicChoices` now applies the same checks: for public API requests, only filters on fields included in `publicApiProjection` are answered, and filters on fields the user may not view are skipped. Only piece types with manager filters whose `choices` is a method are affected (CWE-862, CWE-200, GHSA-x77x-88mc-36vg).

  Thanks to [Srikanth . T](https://github.com/Srikanth786369) for reporting the vulnerability.

- Exports included the fields the exporting user may not view (`viewPermission`), in the exported documents and in the related documents exported with them, whatever the format (including the xlsx format of `@apostrophecms/import-export-xlsx`), along with the files of such attachment fields. Export now removes them before writing the file, the same way REST API responses do. In addition, for a relationship field the user may not view, REST API responses and exports included its stored ids and relationship fields (`<name>Ids` and `<name>Fields`), revealing which documents it links to, and exports included the documents it links to. These are now removed too. Saving a document never loses these fields. Exporting requires permission to edit the exported documents and to view the related ones, and only affects sites that use `viewPermission` (CWE-200, CWE-862, GHSA-p3m7-jjv4-357v).

  Thanks to [Santh](https://github.com/santhreal) for reporting the vulnerability.

- When a JSX template extended a Nunjucks template with `<Extend>`, a prop that was a plain string was inserted into the matching block without escaping. JSX projects pass the page title to core's Nunjucks outer layout this way, so anyone able to edit a page or piece title could inject markup and script into that page. String props are now escaped like any other text, quotes included. Markup is still passed as a JSX element or fragment, or as a string marked with `apos.template.safe()`. A plain object is now written as HTML attributes with escaped values, for blocks inside a tag such as `extraHtml`: `extraHtml={{ 'data-theme': 'dark' }}`. If your project deliberately passes an HTML string to a block, without using JSX element syntax, you must wrap it with `apos.template.safe()` or, if convenient, use the object form to pass attributes. Projects without JSX templates were not affected (CWE-79, GHSA-ffmj-5cgg-p842).
- The admin UI no longer parses notification messages as HTML when deciding whether to apply the "long notification" style. Notifications have been displayed as text since 2021, but this leftover check assigned the message to `innerHTML` of a detached element, so event-handler markup in a notification could execute. Markup could only arrive via a user's own notification REST requests or via server-side notifications interpolating untrusted text; there is no known practical exploit (CWE-79, GHSA-xhx7-w88j-2j88).
- Changing the type of a page could reveal the stored values of fields the previous page type hid from the user with `viewPermission`, because responses are filtered with the schema of the new type. When a user changes a page's type through the REST API, fields that the old type hides from that user and the new type would not hide are now removed from the page. Only sites using `viewPermission` on page type fields are affected, and only users who can edit such pages could exploit it (CWE-200, CWE-863, GHSA-f74v-rxwx-7vv9).

  Thanks to [leshipai](https://github.com/leshipai) for reporting the vulnerability.

- The text of fields protected by a `viewPermission` was included in a document's search index (`highSearchText`, `lowSearchText`, `highSearchWords` and `searchSummary`). A user who could view the document but not the field could read that text through those properties in REST API responses, and could find the document by searching for it. Fields with a `viewPermission`, including any fields, areas and widgets nested inside them, are no longer indexed for search, so their text is no longer matched by search or autocomplete for any user. This only affects sites that set `viewPermission` on fields containing text. Existing documents keep their old search text until they are saved again, so such sites should run `node app @apostrophecms/search:index` after upgrading (CWE-200, GHSA-69r4-gcp7-c67r).
- A type's `viewRole` was not applied to editing, so a logged-in user below that role who met the type's `editRole` (by default, a contributor) could read, modify and delete drafts of that type through the routes that authorize on editing, such as the universal doc API, document versions and the REST write routes. A user who cannot view a type can now no longer edit, create, delete or publish its documents. Only sites with types that set `viewRole` above their `editRole` are affected (CWE-285, CWE-862, CWE-200, GHSA-9wx5-rxfg-8rpw).

  Thanks to [Santh](https://github.com/santhreal) for reporting the vulnerability.

## 4.34.0 (2026-10-14)

### Adds

- Added the `@apostrophecms/ai:usage` event: one record per provider response, with its own token counts, and the ability to add attribution via the new `usageMetadata` option. This may be helpful in pricing and billing AI use by your own customers. Please note that the billing policies of AI providers are subject to change.
- The Google AI adapter now speaks the Gemini Interactions API and defaults to newer Gemini models; earlier Gemini transcripts lose their reasoning context. This also fixes Gemini rejecting conversations with tool calls made by another provider, and Gemini 3.1 Flash-Lite Image rejecting `high` quality requests.
- Astro now routes literal content files such as `robots.txt` and `llms.txt` to the right site in multisite projects, using the new `literalRoutesScope` option of `@apostrophecms/url`.
- Relationship chooser modals (pages, pieces and images) carry a `data-apos-test="relationship-chooser:<field label>"` attribute, so end-to-end tests can find them now that the field label is no longer rendered as a `title` attribute on the modal.

### Changes

- The Anthropic and OpenAI AI adapters now default to Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5, and to GPT-6 Luna and GPT-6.1 Sol.
- Page data sent to Astro and other external fronts no longer includes `bestPage`, which only serves to populate `page` and made the payload a third larger; use `page` instead. A project that still needs it can restore it by extending the `pruneDataForExternalFront(req, template, data, moduleName)` method of `@apostrophecms/template` and setting `data.bestPage = req.data.bestPage`.
- Test suites that use the `testModule` option now run under mocha 12.

### Fixes

- Fields rendered in place with `AposField` in a widget can be edited as soon as the widget is added or saved in Astro, rather than only after the page is refreshed. Rich text fields in such a widget no longer appear as escaped markup during live preview and inline editing. Empty fields of a widget that was just saved can be selected and edited on the page right away, as they can be in a Nunjucks or JSX project.
- Fixed icon-only widget breadcrumb operations, such as the Styles button on a layout column, being announced by screen readers as "Provide a Button Label". These buttons now take their accessible name from the operation's `label`, or from its `tooltip` when no label is set. This also covers breadcrumb operations added by project code.
- Fix interpolation variables that were mistyped or translated in several locales, which made i18next render them as empty strings. The batch localization notifications now show the localized and skipped document counts in German, Spanish, Italian, Portuguese (Brazil) and Slovak, the minimum image size shows its dimensions in Spanish and Slovak, and the import error notifications show the file type in all translated locales. The German "Create new" command menu label no longer has the English text appended. A test now checks that bundled translations only use variables declared in `en.json`. Thanks to [Michael Lip](https://github.com/theluckystrike) for the contribution.
- The image editor in the media manager now disables "Save" until the image's fields are changed, as other editors do.
- Cancelling an image selection in the media manager now asks to discard the selection rather than changes to the active image.
- The decorative shadow above the media manager's editor footer no longer shows a "Shadow" tooltip or reads as an image to screen readers.
- Choosing images, pieces or pages for a relationship field no longer displays an untranslated tooltip such as `apostrophe:image` wherever the mouse hovers in the manager modal.
- Fixes translated strings whose interpolation variables were misspelled or translated (e.g. `{{ skipcount }}`, `{{ ancho }}`, `{{ format }}`), so values like counts, image dimensions and file types now render in de, es, fr, it, pt-BR and sk. Removes two stale Slovak tag keys.
- Adds missing de, es, fr, it, pt-BR and sk translations for the Recently Edited manager, background styles, layout column editing, breakpoint preview, publication status and other admin UI strings, the import-export draft and AI translation options, and the AI Helper "Generate Variant" button.
- Corrects mistranslated, truncated and partly English admin UI strings in de, es, fr, it, pt-BR and sk. Slovak plurals now use the numbered forms i18next expects for Slovak (`key_1` for 2–4, `key_2` for 0 and 5+), so counts no longer always show the singular. Fixes the German date format rendering "Uhr" as an hour.
- Preserve UTF-8 filenames when uploading attachments, rather than converting incorrectly to `latin1` as `multer` does by default.

  Thanks to [yoshimasa sugawara](https://github.com/y-sugawara179) for this fix.

- Command line tasks that printed to the console before structured logging do so again, including in production.
- Widget editor modals now show server-side validation errors on the fields they belong to. When a widget's `sanitize` method throws an `invalid` error whose `data.errors` entries name fields by `path`, the modal switches to that field's tab and displays the message beneath it. Previously the save was blocked with no feedback at all.

### Security

- The color field accepted any value that merely contained a valid `rgb()`, `hsl()` or similar color, so extra content before or after the color was stored as-is. When such a color is used by a widget style field rendered inline (no `selector`), that content reached the wrapper's `style` attribute and could inject HTML attributes into the published page. The whole value must now be a valid color, otherwise it is discarded like any other invalid color. Legitimate values (hex, named colors, `transparent`, `rgb()`/`rgba()`/`hsl()`/`hsla()` notations, CSS variable names) are stored unchanged. Exploitation requires permission to edit content using a color field (CWE-20, CWE-79, GHSA-vmgj-9cwm-cf3h).

  Thanks to [N.HARSHA VARDHAN](https://github.com/saiharsha0546-dot) for reporting the vulnerability.

- Upgrade `csv-parse` to 7.x to address a security advisory.
- Widget style values were written into the generated wrapper's `style` and `class` attributes without HTML attribute escaping, so a project-defined free-form `string` style field could be used by an editor to inject additional HTML attributes into the published page. All attribute values rendered by `getWidgetAttributes()` and the `apos.styles.attributes()` helper are now escaped. Only projects that define a free-form style field are affected, and exploitation requires permission to edit the widget (CWE-79, CWE-116, GHSA-7jg5-frgc-c67w).

  Thanks to [Fariskhi Vidyan](https://github.com/farisv) for reporting the vulnerability.

- Importing could write the published version of documents the importing user was not allowed to publish. A contributor could create or replace published content with a crafted archive, and an editor could import or update published documents of a type whose `publishRole` is `admin`. Import now refuses documents whose mode, locale and `_id` disagree. Exploiting this required a logged-in user allowed to import the type.

  The rest was a gap in the core permission check, fixed there, which also covers import. A type's `publishRole` was always meant to govern its published content, but editing or creating the published version of a document did not honor it: an editor could change published documents of a type whose `publishRole` is `admin`, including through the REST API, without publishing them through the normal workflow. That was a bug and should not have been relied upon. Editing or creating a published document now requires the `publishRole`. Types with `autopublish: true`, types without a draft/published distinction, and permission checks made with a type name rather than a document are unchanged (CWE-285, CWE-863, GHSA-5m22-7pfq-vp65).

  Thanks to [Mufeed VH](https://github.com/mufeedvh) and [Vivek R](https://github.com/123vivekr) for reporting the vulnerability.

- Upgrade `nodemailer` to 10.x to address several security advisories.
- Fields restricted by `viewPermission` are now removed from every document in every REST API response (`apiRoutes` and `restApiRoutes` of all modules) for a user who lacks that permission, not just from the documents requested from the page and piece REST APIs. This includes documents loaded through relationships (also nested and reverse relationships, and relationships inside widgets, array fields and object fields), the related pages embedded in page responses (`_ancestors` and `_children`), the home page response, page `autocomplete` results, areas rendered with `render-areas`, and the documents returned after a write: `POST`, `PUT` and `PATCH` (including archiving, restoring and moving pages), publish, unpublish, revert, localize and share, as well as `GET /api/v1/@apostrophecms/doc/:_id` and a single document version. The document version history also no longer reveals changes to those fields: the change list of a version (`GET /api/v1/@apostrophecms/document-versions/:versionId/changes`) leaves them out, the change counts of the version list and of a single version no longer count them, and a version's document with `annotate=1` no longer highlights them as changed. Saving a document without those fields in the request body still leaves their stored values untouched, as before. Each document is filtered according to its own type's schema. A `project` query parameter can also no longer exclude `type` or `metaType`, which could previously be used to keep a page's restricted fields in the response. The reported problems with `GET /api/v1/@apostrophecms/page/:_id`, which in 4.32.2 and earlier ignored type-level `viewRole` and did not remove `viewPermission` fields, were already corrected in 4.33.0 and are now covered by additional tests. Enforcing `viewRole` on that route was always the intended behavior, and the earlier behavior was a bug that should not have been relied upon. This only affects sites that use `viewPermission`. Anonymous visitors were affected only where a `publicApiProjection` includes a relationship to documents of a type with such fields (CWE-200, CWE-863, GHSA-vh56-5m88-39rq).

  Thanks to [harshavardhan98899-lab](https://github.com/harshavardhan98899-lab) for reporting the vulnerability.

- For anonymous REST API requests restricted by `publicApiProjection`, the `sort` query parameter and the per-field filter query parameters could operate on fields excluded by the projection, revealing the relative order of hidden values or which documents had a given hidden value. Sort keys and field filters not permitted by the projection are now ignored for these requests. In addition, the related pages embedded in anonymous page REST API responses (`_ancestors` and `_children`) were not limited to `publicApiProjection` when the projection included `path`; they now are. Authenticated requests and API key requests are not affected. Only sites that set `publicApiProjection` were affected. Full text search (`search`, `autocomplete`) is unchanged: it covers every field not marked `searchable: false`, exactly as the public site search does, so sensitive text fields should be marked `searchable: false` (CWE-200, CWE-639, GHSA-rqgm-cfrp-4hx8).

  Thanks to [N.HARSHA VARDHAN](https://github.com/saiharsha0546-dot) for reporting the vulnerability.

- The `slug-taken` route of `@apostrophecms/doc` told any logged-in user, including guests who cannot edit anything, whether a slug was in use, even by documents they could not view. It now requires the ability to edit content (the `view-draft` permission held by contributors, editors and admins). Because slugs are unique across all documents, users who can choose a slug still learn that it is already taken; this is inherent in globally unique slugs, and the route reveals nothing about the document beyond that (CWE-200, CWE-203, GHSA-f66c-mpj2-3r8h).

  Thanks to [T.Jaswanth](https://github.com/Jaswanth080901) for reporting the vulnerability.

## 4.33.0 (2026-09-30)

### Adds

- Added `apos.ai`, a provider-agnostic AI API for text generation with tool calling, image generation and background jobs. Feature code is written once, against one normalized surface: switching between Anthropic, OpenAI, Google or any OpenAI-compatible service is a configuration change, not a rewrite. It is opt-in - no provider and no key are configured out of the box.

  - `@apostrophecms/ai`: the engine - normalized request and result shapes, a tool registry, an agent loop, effort levels, retries, a permission seam and a mock mode for tests.
  - `@apostrophecms/ai-adapter-anthropic`: Anthropic (Claude) support, via the Messages API. An entry may set `workspaceId` (or export `APOS_ANTHROPIC_WORKSPACE_ID`) to send the `anthropic-workspace-id` header, required with an identity-linked API key that is not scoped to a single workspace.
  - `@apostrophecms/ai-adapter-openai`: OpenAI support, via the Responses and Images APIs.
  - `@apostrophecms/ai-adapter-openai-compatible`: support for any Chat Completions service (Groq, Mistral, OpenRouter, Ollama, vLLM and friends) with no adapter code of your own.
  - `@apostrophecms/ai-adapter-google`: Google (Gemini) support, text and images through one API.

  AI actions check permissions through `apos.ai.can(req, ...)`, not `apos.permission.can()` directly - the same signature, plus AI policy on top: user accounts and permission groups are denied to the AI outright, for every action including reading, whatever the user's own permissions allow.

  Supporting changes, useful on their own:

  - Notifications: a notification sent with `bus: true` is a pure event carrier - it is never rendered, and its `event` is emitted on `apos.bus` in exactly one browser tab, then dismissed. The options object may be passed in place of the message.
  - Jobs: cooperative cancellation (`reporting.isCanceling()`, a `cancel` route and a `canceled` status), an `expireAfter` option that expires job records from the database, `userId` ownership that restricts the status and cancel routes, a `notifications: false` option for callers with their own progress transport, and the error of a failed job recorded on its document.
  - Schema: `apos.schema.extract()` returns the content of a doc or widget as a flat array of text and image items with dot paths, selected by the new `extractable` policy on field types and schema fields.
  - Widgets: widget managers implement `extract()`, defaulting to a walk of their own schema; rich text and image widgets contribute their content directly, and `extractable` is accepted as a widget type option.

- Document Versions ships in core as `@apostrophecms/document-versions`, on for pages and pieces by default and set per type with the `versions` option: a history of drafts and publications with the editor who saved each one and whether AI was involved, a list of what every version changed field by field, those changes marked on the document where they render, restore from a version's own entry, and Undo Publish through the history. Existing version records are converted on upgrade.
- Added the `direction` option to `@apostrophecms/login` (`ltr` or `rtl`) to force the text direction of the login page and the pages related to it (password reset, additional login requirements) regardless of the direction of the current locale; unset, the login page keeps following the locale. Projects that override `TheAposLogin.vue` keep the `<html dir>` fix but lose the root direction class; projects that override `login.html` without extending `data.outerLayout` must set the `dir` attribute themselves.
- Added a `richText` schema field type, so rich text is no longer available only as a widget in an area. A `richText` field is edited with the same editor, sanitized with the same rules, and indexed for search the same way as the content of a rich text widget.

  ```javascript
  fields: {
    add: {
      body: {
        label: 'Body',
        type: 'richText',
        // Exactly the options a rich text widget accepts in an area,
        // merged over the `defaultOptions` of `@apostrophecms/rich-text-widget`
        options: {
          toolbar: [ 'styles', 'bold', 'italic', 'link' ],
          styles: [
            { tag: 'p', label: 'Paragraph' },
            { tag: 'h3', label: 'Heading 3' }
          ]
        }
      }
    }
  }
  ```

  The behavior of rich text is still configured in exactly one place, the `@apostrophecms/rich-text-widget` module: its `defaultOptions`, its `tools`, and its methods govern `richText` fields too, so an existing project that has customized rich text gets the same customizations in schema fields without doing anything. To support this, the editor itself was factored out of `AposRichTextWidgetEditor.vue` into a new, reusable `AposRichTextEditor.vue`, which both the widget editor and the new `AposInputRichText.vue` field instantiate. The widget editor keeps its name, its props, its events and its markup, and continues to accept per-area editor options, so nothing changes for existing rich text widgets or for projects that have overridden either component.

  Permalinks are stored as placeholders in a `richText` field, just as they are in a rich text widget. Widgets replace them with real URLs when they are rendered; a schema field has no render-time hook of its own, unless you are using `{% field %}` (or `Field` in JSX, or `AposField` in Astro). If you want a `richText` field but don't want to place it on the page in a WYSIWYG way, call `apos.modules['@apostrophecms/rich-text-widget'].renderRichText(req, html)` on the markup.

- Fields can now be edited in place from JSX templates and from external fronts such as Astro, not only from Nunjucks.

  JSX templates get a `Field` helper alongside `Area`, which is the `{% field %}` tag with the same `with` clause:

  ```jsx
  export default function ({ page }, { Field, Area }) {
    return (
      <article>
        <Field
          doc={page}
          name="headline"
          with={{ tag: "h1", className: "article__headline" }}
        />
        <Area area={page.main} />
      </article>
    );
  }
  ```

  `with` accepts either `className` or `class`, whichever you are used to. Either way the result is a `class` attribute.

  External fronts are sent what it takes to display a field and edit it, under `_wysiwygFields` on the document, widget, array item or object the field belongs to. `@apostrophecms/apostrophe-astro` renders that with its own `AposField` component.

  When using Astro, a non-area field must be explicitly declared as WYSIWYG. Do that by setting `wysiwyg: true` when declaring the field, or add it to the `wysiwygFields` array option of the relevant module, whichever is convenient. A name in `wysiwygFields` that is not in the schema throws at startup. Nunjucks and JSX need no such flag: they run inside Apostrophe and work everything out when the template reaches the field. An external front receives its data before its templates run, so it has to say in advance, and a page carries dozens of fields no template renders in place — every SEO field, every Open Graph field, every slug, on the page, its ancestors, its children and any pieces alongside them. On a demo site, annotating all of them added 70% to the response.

  A visitor who cannot edit a field is sent only what it takes to display it, so a page served to the public carries no editors to mount, no icons and no patch keys.

  A field rendered in place now names its definition with `data-field-id` instead of carrying a copy of it in `data-field`. Every doc type and widget type already ships its schema to the browser, so a page with fifty fields of one type no longer repeats that type's definition of them fifty times. The definition is looked up in that schema when the editor mounts; a field held back by `allowedSchema` is not there, so the value stays where it is, displayed and not editable, exactly as it is for a user who cannot edit it.

  Supporting change, useful on its own: `apos.schema.wysiwygFieldData(req, object, field, with)` returns everything needed to render a field in place and edit it. `renderWysiwygField` renders from it, and the external front annotation is built from it, so the two cannot drift apart.

- Added the `{% field %}` custom tag, which outputs one schema field of a document, widget, array item or object and lets the user edit it in place, right where it appears on the page:

  ```njk
  {% field data.page, 'headline' with { tag: 'h1', class: 'article__headline' } %}
  {% field data.page, 'body' %}
  {% for section in data.page.sections %}
    {% field section, 'caption' with { tag: 'h2' } %}
  {% endfor %}
  ```

  If the field is an area, `{% field %}` is exactly `{% area %}`: same markup, same editor, same `with` clause. Otherwise the field type must offer an on-page editor, which today means `richText` and `string`. Any other type throws an exception naming the field and its type, rather than displaying something the user cannot edit.

  A single line string is rendered inline and edited inline. `Name: {% field data.page, 'name' %}` keeps its place on the line when the editor arrives, in a box no wider than the text, rather than becoming a block of its own and pushing the rest of the line down. The tag is chosen by the field type, which knows what shape its value is: a `string` is a `span`, a `string` with `textarea: true` is a `div`, and so is rich text. Nothing is printed after the closing tag either, not even a newline, so a field can be followed immediately by a full stop.

  The editor asks the browser what the site's own CSS made of the tag rather than reading the tag name, so a `span` a stylesheet turned into a block is treated as one. A value too long for the room left on the line does begin on the next line, as any wide inline object does, since text cannot flow around the box you type in.

  Outside of edit mode nothing but the value is rendered, so the tag is safe to use on any page: rich text renders as it does in a widget, permalinks and all, and a string is escaped as text, with the line breaks of a `textarea: true` string preserved. In edit mode the editor is mounted in place, styled to inherit the page's own typography so that editing feels like typing on the page rather than filling in a form, and taking up no more room than the markup it replaced, so that nothing on the page moves when editing begins. A `string` field grows as you type; a single line string refuses line breaks and collapses pasted ones. The editors save exactly as an area on the page does, patching one field at a time through the context bar, and they emit `update:modelValue` and `changed` when a component uses them elsewhere. Read only fields, and fields of a document other than the one the page is about, are displayed but not editable, again just like an area.

  Coming near a field outlines it and raises the same breadcrumb trail a widget has, so the user can see what they are about to edit, and can find out that they can edit it at all. The trail is built the way a widget builds its own, by walking up the page, so a field of a widget is preceded by that widget and by whatever contains it, and clicking a crumb focuses that widget. It opens with an icon for the field type, which a field type sets with `wysiwygIcon` and an individual field can override with a `wysiwygIcon` property of its own.

  Exactly one trail is ever on screen. A field takes the trail from the widget it belongs to, since its own trail already names that widget, and the field being edited keeps the trail while the mouse passes over anything else, which is how widgets have always behaved among themselves.

  The `with` clause accepts `tag`, which overrides the tag the field type chose, plus `class` (or `className`, for those used to JSX; either way the result is a `class` attribute), `style`, `attrs`, and `edit: false` to render a field that is never editable in place. When the field is an area, `with` means what it means for `{% area %}`.

  Field types opt in with a `wysiwyg` property, and can customize the rest:

  - `wysiwyg: true` — this type can be edited in place.
  - `wysiwygComponent` — the editor component, `AposWysiwygInput` plus the capitalized type name by convention.
  - `wysiwygRender(req, field, value)` — the markup for the value; escaped text by default.
  - `wysiwygTag(field)` — the tag the value is rendered as when the template does not say, `div` by default. Given the field, so that one type can answer differently depending on how it is configured, as `string` does.
  - `wysiwygModifiers(field)` — extra `apos-wysiwyg-field--*` classes, so that one type can be styled differently depending on how it is configured.
  - `wysiwygIcon` — the icon that opens the breadcrumb trail, `pencil-icon` by default.

  A field of an array item or an object is patched by its own `@id.fieldName` key, so editing one caption of one item leaves the rest of the document alone, just as editing one field of a widget does.

  Supporting changes, useful on their own: `apos.area.renderAreaTag()` and `apos.schema.renderFieldTag()` carry out the work of the two tags, so either can be invoked directly, and the `with` clause is now parsed by one shared implementation. The breadcrumb trail is now defined once, as a set of SCSS mixins in `@apostrophecms/ui`, and included by both the widget trail and the field trail, so the two cannot drift apart. Which trail is on screen is decided in one place as well: the widget store answers with `labeled`, and a widget asks it rather than working the question out for itself, which is what keeps two trails from ever appearing at once. `AposRichTextEditor` accepts an `inline` prop, which drops the padding, the empty-state block, the inter-block spacing, the size containment and the widget `className` that the editor wears in a widget or a modal, none of which belong on a field the editor is standing in for.

- Adds in-context video widget empty state you can paste a video url into

### Changes

- Undo and redo on the page now reverse the edit itself, rather than replaying every edit made since the page was loaded and then rendering the whole page again.

  What that means while editing:

  - **The page stays where it is.** Only the widget or field that changed is updated, so nothing else on the page is torn down and rebuilt around you. Undo no longer flashes, and the scroll position no longer has to be pinned to stop the page jumping.
  - **Undo shows you what it did.** The change is scrolled into view if it is off screen, and briefly outlined. Until now there was nothing to go to: an undo could quietly change something you could not see.
  - **Each press is one small save.** Undo used to send the whole history — the page as it was when you started, plus every edit since, which could be hundreds of patches — and the server had to re-check the entire document each time, so undo got slower the longer you worked. Now it sends a single change, which takes the server's fast path for a single widget.
  - **Typing comes back a burst at a time**, and the same burst whether you undo inside a rich text editor or from the admin bar. It used to be taken back in arbitrary once-a-second slices when undone from outside the editor.
  - **Rich text history survives the page being rendered again.** Editing a piece, or anything else that refreshes the main content area, used to destroy every editor on the page and the typing history with it. The history now holds the editing steps rather than the editor, so it also survives deleting a widget and undoing that deletion — which used to lose everything you had typed in it.
  - **Undoing typing no longer throws away your redo.** A rich text editor kept a second history of its own, which could disagree with the page's: undoing typing in one widget wiped the redo of edits elsewhere, and undo appeared to do nothing at all once the editor's own history ran out.
  - **An undo can no longer be quietly undone by an autosave** that was still in flight. History changes go through the same queue as every other edit, in order, so an undo made while offline still reaches the server when the connection is back.
  - **The publish and discard controls tell the truth afterwards.** Undoing everything you did leaves nothing to publish and no draft to discard, where the admin bar used to go on offering both.
  - **The history is bounded**, so a long editing session no longer accumulates without limit.

  Two things are deliberately unchanged. A rich text editor in a modal keeps its own undo history, since there is no page history there to join. And code that reports edits the old way, with a bare patch, still works exactly as it did, undone by replaying the history and rendering the page again.

  For developers: `context-edited` accepts `{ patch, inverse, target }`, where `inverse` is the patch that takes the edit back and `target` describes what was edited (`widgetId`, `anchorId` or `patchKey`). A bare patch, as emitted until now, is still accepted.

- Logging is now fully structured. Every diagnostic Apostrophe emits - boot and cluster notices, fatal startup errors, deprecations, runtime error catches and long-running tasks, which report a start, periodic progress and a summary instead of a line per item - is a typed event rather than a raw `console` call. Program output such as task help, listings and reports is unchanged.

  - The new top-level `log` option configures logging for the whole process from its first line, with `format`, a custom `logger`, `messageAs` and `filter`. When present it is the entire configuration and the legacy `@apostrophecms/log` and `@apostrophecms/util` options are ignored, with a startup warning listing them.
  - `format` defaults to `auto`: colorized pretty output in development, one JSON object per line in production. `format: 'legacy'` pins the output shape of earlier releases. `APOS_LOG_FORMAT`, `APOS_FILTER_LOGS`, `NO_COLOR` and `FORCE_COLOR` set or override this per process.
  - The moment the site starts listening is the `apos-listening` event, drawn as a startup banner in development and kept by the default filter in production.
  - `require('apostrophe/logger')` is the same logger as a standalone factory, usable before or entirely without an `apos` object.
  - Libraries that have no `apos` object, including uploadfs, express-cache-on-demand and sanitize-html, receive a logger from Apostrophe and join the pipeline. What they receive is the console's own surface, `log` included, so a library never has to know an event type.
  - In a call to `apos.util.log` and friends, an object in final position is the event data whatever the number of arguments, so its keys are queryable fields instead of text inspected into the message. Previously only a call of exactly `(message, object)` was read that way.
  - The logger's severities are `debug`, `info`, `warn` and `error`, and its first argument is always an event type. There is deliberately no `log` method: calling one throws an error naming the four severities, rather than filing a console-style message as an event type.
  - For custom loggers, the message no longer carries the `'<module>: <event-type>'` prefix - read the `module` and `type` fields instead. `apos.util.warnDev` no longer prefixes a warning icon, since the renderer marks severity.
  - An event's `stack` is the error's own stack string, no longer an array of trimmed lines with the first one dropped. The human formats indent it below the entry, and it stays a single escaped string in structured mode.

- Errors passed to `next(err)` by Express middleware are logged as structured `request-error` events by `@apostrophecms/express` and answered with JSON for the API, the external front and any client not preferring HTML, and plain text for browser navigations, instead of Express's raw stack on stderr and its HTML error page.
- Notifications now expire at the database level, rather than lingering forever when nothing dismisses them and being re-sent on every admin page load. The lifetime is set by the new `expireAfter` option of the `@apostrophecms/notification` module, in seconds, defaulting to `86400` (one day); set it to `0` for the previous behavior. A one-time `notification-expire` migration clears the existing backlog. Also fixed `apos.notification.dismiss()` creating a stray database document when the notification it names is already gone.
- Reduced the size of the logged-in admin UI JavaScript bundle by roughly 200KB minified (about 90KB gzipped) with no change in behavior. Neither `lodash` nor `@paralleldrive/cuid2` is bundled into the admin UI any more; the few things the browser needed from them now come from small, dependency-free implementations in `apostrophe/lib/beneath.js`, which browser code imports explicitly.

  - lodash (previously ~165KB, in part duplicated) is gone. `lodash` is CommonJS and not tree-shakeable, so a single `import { isEqual } from 'lodash'` pulled the whole library in for one function. The handful of methods the admin UI uses (`isEqual`, `get`, `merge`, `isPlainObject`, `deburr`, `debounce`, `throttle`) are now in `beneath.js`, fuzz-tested against the real lodash.
  - `@paralleldrive/cuid2` (which drags in `@noble/hashes`, and under some dependency layouts `bignumber.js`) is gone from the bundle. `beneath.js` exports a `createId()` that produces the same 24-character id shape using the Web Crypto API, with uniform character distribution. Server-side id generation elsewhere (`apos.util.generateId`) still uses the real cuid2.
  - Because these are ordinary module imports rather than build-time aliases, the change applies to any bundler (Vite and webpack), and the source honestly shows where these functions come from. `beneath.js` is an ES module; the one universal file that also uses it on the server (`schema/lib/newInstance.js`) `require()`s it, so **Apostrophe now requires Node 22.12 or newer** (for `require(esm)`). The package's `engines` field has been updated accordingly.

- Fields rendered in place, by the `{% field %}` tag or for an external front such as Astro, now carry the editor only for the document the page is actually about — the piece of a show page, otherwise the page itself, which is the document the admin bar takes as its context. Everything else a page renders is there to be read and is edited on its own page: the fifty pieces of an index page, the home page and the ancestors and children behind the navigation, the global doc. Each of those was sent a document id, a patch key, a field id, the name of an editor component, its icon and a second copy of its own value, for an editor the browser then declined to mount, on every page, for every field. They are now emitted as the value in the tag and with the classes the field type asked for, and nothing else. A request that is about no page at all, as when the area editor asks for fresh markup for a single widget, rules out nothing.

### Fixes

- Fixes the order of relationship autocomplete suggestions, which were sorted by `relationshipSuggestionSort` (most recently updated first, by default) rather than by search quality. Without this, for instance, "About Us" was not the first result when typing "about." This is why the search quality signal is so important that it must preempt other sort criteria when autocomplete prompts are present, as it already does elsewhere. The relationship input now sends `relationshipSuggestionSort` only when listing suggestions for an empty input.
- Fixed the breadcrumb trail of a widget or of a field edited in place picking up the site's own list styling. The trail is an `<ol>` of `<li>` elements rendered inside the page, so a rule as ordinary as `.features li::before { content: '✓' }` put a checkmark on every crumb when the thing being edited was inside that list. Crumbs now refuse markers and generated content, while the site's own list items keep theirs.
- `retryUntilUnique` no longer retries an `_id` collision that `fixUniqueError` handlers cannot resolve.
- The rich text widget bubble menu now stays within its container (including the piece-editor modal body beside the right rail) and wraps toolbar controls onto additional rows when it would otherwise overflow, instead of being clipped.
- Fixed a field edited in place with the `{% field %}` tag leaving the browser's copy of the widget it belongs to out of date. The edit was patched to the document on the server and nothing else was told, so copying, cutting or duplicating that widget, or opening its editor, went on working from the value the page had been rendered with, and the user's typing was quietly undone. Every area editor holding the widget, at any depth, now hears about the edit and updates its own copy.
- `apos.migration.each` now closes its cursor when the iterator throws, instead of leaving it open (PRO-10051).
- Rich text permalinks are now substituted as quoted `href` attributes. `linkPermalinks` had been dropping both quotes since permalinks were introduced, emitting `<a href=/contact>` rather than `<a href="/contact">`. Browsers tolerate an unquoted attribute value, so the markup usually behaved, but a URL containing a space became two attributes. This affects rich text everywhere, both widgets and `richText` schema fields, since both share `linkPermalinks`.
- A relationship field with an array `withType` now fails at startup, instead of passing validation and throwing on every query that loads it.
- Starting in version 2.17.6, `sanitize-html` began escaping any markup preserved inside a disallowed iframe tag, which was a change
  in behavior due to an upstream change in `htmlparser2`. This fix ensures such "fallback markup" is preserved without escaping, but also
  fully sanitized according to the same rules as the original input. Thanks to [sumitjhacodes](https://github.com/sumitjhacodes) for
  the fix.
- Fixed the orphaned document-type boot warning hardcoding "mongodb collection" — it now says "collection" so the message doesn't misreport the database on SQLite (or other non-MongoDB) projects.
- The undo and redo keyboard shortcuts no longer seize `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` while a modal is open. In-context undo and redo apply to the page being edited, so triggering them from a dialog rolled back changes the editor could not see. The keystroke is now left to the browser in that situation, restoring native text undo inside the dialog, and page-level undo and redo continue to work as before when no modal is open.
- Fixed fields rendered by the `{% field %}` tag becoming permanently uneditable for the life of a page load, while every area on the same page stayed editable. A field is not editable in place when it belongs to a document other than the one being edited, which the browser decides by comparing the element's document id against the admin bar's context id. That comparison was made once, and the element was struck off the list of candidates before the comparison was made, so a pass that ran while the two legitimately disagreed — as they do briefly when the context bar restores the draft mode it remembers for the tab after the page has already rendered in the other mode — left the field inert until the next full navigation. A field judged to belong to another document now stays a candidate, so a later pass reconsiders it once the context has settled, in the same spirit as an area recomputing whether it is foreign rather than settling the question once.

### Security

- `apos.http.bigUploadMiddleware()` now requires a logged-in user by default, and the `aposBigUpload` protocol it implements has been hardened (CWE-400, CWE-306, CWE-770, GHSA-86wm-68pq-5jwq).

  The middleware accepted an optional `authorize` callback, but a route that did not supply one processed `start`, `chunk` and `end` requests from anyone. Since the protocol allocates server-side upload state and writes chunks to uploadfs before the route's own handler runs, any permission check made by the route was made too late. An unauthenticated request could create upload records, store chunk data and drive filesystem work on a site using such a route. Specifically:

  - The middleware now refuses any request without `req.user` unless the route supplies its own `authorize` callback. Authorization runs before the request body is parsed, so an unauthorized request no longer reaches multer or leaves a temporary file behind. A route that genuinely accepts anonymous big uploads may pass `authorize: false` to opt out, and is then responsible for its own protection against abuse. Only `false` opts out: any other non-function value now throws at startup, so a misspelled or undefined variable cannot quietly leave a route open.
  - The client-declared chunk count per file is now required to be a positive integer (or zero, for a zero-byte file) no greater than the new `bigUploadMaxChunks` option (default 10000, allowing a 40GB file at the client's 4MB chunk size), and the number of files may not exceed the new `bigUploadMaxFiles` option (default 10). The count drives a loop over uploadfs both when assembling a file and when cleaning it up; a declared count of `Number.MAX_SAFE_INTEGER` left cleanup running effectively forever, and because expired uploads are cleaned up at the start of every new one, one such record stalled every later upload on the site. Cleanup also bounds the chunk count and the number of files it reads back from an existing record, so a record written before this release cannot hang it.
  - When assembling an upload fails partway through `end`, the temporary files already assembled for it are now removed rather than left behind.
  - A failed `end` request no longer crashes the process. A request naming an upload id that does not exist sent its response and then passed `null` to the background cleanup routine, producing an unhandled rejection, which by default terminates Node. As a backstop, the middleware no longer returns a promise to Express, which ignores it; anything that rejects on the way to the route is now logged and answered with a 500.
  - The upload id sent to `chunk` and `end` is now laundered to a string. As an object it reached the MongoDB selector as a query operator, so `aposBigUpload[id][$ne]=` selected an arbitrary upload in progress rather than the caller's own (CWE-943). Uploads additionally record the user that started them and are only readable by that same user.
  - `start`, `chunk` and `end` now report a rejected request with its own status code (400 or 404) instead of a blanket 500, a 500 carries the underlying error and stack to the log rather than an empty event, and a refused request is logged without a stack.

  In `@apostrophecms/import-export`, the `importExportImport` routes of `@apostrophecms/import-export-page` and `@apostrophecms/import-export-piece-type` now authorize the chunked upload before it is processed (CWE-400, CWE-306, GHSA-86wm-68pq-5jwq).

  Both routes passed no `authorize` callback to `apos.http.bigUploadMiddleware()`, so an unauthenticated request could complete the `aposBigUpload` `start`, `chunk` and `end` steps — creating upload state, storing chunk data and assembling a temporary file — before `import()` reached its own `req.user` check and rejected the import. Each route now makes that same check up front, and unauthenticated requests are refused before any upload state exists.

  The middleware in `apostrophe` itself now requires a logged-in user by default and bounds the client-declared chunk count, so this module is protected even without the explicit callback; the callback keeps the routes safe when installed alongside an older `apostrophe`.

  Thanks to [Kai Zhi](https://github.com/kaizhi888) and [Bp0lr](https://github.com/bp0lr) for reporting the vulnerability, and to [Bp0lr](https://github.com/bp0lr) for contributing additional hardening.

- Hardened the single-use token that moves a logged-in session to a locale served from another hostname. The token was generated with a non-cryptographic ID generator, stayed valid for an hour, could be redeemed on any hostname, and could be redeemed more than once by simultaneous requests. It is now 256 bits from a cryptographically secure source, expires after 60 seconds, is accepted only on the hostname it was minted for, and is consumed atomically. The redirect that strips it from the URL is sent with `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. The session is adopted under a freshly generated session id, and an invalid token no longer wipes the visitor's existing session. `@apostrophecms/passport-bridge` now mints its cross-locale tokens through the same code (CWE-598, CWE-384, GHSA-hhvr-8m24-qqr3).

  In addition, the `@paralleldrive/cuid2` dependency has been updated to version 3, which draws on the platform's cryptographically secure random number generator rather than `Math.random`. This strengthens every identifier and token Apostrophe generates with it, including login bearer tokens and password reset tokens. The format of generated ids is unchanged.

  Thanks to [Anisetti Chaitanya Eshwar Prasad](https://github.com/chaitanyaeshwarprasad) for reporting the vulnerability.

- The rich text widget's CSV-to-table upload route accepted uploads from anyone, including logged-out visitors, and never removed the temporary file it staged on disk, whether the upload was rejected or accepted. Repeated requests could fill the system temporary directory. The route now requires the same permission as uploading attachments (checked before anything is written to disk), limits uploads to a single file of at most `csvTableMaxSize` bytes (a new rich text widget option, 10MB by default), and always removes the temporary file when the request completes (CWE-459, CWE-400, CWE-862, GHSA-qhcq-9pm2-c9w9).

  Thanks to [Bp0lr](https://github.com/bp0lr) for reporting the vulnerability.

- On the SQLite and PostgreSQL adapters, the in-memory helpers that apply projections and update operators to dotted field paths did not stop a path from walking into `Object.prototype` or other built-ins shared by the whole Node.js process. Since the `project` query builder of the REST API accepts field names from logged-in users with editing access, a single request could delete a built-in method such as `hasOwnProperty` and break the site for every user until restart. Field paths containing `__proto__`, `constructor` or `prototype` are now ignored, and the helpers only traverse properties a document actually has, never inherited ones. As defense in depth, the `project` query builder now also discards field names containing those segments. The default MongoDB adapter was not affected (CWE-1321, CWE-400, GHSA-j5rq-xfvr-p969).

  Thanks to [Daniel Coles](https://github.com/manus-pi) and [Jace](https://github.com/manus-use) for reporting the vulnerability.

- The `:_id/locales` REST route of piece types and pages did not apply the public API check used by the other read routes, and `apos.doc.getLocales()` did not apply document-level view permissions. As a result, a caller could learn which locales exist for documents they are not allowed to view, including draft locales of document types restricted by `viewRole` for logged-in users. The route now requires the same public API access as its sibling routes, and only the locale versions of a document that the current user is permitted to view are returned (CWE-862, CWE-200, GHSA-gqh3-7856-rjjg).

  Thanks to [Santosh Kumar Puppala](https://github.com/Santoshkumarpuppala) and [thota murari](https://github.com/thotamurari) for reporting the vulnerability.

- The `exist-in-locale` route of the `@apostrophecms/i18n` module only checked that the user was logged in. It then reported which of the requested documents existed in a given locale and mode, without checking whether the user was allowed to view them. A low-privilege user could therefore learn whether restricted documents, including drafts, existed in a given locale. The route now reports only documents the user is permitted to view. It rejects draft mode for users who cannot view drafts, and it rejects modes other than `draft` and `published` (CWE-862, CWE-200, GHSA-vmxh-77cw-65j7).

  Thanks to [thota murari](https://github.com/thotamurari) for reporting the vulnerability.

- The notification REST API's `PATCH` and `DELETE` routes and the `clear-event` route did not check who was asking, so anyone who knew a notification's `_id` could dismiss it, delete it or clear its event, even without logging in. These routes, the single-notification `GET` route and the server-side `dismiss` method now require a logged-in user and act only on that user's own notifications. A notification belonging to someone else is left alone, the same way a notification that no longer exists is (CWE-862, CWE-639, GHSA-vwwx-px9w-crrc). The practical risk was low: notification ids are randomly generated and are only ever sent to the notification's own recipient, and there is no known way for anyone else to obtain one.

  Thanks to [K Shanmukha Srinivasulu Royal](https://github.com/Chittu13) for reporting the vulnerability.

- Reordering a page among its siblings under the same parent now requires permission to create pages under that parent, just like moving a page to a new parent or inserting a page there. Previously that check only applied when a page moved to a different parent. As a result, a user who could edit one page nested under a restricted parent (for example a page type with `editRole: 'admin'`) could reorder it and so change the rank, and therefore the navigation order, of that parent's other children, which they had no permission to edit. Reordering within the archive is still allowed (CWE-862, GHSA-2jrp-qc93-h2j8).

  Thanks to [Daniel Coles](https://github.com/manus-pi) for reporting the vulnerability.

- The page REST API now enforces view permissions when fetching a single page, when fetching the full page tree (`all=1`) and when autocompleting page titles. Previously these requests skipped view permission checks, so users could read pages they were not allowed to view: with a `publicApiProjection` configured, anonymous visitors could see the projected fields of `loginRequired` pages, and logged-in contributors and editors could read pages whose type has a `viewRole` above their role. The page tree still includes pages the user can view but not edit. Fields restricted with `viewPermission` are now also removed from single-page responses, as they already are for pieces. In addition, a `viewRole` set on a page or piece type now applies to anonymous site visitors too, as was always intended; before this change it only restricted logged-in users, a bug that should not have been relied upon (CWE-285, CWE-862, GHSA-2j32-q6rx-h844).

  Thanks to [Anisetti Chaitanya Eshwar Prasad](https://github.com/chaitanyaeshwarprasad) for reporting the vulnerability.

- The browser-side `apos.http.parseQuery` helper, which the admin UI runs on the current page's query string, let parameter names containing `__proto__`, `constructor` or `prototype` segments modify `Object.prototype`. A crafted link could therefore alter the behavior of the admin UI for a logged-in user who opened it. Such parameters are now ignored, and the parser only descends into the result's own properties. The dot-path setter used to replay undo and redo in areas is hardened the same way (CWE-1321, CWE-79, GHSA-m2m5-rw3w-cwmj).

  Thanks to [LoGiCaL\_\_](https://github.com/Xx-LoGiCaL-xX) for reporting the vulnerability.

- Confirming the current password in `@apostrophecms/settings` subforms, including the password change form (`PATCH /api/v1/@apostrophecms/settings/password`), was not throttled, so someone holding an authenticated session but not the password could guess it without limit and then replace it. These confirmations are now throttled according to the `throttle` options of the `@apostrophecms/login` module, just like logging in. Attempts are counted per user in a separate namespace, so mistakes in the settings dialog never lock the user out of the login form, and simultaneous guesses are held to the same limit as sequential ones (CWE-307, GHSA-653j-g8j7-gh54).

  Thanks to [thota murari](https://github.com/thotamurari) for reporting the vulnerability.

- A doc type's `viewRole` option did not apply to the general public (logged-out visitors), only to logged-in users below the required role. As a result, the public could load `@apostrophecms/user` docs, which have `viewRole: 'admin'`, through a relationship, e.g. via a piece type's REST API `publicApiProjection` or a template. `viewRole` was always intended to apply to the public as well, and this was a bug that should not have been relied upon. The public, and any user without a recognized role, now rank below `guest`, so `viewRole` (as well as `editRole` and `publishRole`) restricts them as intended. **This may change what your site displays:** if your templates or public APIs show users reached through a relationship (for instance as the author of an article), those users will no longer be loaded for logged-out visitors. Use a separate piece type, such as an "author" type, to represent people publicly (CWE-863, GHSA-xf6w-q65w-4f2w).

## 4.32.2 (2026-08-27)

### Fixes

- Fixed a bug that caused "soft redirects" issued for changed page or piece URLs to generate a 500 error in Astro projects.

## 4.32.1 (2026-08-13)

### Changes

- Schema field `_id` properties are now derived from the position of the field in the schema tree, such as `doc.article.pets.petName`, rather than hashed from the field definition. Ids hashed from the definition changed whenever an unrelated property such as a label was edited, so two processes running slightly different code, as during a rolling deploy, did not agree on them and a field id already held by the browser could be rejected as invalid. Position-based ids only change when a field is renamed or moved, and are readable when debugging.

  `apos.schema.register` now requires a fourth `parentPath` argument and throws if it is missing. If you have overridden a method that calls `apos.schema.register` you must pass it through; the error message includes guidance.

  The `scopedArrayName` and `scopedObjectName` properties are unchanged, keeping their existing form and continuing to honor the `arrayName` and `objectName` options, because they are stored in the database on every array item and object. No migration is required.

### Fixes

- Fixed `piecesFilters` navigation (with `static: true`) reverting to the unfiltered index when logged in and an editor had clicked Edit at least once. It now recognizes filter path segments appended to the context doc's URL and preserves both the browser URL and the correctly filtered content on refresh.
- The performance of patches to deeply nested properties on the page has been optimized. As a result, each edit to a widget "in context" on the page does not require the same amount of time necessary to save the entire page via the page settings dialog. We consider this a bug fix rather than a feature because the issue was acute enough to prevent effective editing in some cases.
- The `email` schema field now validates and stores the laundered value, so surrounding whitespace is trimmed rather than causing a valid address to be rejected as invalid. Non-string input (for example a number sent through the REST API) is now coerced by the launder step instead of throwing an uncaught error. Thanks to [spokodev](https://github.com/spokodev) for the fix.
- Fixed a 500 error when logging in on a session that had just been invalidated by a password change or by a disabled account. Such sessions are now regenerated rather than destroyed, so the request keeps a usable session and the invalidated one is removed from the store before the response is sent.
- Fixed incorrect sizing and spacing across the admin UI in webpack builds. A byte order mark preserved by PostCSS 8.5.24 invalidated the stylesheet rule setting `box-sizing` for `.apos-` elements. Sass is now compiled with `charset: false` in webpack builds, so the marker is never emitted. Vite builds were unaffected.
- Widget preview renderings are now properly debounced in cases where the server does not return the first preview before the timeout to generate a second preview arrives. Apostrophe will always wait for a previous render before attempting a new one based on the latest data available. This greatly mitigates the performance impact on the server if a widget is particularly slow and expensive to preview.

### Security

- Completed the fix for server-side prototype pollution via dot-notation paths (CWE-1321, GHSA-vmg4-6gfg-83qx). `apos.util.set()` and `apos.util.get()` refused the `__proto__`, `constructor` and `prototype` segments, but followed every other property inherited from `Object.prototype` and `Array.prototype`. An authenticated editor could send a single PATCH REST API request with a body of `{ "toString.call": "x" }` to reach the shared `Object.prototype.toString` function and shadow its `call` method, breaking every later `Object.prototype.toString.call()` in the process, including those inside the MongoDB driver: one request took the site down until it was restarted. Both methods now traverse own properties only, which confines a dot path to the request body and the document being patched. All users should update. Thanks to Fabian Bräunlein of [Positive Security](https://positive.security/) for reporting the vulnerability.

## 4.32.0 (2026-07-10)

### Adds

- Added support for modules to declare _literal content_ routes - URLs that serve non-page files such as `robots.txt`, `sitemap.xml`, or `llms.txt` rather than rendered pages. External front-end integrations (such as the Astro integration) can now read these routes and serve such files correctly instead of attempting to render them as pages. Custom modules can contribute their own routes by handling the new `@apostrophecms/url:getLiteralContentRoutes` event.

### Changes

- The server-side HTTP client (`apos.http`) now uses Node's built-in `fetch` instead of `node-fetch`.

  `node-fetch` is no longer maintained, and Node's built-in `fetch` is its standard, actively maintained successor, available in every Node.js version Apostrophe supports - so this is the right time to adopt it. We do not consider this a breaking change: common `apos.http.*` usage is unchanged, and we deliberately preserved compatibility where it mattered - `form-data` request bodies, cookie jars, the `timeout` option (now backed by an `AbortSignal`), and absolute redirect `Location` headers all behave as before.

  Most code that calls `apos.http.get()`, `apos.http.post()`, etc. needs no changes. A few things to be aware of if you use advanced options or read raw responses:

  - The `agent` option is no longer supported (the built-in `fetch` has no equivalent). Pass an undici `dispatcher` instead; `apos.http` throws if `agent` is given.
  - A `Host` request header can no longer be set (it is disallowed by the fetch standard and is silently ignored).
  - `originalResponse: true` now resolves with the built-in `fetch` `Response`. Its `body` is a web `ReadableStream` (use `require('node:stream').Readable.fromWeb()` to read it as a Node stream), and node-fetch-only helpers such as `.buffer()` are no longer available.
  - Requests that send a conditional header (`If-None-Match` / `If-Modified-Since`) now also send `Cache-Control: no-cache`, as required by the fetch standard. An endpoint that returns `304 Not Modified` based on those headers may return `200` to such a request.

  New capabilities:

  - The `timeout` option (in milliseconds) and the standard `signal` (`AbortSignal`) and undici `dispatcher` options are supported.
  - A request `body` may be a native `FormData`, in addition to a `form-data` package instance.

- Bumped `glob` to `^13` (core) and `rimraf` to `^6` (uploadfs) to clear the deprecated `glob@10` warning shown on every install. The old `glob@10` arrived both directly from core and transitively through `uploadfs` → `rimraf@5`; both now resolve to the current, supported `glob@13` (`rimraf@6` depends on `glob@13` as well). No API or behavior changes.

### Fixes

- Fixed the tag popover in the media library (used to apply tags to images in bulk) so it loads all image tags instead of only the first 50. Tags beyond the first 50 can now be found and applied, and creating a tag whose name already exists no longer produces a duplicate.
- The lock file dependency check that forces a full rebuild now runs once per process. Watcher-triggered rebuilds stay scoped to the detected changes instead of rebuilding everything on every file change when the lock file changed or is absent. This bug was in effect only for projects missing a lock file in their `npmRoot` (e.g. npm monorepos).
- Fixed the admin UI sometimes serving a stale build after dependencies changed (for example after `npm install` or `npm update`). Apostrophe now detects dependency changes from the content of the lock file rather than its modified time, which could be misleading after a fresh checkout or a restored CI/Docker build cache.

  For external build module authors: lock file change detection now happens in the core and is passed to the build module via the `lockChanged` build option. The `apos.asset.getSystemLastChangeMs()` helper is deprecated and the build manifest no longer includes a `ts` timestamp.

- Fixed pressing Backspace right after typing `/` in a rich text widget deleting the entire widget. Backspace now removes the slash and closes the insert menu. Global command menu shortcuts also no longer fire for key events already handled and prevented by other UI components.
- Fix invalid HTML output for <col> elements in sanitize-html (treat void elements correctly)
- Fixed a layout issue where `dateAndTime` schema fields could overflow and trigger horizontal scrolling in narrow containers.
- fromRichText adds metatype to new widget
- Fixed the widget copy shortcut (Ctrl+C / Cmd+C) hijacking native text copy in edit mode. With an active text selection, the cut, copy and remove (Backspace) widget shortcuts now defer to the browser. Pasting a widget with Ctrl+V / Cmd+V now checks that the widget copy is still the most recent thing in the system clipboard, so text copied elsewhere in the meantime is no longer shadowed by a stale widget paste. The widget clipboard storage remains backward compatible with entries written by previous releases.
- Batch jobs now reliably record their total item count, so completion notifications no longer occasionally report a null total.

### Security

- Completed the fix for CVE-2026-39857 (GHSA-xmpp-f9v3-r7qh). The `.choices()` / `.counts()` query builders (`?choices=` / `?counts=` on the public REST API) guarded against leaking distinct values of fields excluded from `publicApiProjection` by resolving the schema field with an exact-name match. A relationship field registers extra query builders whose names differ from the field name — the "slug" alias builders that drop the leading underscore (`author` / `authorAnd` for a field named `_author`) and the `_authorAnd` operation builder — so those aliases were not gated and could still be used by an unauthenticated caller to extract the relationship's distinct choices (the referenced, publicly visible related documents by title/slug, plus per-value counts via `?counts=`) for a relationship an operator intentionally excluded from `publicApiProjection`. Relationship alias builders are now resolved back to their underlying schema field (matching the field name or its `idsStorage`) before the `publicApiProjection` and `viewPermission` checks are applied, so the alias names are gated exactly like the field itself. Thanks to Ta Duc Thien ([thientd](https://github.com/thientd)) for reporting this issue.
- Restored destination-parent authorization in the page `move()` operation (GHSA-wr5r-wqp2-x4fh). A regression had gated the destination "create" permission check on the source page being restored out of the archive, which silently disabled that check for every ordinary move. As a result a low-privileged but content-editing user (for example an editor) who could edit at least one page could relocate that page under a parent of a restricted page type they have no create/edit rights over (such as one declaring a higher `editRole`/`publishRole`), and in doing so trigger an unchecked re-ranking of the restricted parent's existing children. A cross-parent move into a non-archive destination now again requires "create" permission on the destination, with the archive-restore path handled as an explicit exception. Thanks to 5ud0 / Tarmo Technologies for reporting the issue.
- Bumped the `nodemailer` dependency from 8.x to 9.x to pick up the fix for GHSA-p6gq-j5cr-w38f, where a message's `raw` option could bypass nodemailer's `disableFileAccess`/`disableUrlAccess` controls and enable arbitrary file reads or SSRF. The real-world risk to Apostrophe is low: core only sends mail from trusted server-side code (such as password-reset emails), never sets those controls, and gives site visitors no way to control a message's `raw` field. nodemailer 9 is a security-only major release with one behavior change worth noting for projects: outbound HTTPS used to fetch remote content (remote-URL attachments, OAuth2 token endpoints, HTTP/HTTPS proxies) now validates TLS certificates by default — if you depend on self-signed or otherwise invalid certificates, opt out per request with `tls.rejectUnauthorized: false`. As a precaution, make sure your own project code never forwards untrusted input into the `raw` field of a module's `email()` call.

## 4.31.0 (2026-06-10)

### Adds

- Added support for `draggable: false` on non-inline `array` schema fields. Previously this option was only respected when `inline: true`. When set on a standard (modal-based) array field, drag-and-drop reordering and keyboard reordering are now disabled in the array editor's slat list.
- Introduced support for postgres://, sqlite://, and multipostgres:// database URIs in addition to mongodb://. The new db-connect API supports all of the database operations currently used in our own core, pro and multisite modules. For more information see the documentation.
- JSX support for templates within ApostropheCMS. JSX is now co-equal with Nunjucks, with a gradual migration strategy. Anyone who is familiar with React will be very comfortable writing JSX templates, which also offer a superior debugging experience, and templates can be migrated gradually. JSX is a great option for those who don't wish to create parallel Astro and ApostropheCMS projects, but still prefer a modern syntax. For more information, see the new [JSX templates guide](https://apostrophecms.com/docs/guide/jsx-templates.html).
- The session secret and the uploadfs `disabledFileKey` can now be supplied via the `APOS_SESSION_SECRET` and `APOS_UPLOADFS_DISABLED_FILE_KEY` environment variables. As with other Apostrophe environment variables, these take precedence over the corresponding `app.js` configuration.

### Fixes

- Fixed an issue where using the Tab key to navigate within modals could incorrectly jump focus to a wrong element instead of the next input field.
  Fixed Tab navigation escaping out of modals when the form contained hidden sections or elements that became disabled after editing.
- Fixed adding or removing an area field from a schema breaking existing documents on an external front such as Astro.
- For Astro: `AposArea` now renders only schema-backed areas. A missing area no longer throws, and an area orphaned by removing its field from the schema (while its content remains in the document) renders nothing instead of breaking sibling areas in edit mode. Logged-in editors get a diagnostic message in place of an orphaned area; anonymous visitors see nothing.
- Editable documents sent to an external front (Asgtro) now materialize empty area objects for schema area fields added after the document was created, so they can be edited in context.
- `apos.util.getManagerOf` accepts a `{ log }` option to suppress its error log when probing objects that may not have a manager.
- Fix more admin UI a11y issues.
- Selecting an item in a relationship "browse" dialog no longer scrolls the title and Cancel/Select buttons out of view when the item is far down the list.
- Sites with a custom filterByIndexPage method no longer experience failures in the sitemap module and potential creeping CPU performance penalties. A regression introduced with our static site support, but not specific to static sites.

### Security

- Server-side prototype pollution (CWE-1321) via dot-notation paths. `apos.util.set()` and `apos.util.get()` now refuse to traverse `__proto__`, `constructor` and `prototype` path segments. Previously an authenticated editor could send a PATCH REST API request whose patch operators (for example `$pullAll` with a key of `__proto__.publicApiProjection`) wrote to `Object.prototype`. A polluted `publicApiProjection` defeated the `publicApiCheck()` authorization gate on piece-type REST endpoints for subsequent unauthenticated requests, for the lifetime of the Node.js process. All users should update. Thanks to [tonghuaroot](https://github.com/tonghuaroot), [H3xV0rT3x](https://github.com/H3xV0rT3x), and [5h1kh4r](https://github.com/5h1kh4r) for reporting the vulnerability.
- When `@apostrophecms/file` pretty URLs are enabled (`prettyUrls: true`), the upstream request used to serve the file is no longer built from the incoming `Host` header. The self-request is now resolved against the site's configured `baseUrl` (via `req.baseUrl`), falling back to the request host only when no `baseUrl` is configured. This closes a server-side request forgery (SSRF) vector in which the `Host` header could steer the proxied fetch at another host. The real-world risk was low: the path is constrained to an existing attachment's `/uploads/attachments/<cuid>-<slug>.<ext>`, and cuids are unique and immutable, so any reachable content was already public via the front door. Thanks to [EchoSkorJjj](https://github.com/EchoSkorJjj) for reporting the issue.

## 4.30.0

### Adds

- Layout widget gap is now controllable through the styles system, both site-wide via a global `layoutGap` preset and per widget via a `gap` styles field. A new `className` option allows additional CSS classes to be added to the widget grid container.

### Fixes

- Fixed layout widget not regaining full focus when switching back to Edit content mode.
- Fixed illegal HTML `id` attribute values generated by the admin UI.
- Fixed orderable table array items dragging the entire floating window.
- Fixed keyboard shortcuts for widget operations (copy, cut, paste, duplicate, remove) blocking the browser's native clipboard behavior when no widget was focused. Previously, selecting and copying text while logged in was intercepted unconditionally by the admin UI.
- Removed duplicate `<meta charset>` tag from `outerLayoutBase.html` and standardized charset to `utf-8`.
- Updated `apostrophe` and `oembetter` to remove oembed services that no longer support public access, eliminating them as a potential future XSS vector. New `minimumAllowlist` and `minimumEndpoints` options on `@apostrophecms/oembed` allow developers to prune the list further.

### Security

- **Password reset base URL requirement:** The password reset feature now refuses to operate unless `baseUrl` or `APOS_BASE_URL` is set, preventing a vulnerability where ApostropheCMS could be convinced to send emails with links to attacker-controlled sites. Only affects projects with `passwordReset: true` on the login module. Thanks to [SPIDY](https://github.com/Mujahidkhan525) for reporting.
- **XSS via full name field:** A malicious full name containing HTML was executed in the page title tooltip in the admin bar, posing an XSS risk to other users. All multi-user projects should update promptly. Thanks to [Muhammad Uwais](https://github.com/MuhammadUwais) for reporting.
- **XSS via image widget link URL:** Users with editing privileges could trigger arbitrary JavaScript via a `javascript:` URL in the image widget's link URL field. A migration is included to strip any such URLs already in the database. Thanks to [Muhammad Uwais](https://github.com/MuhammadUwais) for reporting.
- **SSRF via rich text HTML import:** The rich text widget's HTML import feature no longer fetches images from arbitrary hosts, which could be used to probe internal networks or exfiltrate internal images. Configure `imageImportAllowedHostnames` on `@apostrophecms/rich-text-widget` to opt in. Thanks to [Yiğit Şengezer](https://github.com/yigitsengezer) and [Sainithin0309](https://github.com/Sainithin0309) for reporting.
- **the xmp tag could be used to pass forbidden markup through sanitize-html**, even when xmp itself. This was fixed in `sanitize-html` and the dependency was bumped. Thanks to [Vincenzo Turturro](https://github.com/sushi-gif) for reporting the vulnerability.
- **the `linkHref` field of image widgets was an XSS vulnerability** because it did not use the `url` field type. This means that a user with editing privileges could potentially carry out XSS. In addition, we have updated the `launder` module to sanitize URLs more robustly for the `url` field type, and bumped that dependency. Also, a database migration is included to clean any XSS attacks that could be present in existing links. Thanks to [Muhammad Uwais](https://github.com/MuhammadUwais) for reporting the issue.

### Accessibility

- Corrected ARIA semantics on the top admin navigation bar.
- Improved the document context title (admin bar middle group) and the underlying `AposContextMenu` machinery.
- Improved the locale switcher (`AposLocalePicker`).
- The Recently Edited Documents tray icon now exposes its action via `aria-label`.
- Fixed `.apos-sr-only` so screen-reader-only content is correctly exposed to the accessibility tree.
- Icon-only context-utility buttons in the admin bar tray (e.g. the global settings cog) now expose their action via `aria-label`.

## 4.29.0 (2026-04-15)

### Adds

- Added support for pretty URL file attachments in the static build metadata pipeline. When `@apostrophecms/file` has `options.prettyUrls` enabled, the `getAllUrlMetadata` API now annotates affected attachments properly. The backend streaming proxy route was also fixed to correctly resolve relative uploadfs URLs during static builds.
- Introduced Recently Edited manager as Admin Bar action, next to the existing Submitted Drafts. Allows modules to contribute filter choices.
- Fix batch operations executed in a modal in a different locale causing wrong browser URL rewrite
- Add background preset to the Styles Editor, supporting image, color, and gradient background CSS generation.

### Fixes

- Fix a focus trap bug where in the context menu focus would jump back to the first element when reaching the last one.
- Bug fix: the "pretty URLs" feature of `@apostrophecms/file` is now compatible with locale prefixes.
- Removed misleading return from `pruneDataForExternalFront`, a method intended to be overridden to modify data "in place" before it is sent to Astro or a similar frontend.
- Fix layout column breadcrumb operations leaking in layout edit mode.
- Fix edge case where widgets having styles and fields at the same time would show "Ungrouped" tab. Add `hideSingleTab` option that can be enabled in any widget to hide tabs from the widget editor when there is only one tab containing fields. This option can also be enabled globally in `@apostrophecms/widget-type` options.
- Add background preset, supporting image, color and gradient background CSS generation.

### Changes

- Combine Styles and Column configuration in a single Styles Editor experience.
- Use shorter placeholder text for relationship inputs in small/micro contexts.

### Security

- Fix an XSS vulnerability allowing arbitrary markup to be inserted via the "SEO Title" or "Meta Description" fields provided by the `@apostrophecms/seo` module. The fix requires upgrading BOTH `apostrophe` and `@apostrophecms/seo`. A new mechanism for safely emitting JSON nodes has been introduced to make this type of vulnerability unlikely in the future. Thanks to [K Shanmukha Srinivasulu Royal](https://github.com/Chittu13) for reporting the vulnerability.
- Fixed a security hole in the `.choices()` and `.counts()` query builders: formerly, these query builders could be used by the public to exfiltrate schema fields not included in the `publicApiProjection`, or fields locked down with a `viewPermission` property. Thanks to [offset](https://github.com/offset) for reporting this issue, which was not made public prior to the release of the fix.
- Fixed an XSS vulnerability in color fields, which formerly accepted `-` followed by anything, including `</style>`, which could be used to inject other markup. Thanks to [restriction](https://github.com/restriction) for reporting the issue and proposing the fix.
- Resolved a `publicApiProjection` bypass vulnerability for piece types. Thanks to [restriction](https://github.com/restriction) for reporting the issue and proposing the fix.
- Ensured a minimum 2-second delay in the password reset flow to avoid disclosing whether the email or username was valid or not. Thanks to [restriction](https://github.com/restriction) for reporting the issue and proposing the fix.

## 4.28.0 (2026-03-19)

### Adds

- Adds support for static URLs and static external frontend builds.
- Adds widget graph store, accessible in Admin UI.
- Support for the new `prettyUrls: true` option for @apostrophecms/file, which enables "pretty URLs" for PDFs and other items in the file library, in exchange for a small performance impact. Edit the slug field to adjust the pretty URL

### Fixes

- Fix a bug when rich text link open in new tab checkbox can't be cleared
- Ensures the `getOne` API can correctly retrieve documents that are not localized. Thanks to [Eduardo Correal](https://github.com/ecb34).
- Clicking a choice should dismiss the relationship suggestions dropdown. This regression was caused by part of the patch in release 4.27.1.
- lint on main
- Adds inner wrapper to area widget that creates a separate z-index context for the user, fixing widget/apostrophe UI conflicts
- Fixes a bug where Layout's mode erroneously switches state
- Fixes a bug where Layouts synthetic column styles were not reaching their children
- Fixes styles being sanitized as html (breaks quotes) and resolves duplicate styles on the page.
- Fix subtle bug in AposPermissionGrid that caused unrelated clicks to be "swallowed" due to a race condition at low network speeds
- Fixes two conditions where slow internet speed could cause input to lose focus before a selection can be registered.

### Changes

- Improve re-rendering UX while keeping the performance optimization
- raise the user's widget z-index context only when focused
- Hide add content buttons on rich text editing, like widget controls
- Refine in-context focus states for calmer UX
- Simplifies some in-context UI rendering checks
- Updated dependencies

### Security

- This previously undisclosed security vulnerability allowed users who had compromised a password to perform actions in the CMS without 2FA. For sites not using 2FA (e.g. our @apostrophecms/login-totp module), this changes nothing. But for those using our TOTP module or similar, upgrading to this release is urgent. Thanks to 0xkakashi for reporting the issue and recommending a fix.

## 4.27.1 (2026-03-03)

### Fixes

- Fixes two conditions where slow internet speed could cause relationship field inputs to lose focus before a selection can be registered.
- Fixes a subtle bug in AposPermissionGrid that caused unrelated clicks to be "swallowed" due to a race condition at low network speeds.

## 4.27.0 (2026-02-18)

### Adds

- Relax the image and attachment related Nunjucks helpers, they should never throw.
- Adds the `intlMapping` option to locale configuration to map custom locale codes to standard ones for `Intl` usage. This property is available in `apos.i18n.locales` for project-level code.
- In `@apostrophecms/i18n` add `direction` property to locale configuration to support RTL languages (e.g., `he`, `ar`), `slugDirection` option to control default direction of slug fields. Add `direction` property in the schema field definitions to override and validate text direction (supports `ltr` and `rtl`) of input fields. Note that the admin UI layout and labels overall are still LTR only for now, but these changes accommodate editing RTL locale content within that. For best results the feature should be combined with `adminLocales` and `defaultAdminLocale` module options, e.g. the admin UI itself should remain in English or another LTR language for now.
- Add new `showBreakpointsHelp` option (default `true`). If set to `false`, the "Show tablet/mobile" fields help text will be removed from the UI.
- Adds windowed view to widget editor
- Added support for translation interpolation for schema fields in the UI via `labelInterpolation` and `helpInterpolation` schema properties.
- Updates Global Styles Editor window title
- Updated dependencies [bbf3359]
  - sanitize-html@2.17.1

### Fixes

- Fix hardcoded help text in Layout Column fields. Rename the existing `breakpoints` option to `labelBreakpoints` for clarity. The old option is deprecated but still supported for BC reasons.
- Fix a bug where rich text images and permalinks are not properly rendered in public external front (e.g. Astro) views.
- Fixed a regression introduced in 4.26.0 that could cause some areas on the page not to be editable outside of the page or piece settings dialog.

## 4.27.0-alpha.2

### Changes

- Removes commit resolution markers that were left behind in the 4.27.0-alpha.1 release

## 4.26.1

### Fixes

- No changes relative to 4.26.0. Published to reset the `latest` tag in `npm`, which inadvertently pointed to an alpha release for a brief period of time.

## 4.27.0-alpha.1

### Adds

- In `@apostrophecms/i18n` add `direction` property to locale configuration to support RTL languages (e.g., `he`, `ar`), `slugDirection` option to control default direction of slug fields. Add `direction` property in the schema field definitions to override and validate text direction (supports `ltr` and `rtl`) of input fields. Note that the admin UI layout and labels overall are still LTR only for now, but these changes accommodate editing RTL locale content within that. For best results the feature should be combined with `adminLocales` and `defaultAdminLocale` module options, e.g. the admin UI itself should remain in English or another LTR language for now.

## 4.26.1-alpha.1

### Fixes

- Fix a bug where rich text images and permalinks are not properly rendered in public external front (e.g. Astro) views.

## 4.26.0

### Adds

- Add new Global Styles and Widget Styles features
- Explicitly specify `meta encoding="utf-8"` to ensure browser auto-detection does not inadvertently cause problems in a very small percentage of cases. Note that utf-8 is the only official encoding supported for html5.
- Adds field unit to box input UI if provided
- When editing a relationship it is now much easier to create and select new content for that purpose. A "New" button is directly exposed in the manager, a newly created document is automatically selected for the relationship, and several relevant bugs were fixed.
- Rich text table styles are now available in the public build and can be overridden by project level `modules/@apostrophecms/ui/ui/src/index.scss` file

### Changes

- Fix box field type to generate valid css properties
- set layout columns to min-width 0 to prevent automatic overflowing
- if no class provided for a rt style set it to null to ensure removal
- Updated dependencies

## 4.25.0

### Adds

- If you want production sourcemaps to be created but not actually uploaded for the public, you can combine `productionSourceMaps: true` with the new `productionSourceMapsDir` option to specify an alternate location where the `@apostrophecms/asset:build` task should place them. By using this option, you take responsibility for delivering the sourcemaps to their final home. Creating and/or erasing the folder between builds is also up to you. Most people will not need this option.
- Adds support for context utility admin bar items to display a label and omit an icon

### Fixes

- Fixes an issue where the frontend was caching stale choices for `select`, `radio` and `checkboxes` fields that were saved but no longer valid (i.e removed from the schema).
- When we reach the max in a widget area, the `Add Content` button is now disabled.
- Fix `getManagerOf` to log an error and return `undefined` instead of throwing for unsupported metaTypes

### Changes

- Bumped dependency on `express-cache-on-demand` to guarantee installation of recent fixes for edge cases that could share a response between two locales of a single-site project, report errors without a process restart, and correctly handle `res.send('')` with an empty string.
- Restores relative import paths inside Vite-generated entrypoints on \*nix builds so dev server HMR works again, while keeping the Windows-specific absolute path workaround.
- The `productionSourceMaps` option is now fully supported in both Vite and Webpack. Previously this feature did not work fully in Vite, and was not supported with Webpack. Enabling this feature completes the task of making sourcemaps fully available in the browser in production.
- Relationship input's autocomplete list now positioned with floating-ui

## 4.24.1 (2025-12-04)

### Fixes

- Fixes soft-redirect module to decode the URL path before matching historic URLs, ensuring proper matching of accents, Cyrillic, and other non-ASCII characters in old URLs. While this was not a new issue, the fix is of new importance now that a migration path to eliminate accent marks in existing slugs has been introduced in version 4.24.0.

### Adds

- Adds a new `isAdmin` method to the `permission` module.

## 4.24.0 (2025-11-25)

### Adds

- Adds `stripUrlAccents` option in `@apostrophecms/i18n` module to globally control whether accents are stripped from URLs. When set to `true`, all URLs (slugs) will have accents from Latin characters removed on document creation and updates. No existing documents are modified automatically; this only affects new or updated documents. A new task `node app @apostrophecms/i18n:strip-slug-accents` is provided to update existing document slugs in the database when needed.
- Add `@apostrophecms/migration:add-missing-schema-fields` task. This task does not run database migrations.
- Translation strings added for the layout- and layout-column-widgets.
- Adds `@apostrophecms/doc:get-apos-doc-id` and `@apostrophecms/doc:set-apos-doc-id` tasks.
- New `box` schema field type
- When switching locale from the doc editor, ask if the user wants to localize the current document in the target locale or want to start a blank document.
- Adds batch failure notifications.
- Introduced a new `longPolling: false` option for the `@apostrophecms/notification` module. This eliminates long-pending requests when logged in, but also slows down the delivery of notifications. The behavior can be tuned further via the `pollingInterval` option, which defaults to `5000` milliseconds.
- Add support for `def` in area fields - array of widget names to use as defaults when the area is created.

### Changes

- `@apostrophecms/migration:requirements` handler now runs the migration requirements like `insertIfMissing`, `implementParkAllInDefaultLocale`, `replicate` and `implementParkAllInOtherLocales`.
- Bump nodemailer to v7.x.
- Improves client error log when unable to render a widget.
- Rich text `styles` are once again available to insert menu items, such as our optional `@apostrophecms/ai-helper` module.

### Fixes

- Specify the content type when calling back to Astro with JSON to render an area. This is required starting in Astro 4.9.0 and up, otherwise the request is blocked by CSRF protection.
- Improved support for Node.js on "plain vanilla" Windows, e.g. without WSL. We suggest working with NVM for Windows and Git Bash.
- Fixes `AposBreadcrumbSwitch` tooltip prop that is supposed to be an object, not a string. Object returned from the shared method `getOperationTooltip`.
- Empty text nodes are output properly without a warning.
- Uses `modalData.locale` in `AposI18nLocalize` component. Fixes watcher on `relatedDocTypes` not being properly triggered (uses data and methods for more control instead).
- Layout area fix when no columns are present.

## 4.23.0 (2025-10-30)

### Adds

- Add locale picker in the page and piece manager modals.
- Support for the `render-areas` query parameter in the REST API when using Astro as an external frontend, provided the Astro project has the corresponding route. This allows section template library previews to work in Astro projects. For ease of migration, if Astro cannot satisfy the request, ApostropheCMS will also attempt to render the widget natively.
- Made `self.apos.externalFrontKey` available, simplifying API calls back to Astro.
- Layout widget for dynamic grid layouts.
- `widgetOperations` support for `placement: 'breadcrumb'` to add operations to the breadcrumb menu of widgets. Extend the widget operations configuration to support various features when in the breadcrumb menu.
- Area template (Nunjucks) support for `aposStyle`, `aposClassName`, `aposParentOptions` and `aposAttrs` contextual named variables (`with {}` syntax).
- New login option `caseInsensitive` to force login usernames and emails to be case insensitive. New task `login-case-insensitive` updating all login names / email to lowercase, used by a new migration when switching to `caseInsensitive`.
- Adds `disableIfProps` and `disableTooltip` to widget operations and breadcrumb operations.

### Changes

- Enable `/api/v1/@apostrophecms/login/logout` and `/api/v1/@apostrophecms/login/whoami` routes when `localLogin` is `false`.
- Refactored complex logic regarding data updates in `AposSchema`.
- Cleaned up `annotateAreaForExternalFront` logic and added context so developers understand the reason if it fails due to a widget type with no matching module in the project.
- Color fields now display their preset color swatches in the field UI rather than just the color picker popup
- Moves widget operations to backend with new `action` and `nativeAction` properties.
- Moves `mode` from breakpoint preview to it's own store (to be used by layout).

### Fixes

- The `render-areas` query parameter now works correctly with areas nested in array items.
- Fix min size calculation for image widgets configured with an aspect ratio.
- Added missing `await` in helper library function for the asset module, ensuring JS assets build reliably.
- Autodetection of bundles, and automatic activation of "improvements" shipped in those bundles, now works correctly when the bundle is delivered in ES module format rather than commonjs format.

## 4.22.0 (2025-10-01)

### Adds

- Custom operations registered with `addCreateWidgetOperation` can now specify an `ifTypesIntersect` property containing an array of widget type names. If the area in question allows at least one, the operation is offered.
- The login-requirements tests were updated to include tests for the `uponSubmit` filter
- Add `prependNodes` and `appendNodes` calls for `main`.
- Add options for pieces to change the title, message and icon of the empty state block.

### Fixes

- Fixes a bug in the login `uponSubmit` filter where a user could login without meeting the requirement.
- Fixes pieces filters when values from optional fields are falsy.
- Resolve inline image URLs correctly when in edit mode and not in the default locale.
- Using `CTRL+F` or `CMD+F` in the page manager now works.

### Changes

- Redirects to URLs containing accent marks and other non-ascii characters now behave as expected with Astro. Pre-encoding the URLs exactly the way `res.redirect` would before passing them to Astro prevents an error in Astro and allows the redirect to succeed.
- Removes the non-functional `uniqueUsername` route from the `user` module
- Modifies the `annotateAreaForExternalFront()` method of the `@apostrophecms/template` module to accept a per-module `annotateWidgetForExternalFront()` method. This allows widgets to send project-level options alongside the per-area options to external frontends.
- Updated dependencies to address deprecation warnings.

## 4.21.1 (2025-09-26)

### Adds

- The `exit` option to the main `apostrophe()` function now supports the new string value `exit: 'throw'`. If this value is specified and the apostrophe startup procedure fails with an error, the actual error is re-thrown for the benefit of the caller.
- For backwards compatibility, the existing `exit: false` option to the main `apostrophe()` function is still supported, but now logs the error that took place before returning `undefined` as before. This is more useful than the previous behavior, but `exit: 'throw'` is the more logical choice if you need to avoid a process exit.
- The default behavior is still to log the error and exit the process, which isthe only sensible move in most single-site projects.

## 4.21.0 (2025-09-03)

### Adds

- Modules can now call `apos.area.addCreateWidgetOperation` to register a custom operation that invokes a modal and inserts the widget returned by that modal. These operations are offered as choices in all "add widget" menus, both regular and expanded.
- `AposDocEditor` now accepts a `values` prop, which can be used to pass an object of initial values for some or all fields. Use of this prop is optional. It is not supported when editing existing documents.
- `apos.doc.edit` now accepts an optional `values` object as the final parameter, containing initial values for some or all fields. This is supported only when editing existing documents.
- When specifying a modal name to be executed, developers may now register "transformers" to be invoked first, using pipe syntax. For example, the modal name `aposSectionTemplateLibraryWidgetToDoc|AposDocEditor` will invoke the transformer `aposSectionTemplateLibraryWidgetToDoc` with the original props, and pass the returned result to `AposDocEditor`. Note that transformers are awaited. Transformers are registered in frontend admin UI code by passing a name and a function to `apos.ui.addTransformer`.
- Adds quick image upload UI to `@apostrophecms/image-widget`.
- Makes autocropping work when uploading or selecting images from the new quick image upload UI.

### Fixes

- The `?render-areas=1` API feature now correctly disregards areas in separate documents loaded via relationship fields. Formerly their presence resulted in an error, not a rendering.
- Make conditional fields work in Image Editor.
- Importing a custom icon from an npm module using a `~` path per the admin UI now works per the documentation, as long as the Vue component used for the icon is structured like those found in `@apostrophecms/vue-material-design-icons`.
- The `button: true` flag works again for piece module utility operations. Previously the button appeared but did not trigger the desired operation.
- Fix the fact that area options `minSize` and `aspectRatio` weren't passed to the image cropper when coming directly from the area and the widget controls (without passing through the widget editor).
- Fixes the widget data being cloned to be saved before the `postprocess` method being called, which leads to a loss of data in `AposWidgetEditor` (like the autocrop data).
- In editors like `AposWidgetEditor` relationships are now post processed after they are updated in `AposInputRelationship` only for the relationship that has been updated.
  It allows live preview to work well with it, it also avoids complexity and fixes updated data not being properly synced between the editor and the `AposSchema`.
- Deeply nested widgets can now be edited properly via the editor dialog box. This longstanding issue did not affect on-page editing.

### Changes

- Rolled back a change in 4.16.0 that strictly enforced `required` and `min` for relationship fields. Because the related document can be archived or deleted at any time, it is misleading to offer such enforcement. Also, it greatly complicates adding these constraints to existing schemas, resulting in surprising and unwanted behaviors. Therefore it is better for these constraints to be soft constraints on the front end. `max` is still a hard constraint.
- The `@apostrophecms/login/whoami` route now accepts both `POST` (recommended) and `GET` requests. Previously, it only supported `GET`. This maintains backwards compatibility while aligning with the documentation’s recommendation to use `POST`.

## 4.20.0 (2025-08-06)

### Adds

- Adds any alt text found in an attribute to the media library attachment during import of rich text inline images by API
- Adds `prependNodes` and `appendNodes` methods to every module. These methods allow you to inject HTML to every page using a `node` declaration.

### Changes

- A `clone-widget.js` file has been factored out, providing a universal way to return a clone of an existing widget which is distinct from the original.
- Adds any alt text found in an attribute to the media library attachment during import of rich text inline images by API
- Adds `prependNodes` and `appendNodes` methods to every module. These methods allow you to inject HTML to every page using a `node` declaration.
- Changes handling of `order` and `groups` in the `admin-bar` module to respect, rather that reverse, the order of items
- Interacting with the text inside a rich text widget will hide the widget controls to prevent awkward text selection.

### Fixes

- Let the `@apostrophecms/page:unpark` task unpark all parked pages with the given slug, not just the first one.
- Exclude unknown page types from the page manager.
- Remove multiple calls to render-widget when switch to edit mode.
- Resolved an issue affecting `withRelationships` with two or more steps. This issue could cause a document to appear to be related to the same document more than once.
- You can now use checkboxes as filter `inputType`.
- Fixed a regression that prevented multiple variations of `p` with different classes from being recognized again when reopening the rich text editor, even if they are all on the style menu. This was caused by knock-on effects of upstream changes in tiptap and prosemirror and our previous efforts to mitigate these. Those upstream changes were correct, but they did have certain side effects in ApostropheCMS. By more fully specifying the desired behavior, we have now fully corrected the issue at the ApostropheCMS level.
- Correctly update alt attribute of images in rich text widgets.

### Security

- Clear an npm audit warning by replacing `connect-multiparty` with `multer`. Thanks to [Radhakrishnan Mohan](https://github.com/RadhaKrishnan) for this contribution.
- To be clear, this was never an actual security vulnerability. The CVE in question is disputed, and for good reasons. However, since `connect-multiparty` is no longer maintained, it makes sense to move to `multer`.

## 4.19.0 (2025-07-09)

### Adds

- Implemented GET /api/v1/@apostrophecms/login/whoami route such that it returns the details of the currently logged in user; added the route to the login module.
  Thanks to [sombitganguly](https://github.com/sombitganguly) for this contribution.
- Adds keyboard shortcuts for manipulating widgets in areas. Includes Cut, Copy, Paste, Delete, and Duplicate.
- Automatic translation now supports a disclaimer and an help text for the checkbox. You can now set the disclaimer by setting `automaticTranslationDisclaimer` `i18n` key and the help text by setting `automaticTranslationCheckboxHelp` `i18n` key.
- Adds dynamic choices working with piece manager filters.
- Allow `import.imageTags` (array of image tag IDs) to be passed to the rich text widget when importing (see <https://docs.apostrophecms.org/reference/api/rich-text.html#importing-inline-images>).
- Adds a new way to make `GET` requests with a large query string. It can become a `POST` request containing the key `__aposGetWithQuery` in its body.
  A middleware checks for this key and converts the request back to a `GET` request with the right `req.query` property.
- Adds a new batch operation to tag images.

### Changes

### Fixes

- Add missing Pages manager shortcuts list helper.
- Improve the `isEmpty` method of the rich text widget to take into account the HTML blocks (`<figure>` and `<table>`) that are not empty but do not contain any plain text.
- Fixed admin bar item ordering to correctly respect the precedence hierarchy: groups (when leader is positioned) > explicit order array > groups (when leader has positioning options) > individual `last`/`after` options.
- (Backward compatibility break) Conditional field that depends on already hidden field is also hidden, again.

## 4.18.0 (2025-06-11)

### Adds

- Adds MongoDB-style support (comparison operators) for conditional fields and all systems that use conditions. Conditional fields now have access to the `following` values from the parent schema fields.
- Add `followingIgnore` option to the `string` field schema. A boolean `true` results in all `following` values being ignored (not attempted to be used as a value for the field). When array of strings, the UI will ignore every item that matches a `following` field name.
- Adds link configuration to the `@apostrophecms/image-widget` UI and a new option `linkWithType` to control what document types can be linked to. Opt-out of the widget inline styles (reset) by setting `inlineStyles: false` in the widget configuration or contextual options (area).
- Use the link configuration of the Rich Text widget for image links too. It respects the existing `linkWithType` Rich Text option and uses the same schema (`linkFields`) used for text links. The fields from that schema can opt-in for specific tiptap extension now via a field property `extensions` (array) with possible array values `Link` and/or `Image`. You still need to specify the `htmlAttribute` property (the name of the attribute to be added to the link tag) in the schema when adding more fields. If the `extensions` property is not set, the field will be applied for both tiptap extensions.
- Adds body style support for breakpoint preview mode. Created new `[data-apos-refreshable-body]` div inside the container during breapoint preview.
  Switch body attributes to this new div to keep supporting body styles in breakpoint preview mode.

### Changes

- Set the `Cache-Control` header to `no-store` for error pages in order to prevent the risk of serving stale error pages to users.
- Updates rich-text default configuration.

### Fixes

- The Download links in the media library now immediately download the file as expected, rather than navigating to the image in the current tab. `AposButton` now supports the `:download="true"` prop as expected.
- Using an API key with the editor, contributor or guest role now have a `req` object with the corresponding rights. The old behavior gave non-admin API keys less access than expected.

## 4.17.1 (2025-05-16)

### Fixes

- Pinned to tiptap 2.11.0 and specific prosemirror releases compatible with it, to work around a bug that broke the behavior of lists in the editor when re-opening an existing list. We are working with upstream projects to resolve this so we can continue to track updates in tiptap and prosemirror.

## 4.17.0 (2025-05-14)

### Adds

- Support for `fetchRelationships: false` in `applyPatch` and related methods. This is intended for the use of the `@apostrophecms/import-export` module, so the functionality is not exposed in a way that can be accessed simply by making a web request.

### Fixes

- Errors thrown on the server side by subfields of widgets are now reported in a useful form at the document level. Previously a different error occurred in the error handling logic itself, confusing the issue.

## 4.16.0 (2025-05-14)

### Adds

- Uses new `widgetOperations` to add the `adjustImage` operation to the image widget.
- Adds a server validation before adding a widget to an area. Introduces a new POST route `@apostrophecms/area/validate-widget`.
- The new `widgetOperations` cascade config property can be used to display custom operations for widgets. An `if` condition can be used to test properties of the widget before displaying an operation.

### Changes

- Enable widget live preview by default.

### Fixes

- Fixes `range` field type default value not being set properly.
- Fixes autocomplete and search sorting and as a consequence, fixes potential duplicates during pagination.
- Fixes all eslint warnings.
- When pasting a widget from the clipboard, the correct widget type is always offered on the "Add Content" menu.
- Widget live preview is now attempting to auto-position the Widget Editor modal only if no explicit widget configuration (`options.origin`) is provided.
- `required` is now implemented on the server side as well for `relationship` fields. It behaves like `min: 1`. It was always implemented on the front end. However, note that a relationship can still become empty if the related document is archived or deleted.
- Image widgets, and others with a placeholder when empty, now restore their placeholder view when canceling the widget editor in live preview mode.
- Fixes `z-index` of widget controls, going above the controls add button.

### Changes

- Updates the default fields for the `getMangageApiProjection()` to include a more sensible base configuration and adds a `true` option to return the minimal default values.

## 4.15.2 (2025-04-28)

### Security

- Fixes a potential XSS attack vector, [CVE-2025-26791](https://github.com/advisories/GHSA-vhxf-7vqr-mrjg). While the risk was low, it was possible for one user with login and editing privileges to carry out an XSS attack on another by uploading a specially crafted SVG file. Normally this would not work because ApostropheCMS typically renders uploaded SVGs via an `img` tag, however if the second user downloaded the SVG file from the media library the exploit could work.

## 4.15.1 (2025-04-22)

### Fixes

- Fixes a RT bug where including `table` in `toolbar` but omitting an `insert` array crashed the rich text editor.

## 4.15.0 (2025-04-16)

### Adds

- To display a live preview on the page as changes are made to widgets, set the `preview: true` option on any widget module. To turn it on for all widgets, you can set it on the `@apostrophecms/widget-type` module, the base class of all widget modules. This works especially well when `range` fields are used to achieve visual effects.
- Adds separate control bar for editing tables in rich text
- Adds ability to drag-resize rich text table columns

### Changes

- Improve the Page Manager experience when dragging and dropping pages - the updates happen in background and the UI is not blocked anymore.
- Allow scrolling while dragging a page in the Page Manager.
- Change user's email field type to `email`.
- Improve media manager experience after uploading images. No additional server requests are made, no broken UI on error.
- Change reset password form button label to `Reset Password`.
- Removed overly verbose logging of schema errors in the schema module itself. These are already logged appropriately if they become the actual result of an API call. With this change it becomes possible to catch and discard or mitigate these in some situations without excessive log output.
- Bumps eslint-config-apostrophe, fix errors and a bunch of warnings.
- Gets back checkboxes in the media manager.

### Fixes

- Adds missing notifications and error handling in media manager and save notification for auto-published pieces.
- Update `uploadfs` to `1.24.3`.
- Fixes an edge case where reordering a page in the Page Manager might affect another locale.
- Fixes chrome bug when pages manager checkboxes need a double click when coming from the rich text editor (because some text is selected).
- Fixes the rich text insert menu image menu not being properly closed.
- Fixes the rich text toolbar not closing sometimes when unfocusing the editor.
- Fixes missing wording on images batch operations.
- Fixes rich text toolbar width being limited to parent width.
- Fixes rich text insert menu focused item text color easily overridable.
- Fixes long overlapping text in the header of the Report modal.
- Fixes clipped text in the pager and in the relationship filters of piece manager.
- Fixes an error when pressing Enter in a relationship input without a focused suggestion.
- Fixes locale switcher not allowing to switch the page of an article when its parent page is draft only.

## 4.14.2 (2025-04-02)

### Fixes

- Hotfix: the `choices` query parameter of the REST API no longer results in a 500 error if an invalid filter name is part of the list. Such filters are now properly ignored in `choices`. This issue could also have resulted in invocation of query methods that are not builders, however since all such methods are read-only operations, no arguments could be passed and no information was returned, there are no security implications.

## 4.14.1 (2025-03-31)

### Fixes

- Hotfix: fixes a bug in which the same on-demand cache was used across multiple sites in the presence of `@apostrophecms/multisite`. In rare cases, this bug could cause the home page of site "A" to be displayed on a request for site "B," but only if requests were simultaneous. This bug did not impact single-site projects.

## 4.14.0 (2025-03-19)

### Adds

- Add a label for the `@apostrophecms/attachment` module (error reporting reasons).
- Add `translate` boolean option for report modal header configuration to force translation of the relevant items value (table cells).
- Adds feature to generate a table from an imported CSV file inside the rich-text-widget.
- Add data-test attributes to the login page.
- Adds AI-generated missing translations
- Adds the missing "Tags" filter to the chooser/manager view of files.
- Adds batch operations to the media manager.
- Passes `moduleName` to the event `content-changed` for batch operations, to know if data should be refreshed or not.

### Changes

- Bumps the `perPage` option for piece-types from 10 to 50
- Reworks rich text popovers to use `AposContextMenu`, for toolbar components as well as insert menu items.

### Fixes

- The `lang` attribute of the `<html>` tag now respects localization.
- Fixes the focus styling on AposTable headers.
- Proper errors when widgets are badly configured in expanded mode.
- More reliable Media Manager infinite scroll pagination.
- Fixes margin collapse in nested areas by switching to `padding` instead of `margin`
- Fixes Edit in Media Manager when the image is not in the currently loaded images. This may happen when the the Media Manager is in a relationship mode.
- Removes `publish` batch operation for `autopublished` pieces.
- Fixes `restore` batch operation having the action `update`.
- Fixes `localize` batch operation having no `action` and no `docIds`.

### Removes

- Table controls from the default rich text control bar

## 4.13.0 (2025-02-19)

### Adds

- Supports progress notification type, can be used when no job are involved. Manage progress state into the new `processes` entity.
- Moves global notification logic into Pinia store as well as job polling that updates processes.

### Fixes

- Field inputs inside an array modal can now be focused/tabbed via keyboard
- Fixes admin bar overlapping widget area add menu.
- Fixed the checkered background for gauging color transparency.
- Fixes `group.operations` (batch configuration) merging between modules in the same way that `group.fields` are merged.
- The i18n manager detects the current locale correctly in some edge cases, like when the locale is changed per document (Editor Modal) and the localization manager is opened from a relationship manager via a document context menu.

### Adds

- Add support for batch localization of pieces and pages.
- Adds type for each file uploaded by big-upload. Moves big-upload-client to `apos/ui` folder and makes it esm.
- When present, projections for reverse relationships now automatically include the special id and field storage properties for the relationship in question, allowing the related documents to be successfully returned.
- Introduce `AposModalReport` component for displaying table reports. It's accessible via `apos.report(content, options)` method and it's now used in the `@apostrophecms/i18n` module for detailed reporting after a batch localization operation.

### Changes

- The array editor's `isModified` method is now a computed property for consistency.
- The `modal` configuration property for batch operations without a group is now accepted and works as expected in the same way as for grouped operations.
- Explicitly enable document versions for `@apostrophecms/file-tag`, `@apostrophecms/file`, `@apostrophecms/image-tag` and `@apostrophecms/image` piece types.

### Adds

- If `error.cause` is prevent, log the property.

## 4.12.0 (2025-01-27)

### Fixes

- Fixes ability to change color hue by clicking the color hue bar rather than dragging the indicator.
- Prevents the rich text control bar from closing while using certain UI within the color picker.
- Saving a document via the dialog box properly refreshes the main content area when on a "show page" (when the context document is a piece rather than a page)
- Fixes the `AposButtonSplit` markup to follow the HTML5 specification, optimizes the component performance, visuals and testability.
- Fixes a case where releationship button overlaps a context menu.

### Adds

- Ability to disable the color spectrum UI of a color picker
- Accessibility improvement for the rich text editor Typography toolbar item.
- Adds `moduleLabels` prop to `AposDocContextMenu` to pass it to opened modals from custom operations (used by templates to define labels to display on the export modal).

### Changes

- Range style updates.
- The `pickerOptions` sub property of a color field's configuration has been merged with it's parent `options` object.
- Reworks `inline` and `micro` UI of some fields (color, range, select). Improve global inline style.
- Makes the range input being a number all the time instead of a string that we convert manually.
- Command line tasks can run before the first frontend asset build without error messages.

## 4.11.2 (2024-12-29)

### Fixes

- Fixes a bug where images in Media manager are not selectable (click on an image does nothing) in both default and relationship mode.
- Eliminated superfluous error messages. The convert method now waits for all recursive invocations to complete before attempting to determine if fields are visible.

### Adds

- Possibility to set a field not ready when performing async operations, when a field isn't ready, the validation and emit won't occur.

## 4.11.1 (2024-12-18)

### Fixes

- Corrected a unit test that relies on the sitemap module, as it now makes explicit that the project level `baseUrl` must be set for a successful experience, and the module level `baseUrl` was set earlier. No other changes.

## 4.11.0 (2024-12-18)

### Adds

- When validating an `area` field, warn the developer if `widgets` is not nested in `options`.
- Adds support for supplying CSS variable names to a color field's `presetColors` array as selectable values.
- Adds support for dynamic focus trap in Context menus (prop `dynamicFocus`). When set to `true`, the focusable elements are recalculated on each cycle step.
- Adds option to disable `tabindex` on `AposToggle` component. A new prop `disableFocus` can be set to `false` to disable the focus on the toggle button. It's enabled by default.
- Adds support for event on `addContextOperation`, an option `type` can now be passed and can be `modal` (default) or `event`, in this case it does not try to open a modal but emit a bus event using the action as name.

### Fixes

- Focus properly Widget Editor modals when opened. Keep the previous active focus on the modal when closing the widget editor.
- a11y improvements for context menus.
- Fixes broken widget preview URL when the image is overridden (module improve) and external build module is registered.
- Inject dynamic custom bundle CSS when using external build module with no CSS entry point.
- Range field now correctly takes 0 into account.
- Apos style does not go through `postcss-viewport-to-container-toggle` plugin anymore to avoid UI bugs.

## 4.10.0 (2024-11-20)

### Fixes

- Extra bundle detection when using external build module works properly now.
- Widget players are now properly invoked when they arrive later in the page load process.
- Fix permission grid tooltip display.
- Fixes a bug that crashes external frontend applications.
- Fixes a false positive warning for module not in use for project level submodules (e.g. `widges/module.js`) and dot-folders (e.g. `.DS_Store`).
- Bumped `express-bearer-token` dependency to address a low-severity `npm audit` warning regarding noncompliant cookie names and values. Apostrophe
  did not actually use any noncompliant cookie names or values, so there was no vulnerability in Apostrophe.
- Rich text "Styles" toolbar now has visually focused state.
- The `renderPermalinks` and `renderImages` methods of the `@apostrophecms/rich-text` module now correctly resolve the final URLs of page links and inline images in rich text widgets, even when the user has editing privileges. Formerly this was mistakenly prevented by logic intended to preserve the editing experience. The editing experience never actually relied on the
  rendered output.
- Search bar will perform the search even if the bar is empty allowing to reset a search.
- Fixes Color picker being hidden in an inline array schema field, also fixes rgba inputs going off the modal.

### Adds

- It's possible now to target the HMR build when registering via `template.append` and `template.prepend`. Use `when: 'hmr:public'` or `when: 'hmr:apos'` that will be evaluated against the current asset `options.hmr` configuration.
- Adds asset module option `options.modulePreloadPolyfill` (default `true`) to allow disabling the polyfill preload for e.g. external front-ends.
- Adds `bundleMarkup` to the data sent to the external front-end, containing all markup for injecting Apostrophe UI in the front-end.
- Warns users when two page types have the same field name, but a different field type. This may cause errors or other problems when an editor switches page types.
- The piece and page `GET` REST APIs now support `?render-areas=inline`. When this parameter is used, an HTML rendering of each widget is added to that specific widget in each area's `items` array as a new `_rendered` property. The existing `?render-areas=1` parameter is still supported to render the entire area as a single `_rendered` property. Note that this older option also causes `items` to be omitted from the response.

### Changes

- Removes postcss plugin and webpack loader used for breakpoint preview mode. Uses instead the new `postcss-viewport-to-container-toggle` plugin in the webpack config.
- Implement `vue-color` directly in Apostrophe rather than as a dependency
- Switch color handling library from `tinycolor2` to `@ctrl/tinycolor`
- Removes error messages in server console for hidden fields. These messages should not have been printed out in the server console in the first place.
- Removes invalid error messages on select fields appearing while opening an existing valid document.

## 4.9.0 (2024-10-31)

### Adds

- Relationship inputs have aria accessibility tags and autocomplete suggestions can be controlled by keyboard.
- Elements inside modals can have a `data-apos-focus-priority` attribute that prioritizes them inside the focusable elements list.
- Modals will continute trying to find focusable elements until an element marked `data-apos-focus-priority` appears or the max retry threshold is reached.
- Takes care of an edge case where Media Manager would duplicate search results.
- Add support for ESM projects.
- Modules can now have a `before: "module-name"` property in their configuration to initialize them before another module, bypassing the normal
  order implied by `defaults.js` and `app.js`.
- `select` and `checkboxes` fields that implement dynamic choices can now take into account the value of other fields on the fly, by specifying
  a `following` property with an array of other field names. Array and object subfields can access properties of the parent document
  by adding a `<` prefix (or more than one) to field names in `following` to look upwards a level. Your custom method on the server side will
  now receive a `following` object as an additional argument. One limitation: for now, a field with dynamic choices cannot depend on another field
  with dynamic choices in this way.
- Adds AI-generated missing translations
- Adds the mobile preview dropdown for non visibles breakpoints. Uses the new `shortcut` property to display breakpoints out of the dropdown.
- Adds possibility to have two icons in a button.
- Breakpoint preview only targets `[data-apos-refreshable]`.
- Adds a `isActive` state to context menu items. Also adds possibility to add icons to context menu items.
- Add a postcss plugin to handle `vh` and `vw` values on breakpoint preview mode.
- Adds inject component `when` condition with possible values `hmr`, `prod`, and `dev`. Modules should explicitely register their components with the same `when` value and the condition should be met to inject the component.
- Adds inject `bundler` registration condition. It's in use only when registering a component and will be evaluated on runtime. The value should match the current build module (`webpack` or the external build module alias).
- Adds new development task `@apostrophecms/asset:reset` to reset the asset build cache and all build artifacts.
- Revamps the `@apostrophecms/asset` module to enable bundling via build modules.
- Adds `apos.asset.devServerUrl()` nunjucks helper to get the (bundle) dev server URL when available.
- The asset module has a new option, `options.hmr` that accepts `public` (default), `apos` or `false` to enable HMR for the public bundle or the admin UI bundle or disable it respectively. This configuration works only with external build modules that support HMR.
- The asset module has a new option, `options.hmrPort` that accepts an integer (default `null`) to specify the HMR WS port. If not specified, the default express port is used. This configuration works only with external build modules that support HMR WS.
- The asset module has a new option, `options.productionSourceMaps` that accepts a boolean (default `false`) to enable source maps in production. This configuration works only with external build modules that support source maps.

### Changes

- Silence deprecation warnings from Sass 1.80+ regarding the use of `@import`. The Sass team [has stated there will be a two-year transition period](https://sass-lang.com/documentation/breaking-changes/import/#transition-period) before the feature is actually removed. The use of `@import` is common practice in the Apostrophe codebase and in many project codebases. We will arrange for an orderly migration to the new `@use` directive before Sass 3.x appears.
- Move saving indicator after breakpoint preview.
- Internal methods `mergeConfiguration`, `autodetectBundles`, `lintModules`, `nestedModuleSubdirs` and `testDir` are now async.
- `express.getSessionOptions` is now async.

### Fixes

- Modifies the `AposAreaMenu.vue` component to set the `disabled` attribute to `true` if the max number of widgets have been added in an area with `expanded: true`.
- `pnpm: true` option in `app.js` is no longer breaking the application.
- Remove unused `vue-template-compiler` dependency.
- Prevent un-publishing the `@apostrophecms/global` doc and more generally all singletons.
- When opening a context menu while another is already opened, prevent from focusing the button of the first one instead of the newly opened menu.
- Updates `isEqual` method of `area` field type to avoid comparing an area having temporary properties with one having none.
- In a relationship field, when asking for sub relationships using `withRelationships` an dot notion.
  If this is done in combination with a projection, this projection is updated to add the id storage fields of the needed relationships for the whole `withRelationships` path.
- The admin UI no longer fails to function when the HTML page is rendered with a direct `sendPage` call and there is no current "in context" page or piece.

## 4.7.2 and 4.8.1 (2024-10-09)

### Fixes

- Correct a race condition that can cause a crash at startup when custom `uploadfs` options are present in some specific cloud environments e.g. when using Azure Blob Storage.

## 4.8.0 (2024-10-03)

### Adds

- Adds a mobile preview feature to the admin UI. The feature can be enabled using the `@apostrophecms/asset` module's new `breakpointPreviewMode` option. Once enabled, the asset build process will duplicate existing media queries as container queries. There are some limitations in the equivalence between media queries and container queries. You can refer to the [CSS @container at-rule](https://developer.mozilla.org/en-US/docs/Web/CSS/@container) documentation for more information. You can also enable `breakpointPreviewMode.debug` to be notified in the console when the build encounters an unsupported media query.
- Apostrophe now automatically adds the appropriate default values for new properties in the schema, even for existing documents in the database. This is done automatically during the migration phase of startup.
- Adds focus states for media library's Uploader tile.
- Adds focus states file attachment's input UI.
- Simplified importing rich text widgets via the REST API. If you you have HTML that contains `img` tags pointing to existing images, you can now import them all quickly. When supplying the rich text widget object, include an `import` property with an `html` subproperty, rather than the usual `content` property. You can optionally provide a `baseUrl` subproperty as well. Any images present in `html` will be imported automatically and the correct `figure` tags will be added to the new rich text widget, along with any other markup acceptable to the widget's configuration.

### Changes

- The various implementations of `newInstance` found in Apostrophe, e.g. for widgets, array items, relationship fields and documents themselves, have been consolidated in one implementation. The same code is now reused both on the front and the back end, ensuring the same result without the need to introduce additional back end API calls.

### Fixes

- Apostrophe's migration logic is no longer executed twice on every startup and three times in the migration task. It is executed exactly once, always at the same point in the startup process. This bug did not cause significant performance issues because migrations were always only executed once, but there is a small performance improvement due to not checking for them more than once.
- The `@apostrophecms/page` module APIs no longer allow a page to become a child of itself. Thanks to [Maarten Marx](https://github.com/Pixelguymm) for reporting the issue.
- Uploaded SVGs now permit `<use>` tags granted their `xlink:href` property is a local reference and begins with the `#` character. This improves SVG support while mitgating XSS vulnerabilities.
- Default properties of object fields present in a widget now populate correctly even if never focused in the editor.
- Fixed the "choices" query builder to correctly support dynamic choices, ensuring compatibility with the [`piecesFilters`](https://docs.apostrophecms.org/reference/modules/piece-page-type.html#piecesfilters) feature when using dynamic choices.
- Fix a reordering issue for arrays when dragging and dropping items in the admin UI.
- The inline array item extract the label now using `title` as `titleField` value by default (consistent with the Slat list).

## 4.7.1 (2024-09-20)

### Fixes

- Ensure parked fields are not modified for parked pages when not configured in `_defaults`.

## 4.7.0 (2024-09-05)

### Changes

- UI and UX of inline arrays and their table styles

### Adds

- To aid debugging, when a file extension is unacceptable as an Apostrophe attachment the rejected extension is now printed as part of the error message.
- The new `big-upload-client` module can now be used to upload very large files to any route that uses the new `big-upload-middleware`.
- Add option `skipReplace` for `apos.doc.changeDocIds` method to skip the replacing of the "old" document in the database.
- The `@apostrophecms/i18n` module now exposes a `locales` HTTP GET API to aid in implementation of native apps for localized sites.
- Context menus can be supplied a `menuId` so that interested components can listen to their opening/closing.
- Allow to set mode in `AposWidget` component through props.
- Add batch operations to pages.
- Add shortcuts to pages manager.
- Add `replaces` (boolean, `false` by default) option to the context operation definition (registered via `apos.doc.addContextOperation()`) to allow the operation to require a replace confirmation before being executed. The user confirmation results in the Editor modal being closed and the operation being executed. The operation is not executed if the user cancels the confirmation.

### Changes

- Wait for notify before navigating to a new page.
- Send also `checkedTypes` via the pages body toolbar operations (e.g. 'batch') to the modal.

### Fixes

- Fix link to pages in rich-text not showing UI to select page during edit.
- Bumps `uploadfs` dependency to ensure `.tar.gz`, `.tgz` and `.gz` files uploaded to S3 download without double-gzipping.
  This resolves the issue for new uploads.
- Registering duplicate icon is no longer breaking the build.
- Fix widget focus state so that the in-context Add Content menu stays visible during animation
- Fix UI of areas in schemas so that their context menus are layered overtop sibling schema fields UI
- Fix unhandled promise rejections and guard against potential memory leaks, remove 3rd party `debounce-async` dependency
- Adds an option to center the context menu arrow on the button icon. Sets this new option on some context menus in the admin UI.
- Fixes the update function of `AposSlatLists` so that elements are properly reordered on drag

## 4.6.1 (2024-08-26)

### Fixes

- Registering duplicate icon is no longer breaking the build.
- Fix widget focus state so that the in-context Add Content menu stays visible during animation.
- Fix UI of areas in schemas so that their context menus are layered overtop sibling schema fields UI.

### Removes

- Inline array option for `alwaysOpen` replaced with UI toggles

## 4.6.0 (2024-08-08)

### Adds

- Add a locale switcher in pieces and pages editor modals. This is available for localized documents only, and allows you to switch between locales for the same document.
  The locale can be switched at only one level, meaning that sub documents of a document that already switched locale will not be able to switch locale itself.
- Adds visual focus states and keyboard handlers for engaging with areas and widgets in-context
- Adds method `simulateRelationshipsFromStorage` method in schema module.
  This method populates the relationship field with just enough information to allow convert to accept it. It does not fully fetch the related documents. It does the opposite of prepareForStorage.
- A new options object has been added to the convert method.
  Setting the `fetchRelationships` option to false will prevent convert from actually fetching relationships to check which related documents currently exist.
  The shape of the relationship field is still validated.

### Changes

- Refactors Admin UI SASS to eliminate deprecation warnings from declarations coming after nested rules.
- Bumps the sass-loader version and adds a webpack option to suppress mixed declaration deprecation warnings to be removed when all modules are updated.
- Add `title` and `_url` to select all projection.
- Display `Select all` message on all pages in the manager modal.
- Refresh `checked` in manager modal after archive action.
- Update `@apostrophecms/emulate-mongo-3-driver` dependency to keep supporting `mongodb@3.x` queries while using `mongodb@6.x`.
- Updates rich text link tool's keyboard key detection strategy.
- Buttons that appear on slats (preview, edit crop/relationship, remove) are visually focusable and keyboard accessible.
- Added tooltip for update button. Thanks to [gkumar9891](https://github.com/gkumar9891) for this addition.

### Fixes

- Fixes the rendering of conditional fields in arrays where the `inline: true` option is used.
- Fixes the rich text link tool's detection and display of the Remove Link button for removing existing links
- Fixes the rich text link tool's detection and display of Apostrophe Page relationship field.
- Overriding standard Vue.js components with `editorModal` and `managerModal` are now applied all the time.
- Accommodate old-style replica set URIs with comma-separated servers by passing any MongoDB URIs that Node.js cannot parse directly to the MongoDB driver, and avoiding unnecessary parsing of the URI in general.
- Bump `oembetter` dependency to guarantee compatibility with YouTube. YouTube recently deployed broken `link rel="undefined"` tags on some of their video pages.
- It is now possible to see the right filename and line number when debugging the admin UI build in the browser. This is automatically disabled when `@apostrophecms/security-headers` is installed, because its defaults are incompatible by design.

## 4.5.4 (2024-07-22)

### Fixes

- Add a default projection to ancestors of search results in order to load a reasonable amount of data and avoid request timeouts.

## 4.5.3 (2024-07-17)

### Fixes

- Enhanced media selection with touchpad on Windows by extending focus timeout.

## 4.5.2 (2024-07-11)

### Fixes

- Ensure that `apos.doc.walk` never gets caught in an infinite loop even if circular references are present in the data. This is a hotfix for an issue that can arise when the new support for breadcrumbs in search results is combined with a more inclusive projection for page ancestors.
- Correct a longstanding bug in `apos.doc.walk` that led items to be listed twice in the `ancestors` array passed to the iterator.
- Correct a longstanding bug in `apos.doc.walk` that led ancestors that are themselves arrays to be misrepresented as a series of objects in the `ancestors` array passed to the iterator.
- For additional guarantees of reliability the `_dotPath` and `_ancestors` arguments to `apos.doc.walk`, which were always clearly documented as for internal use only, can no longer be passed in externally.

## 4.5.1 (2024-07-11)

### Changes

- Allow tiptap rich-text widget to open modals for images and links without closing the toolbar.

## 4.5.0 (2024-07-10)

### Adds

- Allow to disable shortcut by setting the option `shortcut: false`
- Adds a new color picker tool for the rich-text-widget toolbar that matches the existing `color` schema field. This also adds the same `pickerOptions` and `format` options to the rich-text-widget configuration that exist in the `color` schema field.
- Add missing UI translation keys.
- Infite scroll in media manager instead of pagination and related search fixes.
- Improves loaders by using new `AposLoadingBlock` that uses `AposLoading` instead of the purple screen in media manager.
- Select the configured aspect ratio and add `data-apos-field` attributes to the fields inside `AposImageRelationshipEditor.vue`.
- Add `getShowAdminBar` method. This method can be overriden in projects to drive the admin bar visibility for logged-in users.

### Fixes

- Removes unnecessary, broadly applied line-height setting that may cause logged-in vs logged-out visual discrepencies.
- Remove double GET request when saving image update.
- Fix filter menu forgetting selecting filters and not instantiating them.
- Remove blur emit for filter buttons and search bar to avoid re requesting when clicking outside…
- `this.modified` was not working properly (set to false when saving). We can now avoid to reload images when saving no changes.
- In media manager images checkboxes are disabled when max is reached.
- In media manager when updating an image or archiving, update the list instead of fetching and update checked documents to see changes in the right panel selected list.
- The `password` field type now has a proper fallback default, the empty string, just like the string field type
  and its derivatives. This resolves bugs in which the unexpected `null` caused problems during validation. This bug
  was old, but was masked in some situations until the release of version `4.4.3`.
- Identify and mark server validation errors in the admin UI. This helps editors identify already existing data fields, having validation errors when schema changes (e.g. optional field becomes required).
- Removes `menu-offset` props that were causing `AposContextMenu` to not display properly.
- Allows to pass a number or an array to `AposContextMenu` to set the offset of the context menu (main and cross axis see `floating-ui` documentation).
- Fixes the relationship fields not having the data when coming from the relationship modal.
- Fixes watch on `checkedDocs` passed to `AposSlatList` not being reactive and not seeing updated relationship fields.
- Adds styles for 1 column expanded area ([#4608](https://github.com/apostrophecms/apostrophe/issues/4608))
- Fixes weird slug computations based on followed values like title. Simplifies based on the new tech design.
- Prevent broken admin UI when there is a missing widget.
- Fixes media manager not loading images when last infinite scroll page have been reached (when uploading image for example).
- Upgrade oembetter versions to allow all vimeo urls.

### Changes

- Update `Choose Images` selection behavior. When choosing images as part of a relationship, you click on the image or checkbox to add the image to the selection.
  If a max is set to allow only one image, clicking on the selected image will remove it from the selection. Clicking on another image will update the selection with the newly clicked image.
  If a max is set to allow multiple images, you can remove images from the selection by using the checkbox. Clicking on the image will bring the image schema in the right panel.
  You can upload images even if the max has been reached. We will append the uploaded images to the existing selection up to the max if any.
- Update `@apostrophecms/emulate-mongo-3-driver` dependency to keep supporting `mongodb@3.x` queries while using `mongodb@6.x`.

## 4.4.3 (2024-06-17)

### Fixes

- Do not use schema `field.def` when calling `convert`. Applying defaults to new documents is the job of `newInstance()` and similar code.
  If you wish a field to be mandatory use `required: true`.
- As a convenience, using `POST` for pieces and pages with `_newInstance: true` keeps any additional `req.body` properties in the API response.
  This feature unofficially existed before, it is now supported.
- Rollbacks watcher on `checked` array. Fixes, checked docs not being properly updated.

## 4.4.2 (2024-06-14)

### Fixes

- Hotfix: the new `_parent` property of pieces, which refers to the same piece page as `_parentUrl`, is now a carefully pruned
  subset to avoid the risk of infinite recursion when the piece page has a relationship to a piece. Those who want `_parent`
  to be more complete can extend the new `pruneParent` method of the relevant piece page module. This regression was
  introduced in version 4.4.0.

## 4.4.1 (2024-06-12)

### Fixes

- Depend on `stylelint-config-apostrophe` properly via npm, not github.

## 4.4.0 (2024-06-12)

### Adds

- Adds a pinia store to handle modals logic.
- Methods from the store are registered on `apos.modal` instead of methods from `TheAposModals` component.
- No more need to emit `safe-close` when defining an `AposModal`, modal is automatically resolved when closed.
- Adds field components access to the reactive document value.
- Expose `AposContextMenu` owned method for re-calculation of the content position.
- Field Meta components of `slug` and `string` types can now fire `replace-field-value` events with text value payload, which will replace the respective field value.
- `AposInputString` now accepts a `rows` prop, in effect only when `field.textarea` is set to `true`.
- Add `T,S` shortcut to open the Personal Settings.
- Add `T,D` shortcut to open the Submitted Drafts.
- Add a scrollbar to the shortcut list.
- Add breadcrumbs to search results page.
- Pages relationships have now their checkboxes disabled when max is reached.

### Changes

- Improves widget tabs for the hidden entries, improves UX when validation errors are present in non-focused tabs.
- When moving a page, recognize when the slug of a new child
  already contains the new parent's slug and not double it.
  For example, given we have two pages as children of the home page, page A and page B.
  Page A and page B are siblings.
  Page A has the slug `/peer` and page B has the slug `/peer/page`.
  Now we want page B to be the child of page A.
  We will now end up with page B slug as `/peer/page` and not `/peer/peer/page` as before.
- `AposSpinner` now respects the colors for `heavy` weight mode and also accepts second, "light" color in this mode. Props JSDoc blocks are added.
- `AposContextMenu` now respects the `menuOffset` component property.
- Set `G,Shift+I` shortcut to open the Image Tags manager modal.
- Set `G,Shift+F` shortcut to open the File Tags manager modal.
- Remove slug from suggestion for images.
- Increase suggestion search image size to 50px.
- For suggestions with image, keep title on a single line and truncate title field with `...` when it hits the right side.

### Fixes

- Rich Text editor properly unsets marks on heading close.
- Widget client side schema validation.
- Allow `G,Shift+I` shortcut style.
- Detect shortcut conflicts when using multiple shortcuts.
- Updating schema fields as read-only no longer reset the value when updating the document.
- Fixes stylelint config file, uses config from our shared configuration, fixes all lint errors.
- Fixes `TheAposCommandMenu` modals not computing shortcuts from the current opened modal.
- Fixes select boxes of relationships, we can now check manually published relationships, and `AposSlatList` renders properly checked relationships.
- Fixes issues in `AposInputArray` on production build to be able to add, remove and edit array items after `required` error.
- Relationships browse button isn't disabled when max is reached.
- In media manager images checkboxes are disabled when max is reached.

## 4.3.3 (2024-06-04)

### Fixes

- Removes `$nextTick` use to re render schema in `AposArrayEditor` because it was triggering weird vue error in production.
  Instead, makes the AposSchema for loop keys more unique using `modelValue.data._id`,
  if document changes it re-renders schema fields.
- In media manager image checkboxes are disabled when max is reached.
- Fixes tiptap bubble menu jumping on Firefox when clicking on buttons. Also fixes the fact that
  double clicking on bubble menu out of buttons would prevent it from closing when unfocusing the rich text area.
- In media manager images checkboxes are disabled when max is reached.
- Makes the final fields accessible in the media manager right rail.

## 4.3.2 (2024-05-18)

### Fixes

- Corrects a regression introduced in version 4.3.0 that broke the validation of widget modals, resulting in a confusing
  error on the page. A "required" field in a widget, for instance, once again blocks the save operation properly.

### Changes

- Improves widget tab UI for the hidden entries, improves UX when validation errors are present in non-focused tabs.

## 4.3.1 (2024-05-17)

### Fixes

- Databases containing documents that no longer correspond to any module no longer cause the migration that adds missing mode properties
  to fail (an issue introduced in version 4.2.0). Databases with no such "orphaned" documents were not affected.

## 4.3.0 (2024-05-15)

### Adds

- Allows to disable page refresh on content changed for page types.
- Widget editor can now have tabs.
- Adds prop to `AposInputMixin` to disable blur emit.
- Adds `throttle` function in ui module utils.
- Adds a `publicBundle` option to `@apostrophecms/asset`. When set to `false`, the `ui/src` public asset bundle is not built at all in most cases
  except as part of the admin UI bundle which depends on it. For use with external front ends such as [apostrophe-astro](https://github.com/apostrophecms/apostrophe-astro).
  Thanks to Michelin for contributing this feature.

### Fixes

- Do not show widget editor tabs when the developer hasn't created any groups.
- `npm link` now works again for Apostrophe modules that are dependencies of a project.
- Re-crop image attachments found in image widgets, etc. when replacing an image in the Media Manager.
- Fixes visual transitions between modals, as well as slider transition on overlay opacity.
- Changing the aspect ratio multiple times in the image cropper modal no longer makes the stencil smaller and smaller.

### Changes

- Improves `debounce` function to handle async properly (waiting for previous async call to finish before triggering a new one).
- Adds the `copyOfId` property to be passed to the `apos.doc.edit()` method, while still allowing the entire `copyOf` object for backwards compatibility.

### Fixes

## 4.2.1 (2024-04-29)

### Fixes

- Fixes drag and drop regression in the page tree where pages were not able to be moved between parent and child.

## 4.2.0 (2024-04-18)

- Typing a `/` in the title field of a page no longer confuses the slug field. Thanks to [Gauav Kumar](https://github.com/gkumar9891).

### Changes

- Rich text styles are now split into Nodes and Marks, with independent toolbar controls for a better user experience when applying text styles.
  There is no change in how the `styles` option is configured.
- Rich text style labels are fully localized.
- `i18n` module now uses the regular `req.redirect` instead of a direct `res.redirect` to ensure redirection, enabling more possibilities for `@apostrophecms/redirect` module
- Refactors `AposModal` component with composition api to get rid of duplicated code in `AposFocusMixin` and `AposFocus`.
- `APOS_MONGODB_LOG_LEVEL` has been removed. According to [mongodb documentation](https://github.com/mongodb/node-mongodb-native/blob/main/etc/notes/CHANGES_5.0.0.md#mongoclientoptionslogger-and-mongoclientoptionsloglevel-removed) "Both the logger and the logLevel options had no effect and have been removed."
- Update `connect-mongo` to `5.x`. Add `@apostrophecms/emulate-mongo-3-driver` dependency to keep supporting `mongodb@3.x` queries while using `mongodb@6.x`.

### Fixes

- Updates the docs `beforeInsert` handler to avoid ending with different modes being set between `_id`, `aposLocale` and `aposMode`.
- Adds a migration to fix potential corrupted data having different modes set between `_id`, `aposLocale` and `aposMode`.
- Fix a crash in `notification` when `req.body` was not present. Thanks to Michelin for contributing this fix.
- Addresses a console error observed when opening and closing the `@apostrophecms-pro/palette` module across various projects.
- Fixes the color picker field in `@apostrophecms-pro/palette` module.
- Ensures that the `data-apos-test` attribute in the admin bar's tray item buttons is set by passing the `action` prop to `AposButton`.
- Prevents stripping of query parameters from the URL when the page is either switched to edit mode or reloaded while in edit mode.
- Add the missing `metaType` property to newly inserted widgets.

### Security

- New passwords are now hashed with `scrypt`, the best password hash available in the Node.js core `crypto` module, following guidance from [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
  This reduces login time while improving overall security.
- Old passwords are automatically re-hashed with `scrypt` on the next successful login attempt, which
  adds some delay to that next attempt, but speeds them up forever after compared to the old implementation.
- Custom `scrypt` parameters for password hashing can be passed to the `@apostrophecms/user` module via the `scrypt` option. See the [Node.js documentation for `scrypt`]. Note that the `maxmem` parameter is computed automatically based on the other parameters.

## 4.1.1 (2024-03-21)

### Fixes

- Hotfix for a bug that broke the rich text editor when the rich text widget has
  a `styles` property. The bug was introduced in 4.0.0 as an indirect side effect of deeper
  watching behavior by Vue 3.

## 4.1.0 (2024-03-20)

### Fixes

- Don't crash if a document of a type no longer corresponding to any module is present
  together with the advanced permission module.
- AposLoginForm.js now pulls its schema from the user module rather than hardcoding it. Includes the
  addition of `enterUsername` and `enterPassword` i18n fields for front end customization and localization.
- Simulated Express requests returned by `apos.task.getReq` now include a `req.headers` property, for
  greater accuracy and to prevent unexpected bugs in other code.
- Fix the missing attachment icon. The responsibility for checking whether an attachment
  actually exists before calling `attachment.url` still lies with the developer.

### Adds

- Add new `getChanges` method to the schema module to get an array of document changed field names instead of just a boolean like does the `isEqual` method.
- Add highlight class in UI when comparing documents.

## 4.0.0 (2024-03-12)

### Adds

- Add Marks tool to the Rich Text widget for handling toggling marks.
- Add translation keys used by the multisite assembly module.
- Add side by side comparison support in AposSchema component.
- Add `beforeLocalize` and `afterLocalize` events.
- Add custom manager indicators support via `apos.schema.addManagerIndicator({ component, props, if })`. The component registered this way will be automatically rendered in the manager modal.
- Add the possibility to make widget modals wider, which can be useful for widgets that contain areas taking significant space. See [documentation](https://v3.docs.apostrophecms.org/reference/modules/widget-type.html#options).
- Temporarily add `translation` module to support document translations via the `@apostrophecms-pro/automatic-translation` module.
  **The `translation` core module may be removed or refactored to reduce overhead in the core,** so its presence should
  not be relied upon.

### Changes

- Migrate to Vue 3. This entails changes to some admin UI code, as detailed in our public announcement.
  There are no other backwards incompatible changes in apostrophe version 4.0.0.
  Certain other modules containing custom admin UI have also been updated in a new major version to be compatible,
  as noted in our announcement and on the migration page of our website.

### Fixes

- Adds `textStyle` to Tiptap types so that spans are rendered on RT initialization
- `field.help` and `field.htmlHelp` are now correctly translated when displayed in a tooltip.
- Bump the `he` package to most recent version.
- Notification REST APIs should not directly return the result of MongoDB operations.

## 3.63.2 (2024-03-01)

### Security

- Always validate that method names passed to the `external-condition` API actually appear in `if` or `requiredIf`
  clauses for the field in question. This fix addresses a serious security risk in which arbitrary methods of
  Apostrophe modules could be called over the network, without arguments, and the results returned to the caller.
  While the lack of arguments mitigates the data exfiltration risk, it is possible to cause data loss by
  invoking the right method. Therefore this is an urgent upgrade for all Apostrophe 3.x users. Our thanks to the Michelin
  penetration test red team for disclosing this vulnerability. All are welcome to disclose security vulnerabilities
  in ApostropheCMS code via [security@apostrophecms.com](mailto:security@apostrophecms.com).
- Disable the `alwaysIframe` query parameter of the oembed proxy. This feature was never used in Apostrophe core, and could be misused to carry out arbitrary GET requests in the context of an iframe, although it could not be used to exfiltrate any information other than the success or failure of the request, and the request was still performed by the user's browser only. Thanks to the Michelin team.
- Remove vestigial A2 code relating to polymorphic relationship fields. The code in question had no relevance to the way such a feature would be implemented in A3, and could be used to cause a denial of service by crashing and restarting the process. Thanks to the Michelin team.

## 3.63.1 (2024-02-22)

### Security

- Bump dependency on `sanitize-html` to `^2.12.1` at a minimum, to ensure that `npm update apostrophe` is sufficient to guarantee a security update is installed. This security update prevents specially crafted HTML documents from revealing the existence or non-existence of files on the server. The vulnerability did not expose any other information about those files. Thanks to the [Snyk Security team](https://snyk.io/) for the disclosure and to [Dylan Armstrong](https://dylan.is/) for the fix.

## 3.63.0 (2024-02-21)

### Adds

- Adds a `launder` method to the `slug` schema field query builder to allow for use in API queries.
- Adds support for browsing specific pages in a relationship field when `withType` is set to a page type, like `@apostrophecms/home-page`, `default-page`, `article-page`...
- Add support for `canCreate`, `canPreview` & `canShareDraft` in context operations conditions.
- Add support for `canCreate`, `canEdit`, `canArchive` & `canPublish` in utility operations definitions.
- Add `uponSubmit` requirement in the `@apostrophecms/login` module. `uponSubmit` requirements are checked each time the user submit the login form. See the documentation for more information.
- Add field metadata feature, where every module can add metadata to fields via public API offered by `apos.doc.setMeta()`, `apos.doc.getMeta()`, `apos.doc.getMetaPath()` and `apos.doc.removeMeta()`. The metadata is stored in the database and can be used to store additional information about a field.
- Add new `apos.schema.addFieldMetadataComponent(namespace, component)` method to allow adding custom components. They have access to the server-side added field metadata and can decide to show indicators on the admin UI fields. Currently supported fields are "string", "slug", "array", "object" and "area".

### Fixes

- When deleting a draft document, we remove related reverse IDs of documents having a relation to the deleted one.
- Fix publishing or moving published page after a draft page on the same tree level to work as expected.
- Check create permissions on create keyboard shortcut.
- Copy requires create and edit permission.
- Display a more informative error message when publishing a page because the parent page is not published and the current user has no permission to publish the parent page (while having permission to publish the current one).
- The `content-changed` event for the submit draft action now uses a complete document.
- Fix the context bar overlap on palette for non-admin users that have the permission to modify it.
- Show widget icons in the editor area context menu.

### Changes

- Share Drafts modal styles made larger and it's toggle input has a larger hitbox.

## 3.62.0 (2024-01-25)

### Adds

- Adds support for `type` query parameter for page autocomplete. This allows to filter the results by page type. Example: `/api/v1/@apostrophecms/page?autocomplete=something&type=my-page-type`.
- Add testing for the `float` schema field query builder.
- Add testing for the `integer` schema field query builder.
- Add support for link HTML attributes in the rich text widget via configurable fields `linkFields`, extendable on a project level (same as it's done for `fields`). Add an `htmlAttribute` property to the standard fields that map directly to an HTML attribute, except `href` (see special case below), and set it accordingly, even if it is the same as the field name. Setting `htmlAttribute: 'href'` is not allowed and will throw a schema validation exception (on application boot).
- Adds support in `can` and `criteria` methods for `create` and `delete`.
- Changes support for image upload from `canEdit` to `canCreate`.
- The media manager is compatible with per-doc permissions granted via the `@apostrophecms-pro/advanced-permission` module.
- In inline arrays, the trash icon has been replaced by a close icon.

### Fixes

- Fix the `launder` and `finalize` methods of the `float` schema field query builder.
- Fix the `launder` and `finalize` methods of the `integer` schema field query builder.
- A user who has permission to `publish` a particular page should always be allowed to insert it into the
  published version of the site even if they could not otherwise insert a child of the published
  parent.
- Display the "Browse" button in a relationship inside an inline array.

## 3.61.1 (2023-01-08)

### Fixes

- Pinned Vue dependency to 2.7.15. Released on December 24th, Vue 2.7.16 broke the rich text toolbar in Apostrophe.

## 3.61.0 (2023-12-21)

### Adds

- Add a `validate` method to the `url` field type to allow the use of the `pattern` property.
- Add `autocomplete` attribute to schema fields that implement it (cf. [HTML attribute: autocomplete](https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/autocomplete)).
- Add the `delete` method to the `@apostrophecms/cache` module so we don't have to rely on direct MongoDB manipulation to remove a cache item.
- Adds tag property to fields in order to show a tag next to the field title (used in advanced permission for the admin field). Adds new sensitive label color.
- Pass on the module name and the full, namespaced template name to external front ends, e.g. Astro.
  Also make this information available to other related methods for future and project-level use.
- Fixes the AposCheckbox component to be used more easily standalone, accepts a single model value instead of an array.

### Fixes

- Fix `date` schema field query builder to work with arrays.
- Fix `if` on pages. When you open the `AposDocEditor` modal on pages, you now see an up to date view of the visible fields.
- Pass on complete annotation information for nested areas when adding or editing a nested widget using an external front, like Astro.
- We can now close the image modal in rich-text widgets when we click outside of the modal.
  The click on the cancel button now works too.
- Fixes the `clearLoginAttempts` method to work with the new `@apostrophecms/cache` module `delete` method.

## 3.60.1 (2023-12-06)

### Fixes

- corrected an issue where the use of the doc template library can result in errors at startup when
  replicating certain content to new locales. This was not a bug in the doc template library.
  Apostrophe was not invoking `findForEditing` where it should have.

## 3.60.0 (2023-11-29)

### Adds

- Add the possibility to add custom classes to notifications.
  Setting the `apos-notification--hidden` class will hide the notification, which can be useful when we only care about the event carried by it.
- Give the possibility to add horizontal rules from the insert menu of the rich text editor with the following widget option: `insert: [ 'horizontalRule' ]`.
  Improve also the UX to focus back the editor after inserting a horizontal rule or a table.

### Fixes

- The `render-widget` route now provides an `options` property on the widget, so that
  schema-level options of the widget are available to the external front end when
  rendering a newly added or edited widget in the editor. Note that when rendering a full page,
  this information is already available on the parent area: `area.options.widgets[widget.type]`
- Pages inserted directly in the published mode are now given a
  correct `lastPublishedAt` property, correcting several bugs relating
  to the page tree.
- A migration has been added to introduce `lastPublishedAt` wherever
  it is missing for existing pages.
- Fixed a bug that prevented page ranks from renumbering properly during "insert after" operations.
- Added a one-time migration to make existing page ranks unique among peers.
- Fixes conditional fields not being properly updated when switching items in array editor.
- The `beforeSend` event for pages and the loading of deferred widgets are now
  handled in `renderPage` with the proper timing so that areas can be annotated
  successfully for "external front" use.
- The external front now receives 100% of the serialization-friendly data that Nunjucks receives,
  including the `home` property etc. Note that the responsibility to avoid passing any nonserializable
  or excessively large data in `req.data` falls on the developer when choosing to use the
  `apos-external-front` feature.
- Wraps the group label in the expanded preview menu component in `$t()` to allow translation

## 3.59.1 (2023-11-14)

### Fixes

- Fix `if` and `requiredIf` fields inside arrays. With regard to `if`, this is a hotfix for a regression introduced in 3.59.0.

## 3.59.0 (2023-11-03)

### Changes

- Webpack warnings about package size during the admin UI build process have been turned off by default. Warnings are still enabled for the public build, where a large bundle can be problematic for SEO.

### Fixes

- Apostrophe warns you if you have more than one piece page for the same piece type and you have not overridden `chooseParentPage`
  to help Apostrophe decide which page is suitable as the `_url` of each piece. Beginning with this release, Apostrophe can recognize
  when you have chosen to do this via `extendMethods`, so that you can call `_super()` to fall back to the default implementation without
  receiving this warning. The default implementation still just returns the first page found, but always following the
  `_super()` pattern here opens the door to npm modules that `improve` `@apostrophecms/piece-page` to do something more
  sophisticated by default.
- `newInstance` always returns a reasonable non-null empty value for area and
  object fields in case the document is inserted without being passed through
  the editor, e.g. in a parked page like the home page. This simplifies
  the new external front feature.

### Adds

- An adapter for Astro is under development with support from Michelin.
  Starting with this release, adapters for external fronts, i.e. "back for front"
  frameworks such as Astro, may now be implemented more easily. Apostrophe recognizes the
  `x-requested-with: AposExternalFront` header and the `apos-external-front-key` header.
  If both are present and `apos-external-front-key` matches the `APOS_EXTERNAL_FRONT_KEY`
  environment variable, then Apostrophe returns JSON in place of a normal page response.
  This mechanism is also available for the `render-widget` route.
- Like `type`, `metaType` is always included in projections. This helps
  ensure that `apos.util.getManagerOf()` can be used on any object returned
  by the Apostrophe APIs.

## 3.58.1 (2023-10-18)

### Security

- Update `uploadfs` to guarantee users get a fix for a [potential security vulnerability in `sharp`](https://security.snyk.io/vuln/SNYK-JS-SHARP-5922108).
  This was theoretically exploitable only by users with permission to upload media to Apostrophe
- Remove the webpack bundle analyzer feature, which had been nonfunctional for some time, to address a harmless npm audit warning
- Note: there is one remaining `npm audit` warning regarding `postcss`. This is not a true vulnerability because only developers
  with access to the entire codebase can modify styles passed to `postcss` by Apostrophe, but we are working with upstream
  developers to determine the best steps to clear the warning

### Fixes

- Automatically add `type` to the projection only if there are no exclusions in the projection. Needed to prevent `Cannot do
exclusion on field in inclusion projection` error.

## 3.58.0 (2023-10-12)

### Fixes

- Ensure Apostrophe can make appropriate checks by always including `type` in the projection even if it is not explicitly listed.
- Never try to annotate a widget with permissions the way we annotate a document, even if the widget is simulating a document.
- The `areas` query builder now works properly when an array of area names has been specified.

### Adds

- Widget schema can now follow the parent schema via the similar to introduced in the `array` field type syntax (`<` prefix). In order a parent followed field to be available to the widget schema, the area field should follow it. For example, if area follows the root schema `title` field via `following: ['title']`, any field from a widget schema inside that area can do `following: ['<title']`.
- The values of fields followed by an `area` field are now available in custom widget preview Vue components (registered with widget option `options.widget = 'MyComponentPreview'`). Those components will also receive additional `areaField` prop (the parent area field definition object).
- Allows to insert attachments with a given ID, as well as with `docIds` and `archivedDocIds` to preserve related docs.
- Adds an `update` method to the attachment module, that updates the mongoDB doc and the associated file.
- Adds an option to the `http` `remote` method to allow receiving the original response from `node-fetch` that is a stream.

## 3.57.0 2023-09-27

### Changes

- Removes a 25px gap used to prevent in-context widget UI from overlapping with the admin bar
- Simplifies the way in-context widget state is rendered via modifier classes

### Adds

- Widgets detect whether or not their in-context editing UI will collide with the admin bar and adjust it appropriately.
- Italian translation i18n file created for the Apostrophe Admin-UI. Thanks to [Antonello Zanini](https://github.com/Tonel) for this contribution.
- Fixed date in piece type being displayed as current date in column when set as undefined and without default value. Thanks to [TheSaddestBread](https://github.com/AllanKoder) for this contribution.

### Fixes

- Bumped dependency on `oembetter` to ensure Vimeo starts working again
  for everyone with this release. This is necessary because Vimeo stopped
  offering oembed discovery meta tags on their video pages.

### Fixes

- The `118n` module now ignores non-JSON files within the i18n folder of any module and does not crash the build process.

## 3.56.0 (2023-09-13)

### Adds

- Add ability for custom tiptap extensions to access the options passed to rich text widgets at the area level.
- Add support for [npm workspaces](https://docs.npmjs.com/cli/v10/configuring-npm/package-json#workspaces) dependencies. A workspace dependency can now be used as an Apostrophe module even if it is not a direct dependency of the Apostrophe project. Only direct workspaces dependencies of the Apostrophe project are supported, meaning this will only work with workspaces set in the Apostrophe project. Workspaces set in npm modules are not supported, please use [`bundle`](https://v3.docs.apostrophecms.org/reference/module-api/module-overview.html#bundle) instead. For instance, I have an Apostrophe project called `website`. `website` is set with two [npm workspaces](https://docs.npmjs.com/cli/v10/using-npm/workspaces), `workspace-a` & `workspace-b`. `workspace-a` `package.json` contains a module named `blog` as a dependency. `website` can reference `blog` as enabled in the Apostrophe `modules` configuration.
- The actual invocation of `renderPageForModule` by the `sendPage` method of all modules has been
  factored out to `renderPage`, which is no longer deprecated. This provides a convenient override point
  for those who wish to substitute something else for Nunjucks or just wrap the HTML in a larger data
  structure. For consistent results, one might also choose to override the `renderWidget` and `render`
  methods of the `@apostrophecms/area` module, which are used to render content while editing.
  Thanks to Michelin for their support of this work.
- Add `@apostrophecms/rich-text-widget:lint-fix-figure` task to wrap text nodes in paragraph tags when next to figure tags. Figure tags are not valid children of paragraph tags.
- Add `@apostrophecms/rich-text-widget:remove-empty-paragraph` task to remove empty paragraphs from all existing rich-texts.

## 3.55.1 (2023-09-11)

### Fixes

- The structured logging for API routes now responds properly if an API route throws a `string` as an exception, rather than
  a politely `Error`-derived object with a `stack` property. Previously this resulted in an error message about the logging
  system itself, which was not useful for debugging the original exception.

## 3.55.0 (2023-08-30)

### Adds

- Add `publicApiCheckAsync` wrapper method (and use it internally) to allow for overrides to do async permission checks of REST APIs. This feature doesn't introduce any breaking changes because the default implementation still invokes `publicApiCheck` in case developers have overridden it.

### Fixes

- Refresh schema field with same name in `AposDocEditor` when the schema changes.
- Infer parent ID mode from the request when retrieving the parent (target) page to avoid `notfound`.
- Log the actual REST API error message and not the one meant for the user.
- Hide dash on autopublished pages title.

## 3.54.0 (2023-08-16)

### Adds

- Add `@apostrophecms/log` module to allow structured logging. All modules have `logDebug`, `logInfo`, `logWarn` and `logError` methods now. See the [documentation](https://v3.docs.apostrophecms.org/guide/logging.html) for more details.
- Add `@apostrophecms/settings` translations.
- Add the ability to have custom modals for batch operations.
- Add the possibility to display utility operations inside a 3-dots menu on the page manager, the same way it is done for the docs manager.
- Custom context operations now accept a `moduleIf` property, which tests options at the module level
  the same way that `if` tests properties of the document to determine if the operation should be
  offered for a particular document. Note that not all options are passed to the front end unless
  `getBrowserData` is extended to suit the need.
- Move Pages Manager modal business logic to a mixin.
- Add `column.extraWidth` option (number) for `AposTreeHeader.vue` to allow control over the tree cell width.
- Move `AposDocContextMenu.vue` business logic to a mixin.
- Move Pages Manager modal business logic to a mixin. Add `column.extraWidth` option (number) for `AposTreeHeader.vue` to allow control over the tree cell width.

### Changes

- Rename misleading `projection` parameter into `options` in `self.find` method signature for
  `@apostrophecms/any-doc-type`, `@apostrophecms/any-page-type` & `@apostrophecms/piece-type`.
  **This was never really a projection in A3,** so it is not a backwards compatibility issue.
- Hide save button during in-context editing if the document is autopublished.
- Beginning with this release, the correct `moduleName` for typical
  actions on the context document is automatically passed to the
  modal associated with a custom context operation, unless `moduleName`
  is explicitly specified. The `moduleName` parameter to `addContextOperation`
  is no longer required and should not be passed at all in most cases
  (just pass the object argument). If you do wish to specify a `moduleName`
  to override that prop given to the modal, then it is recommended to pass
  it as a `moduleName` property of the object, not as a separate argument.
  For backwards compatibility the two-argument syntax is still permitted.

### Fixes

- Resolved data integrity issue with certain page tree operations by inferring the best peer to position the page relative to rather
  than attempting to remember the most recent move operation.
- Fixes a downstream bug in the `getFieldsByCategory` method in the `AposEditorMixin.js` by checking for a property before accessing it.
- In Nunjucks templates, `data.url` now includes any sitewide and locale URL prefixes. This fixes local prefixing for pagination of piece-type index pages.
- Changes were detected in various fields such as integers, which caused the "Update" button to be active even when there was no actual modification in the doc.
- Fix a bug that prevented adding multiple operations in the same batch operation group.
- The `getTarget` method of the page module should use `findForEditing` to make sure it is able to see
  pages that would be filtered out of a public view by project level or npm module overrides.

## 3.53.0 (2023-08-03)

### Adds

- Accessibility improved for navigation inside modals and various UI elements.
  Pages/Docs Manager and Doc Editor modal now have better keyboard accessibility.
  They keep the focus on elements inside modals and give it back to their parent modal when closed.
  This implementation is evolving and will likely switch to use the `dialog` HTML element soon.
- Adds support for a new `if` property in `addContextOperation` in order to show or not a context operation based on the current document properties.
- Add `update-doc-fields` event to call `AposDocEditor.updateDocFields` method
- Add schema field `hidden` property to always hide a field
- Hide empty schema tabs in `AposDocEditor` when all fields are hidden due to `if` conditions
- The front end UI now respects the `_aposEditorModal` and `_aposAutopublish`
  properties of a document if present, and otherwise falls back to module
  configuration. This is a powerful addition to custom editor components
  for piece and page types, allowing "virtual piece types" on the back end that
  deal with many content types to give better hints to the UI.
- Respect the `_aposAutopublish` property of a document if present, otherwise
  fall back to module configuration.
- For convenience in custom editor components, pass the new prop `type`, the original type of the document being copied or edited.
- For better results in custom editor components, pass the prop `copyOfId`, which implies
  the custom editor should fetch the original itself by its means of choice.
  For backwards compatibility `copyOf` is still passed, but it may be an
  incomplete projection and should not be used in new code.
- Custom context operations now receive a `docId` prop, which should
  be used in preference to `doc` because `doc` may be an incomplete
  projection.
- Those creating custom context operations for documents can now
  specify both a `props` object for additional properties to be passed to
  their modal and a `docProps` object to map properties from the document
  to props of their choosing.
- Adds support to add context labels in admin bar.
- Adds support for admin UI language configuration in the `@apostrophecms/i18n` module. The new options allow control over the default admin UI language and configures the list of languages, that any individual logged in user can choose from. See the [documentation](https://v3.docs.apostrophecms.org/reference/modules/i18n.html) for more details.
- Adds `adminLocale` User field to allow users to set their preferred admin UI language, but only when the `@apostrophecms/i18n` is configured accordingly (see above).
- Adds `@apostrophecms/settings` module and a "Personal Settings" feature. See the [documentation](https://v3.docs.apostrophecms.org/reference/modules/settings.html) for more details.
- Adds `$and` operator on `addContextOperation` `if` property in order to check multiple fields before showing or hiding a context operation.

### Fixes

- `AposDocEditor` `onSave` method signature. We now always expect an object when a parameter is passed to the function to check
  the value of `navigate` flag.
- Fixes a problem in the rich text editor where the slash would not be deleted after item selectin from the insert menu.
- Modules that have a `public` or `i18n` subdirectory no longer generate a
  warning if they export no code.
- Clean up focus parent event handlers when components are destroyed. Prevents a slow degradation of performance while editing.
  Thanks to [Joshua N. Miller](https://github.com/jmiller-rise8).
- Fixes a visual discrepancy in the rich text editor where empty paragraphs would appear smaller in preview mode compared to edit mode.

### Changes

- To make life easier for module developers, modules that are `npm link`ed to
  the project no longer have to be listed in `package.json` as
  dependencies. To prevent surprises this is still a requirement for modules
  that are not symlinked.

## 3.52.0 (2023-07-06)

### Changes

- Foreign widget UI no longer uses inverted theme styles.

### Adds

- Allows users to double-click a nested widget's breadcrumb entry and open its editor.
- Adds support for a new `conditions` property in `addContextOperation` and validation of `addContextOperation` configuration.

### Fixes

- The API now allows the user to create a page without defining the page target ID. By default it takes the Home page.
- Users are no longer blocked from saving documents when a field is hidden
  by an `if` condition fails to satisfy a condition such as `min` or `max`
  or is otherwise invalid. Instead the invalid value is discarded for safety.
  Note that `required` has always been ignored when an `if` condition is not
  satisfied.
- Errors thrown in `@apostrophecms/login:afterSessionLogin` event handlers are now properly passed back to Passport as such, avoiding a process restart.

## 3.51.1 (2023-06-23)

## Fixes

- Fix a regression introduced in 3.51.0 - conditional fields work again in the array editor dialog box.

## 3.51.0 (2023-06-21)

### Adds

- Items can now be added to the user's personal menu in the
  admin bar, alongside the "Log Out" option. To do so, specify
  the `user: true` option when calling `self.apos.adminBar.add`.
  This should be reserved for items that manage personal settings.
- When duplicating another document, the `_id` properties of
  array items, widgets and areas are still regenerated to ensure
  uniqueness across documents. However, an `_originalId` property
  is now available for reference while the document remains in memory.
  This facilitates change detection within array items in
  `beforeSave` handlers and the like.
- Adds the possibility to add custom admin bars via the `addBar()` method from the `admin-bar` module.
- Adds support for conditional fields within `array` and `object` field schema. See the [documentation](https://v3.docs.apostrophecms.org/guide/conditional-fields/) for more information.

### Fixes

- Uses `findForEditing` method in the page put route.
- The "Duplicate" option in the page or piece manager now correctly duplicates the
  entire document. This was a regression introduced in 3.48.0. The "Duplicate" option
  in the editor dialog box always worked correctly.

### Changes

- Browser URL now changes to reflect the slug of the document according to the mode that is being viewed.

## 3.50.0 (2023-06-09)

### Adds

- As a further fix for issues that could ensue before the improvements
  to locale renaming support that were released in 3.49.0, an
  `@apostrophecms/page:reattach` task has been added. This command line task
  takes the `_id` or `slug` of a page and reattaches it to the page tree as
  the last child of the home page, even if page tree data for that page
  is corrupted. You may wish to use the `--new-slug` and `--locale` options. This task should not
  be needed in normal circumstances.

## 3.49.0 (2023-06-08)

### Changes

- Updates area UX to not display Add Content controls when a widget is focused.
- Updates area UX to unfocus widget on esc key.
- Updates widget UI to use dashed outlines instead of borders to indicate bounds.
- Updates UI for Insert Menu.
- Updates Insert Menu UX to allow mid-node insertion.
- Rich Text Widget's Insert components are now expected to emit `done` and `cancel` for proper RT cleanup. `close` still supported for BC, acts as `done`.
- Migrated the business logic of the login-related Vue components to external mixins, so that the templates and styles can be overridden by
  copying the component `.vue` file to project level without copying all of the business logic. If you have already copied the components to style them,
  we encourage you to consider replacing your `script` tag with the new version, which just imports the mixin, so that fixes we make there will be
  available in your project.

### Adds

- Adds keyboard accessibility to Insert menu.
- Adds regex pattern feature for string fields.
- Adds `pnpm` support. Introduces new optional Apostrophe root configuration `pnpm` to force opt-in/out when auto detection fails. See the [documentation](https://v3.docs.apostrophecms.org/guide/using-pnpm.html) for more details.
- Adds a warning if database queries involving relationships
  are made before the last `apostrophe:modulesRegistered` handler has fired.
  If you need to call Apostrophe's `find()` methods at startup,
  it is best to wait for the `@apostrophecms/doc:beforeReplicate` event.
- Allow `@` when a piece is a template and `/@` for page templates (doc-template-library module).
- Adds a `prefix` option to the http frontend util module.
  If explicitly set to `false`, prevents the prefix from being automatically added to the URL,
  when making calls with already-prefixed URLs for instance.
- Adds the `redirectToFirstLocale` option to the `i18n` module to prevent users from reaching a version of their site that would not match any locale when requesting the site without a locale prefix in the URL.
- If just one instance of a piece type should always exist (per locale if localized), the
  `singletonAuto` option may now be set to `true` or to an object with a `slug` option in
  order to guarantee it. This implicitly sets `singleton: true` as well. This is now used
  internally by `@apostrophecms/global` as well as the optional `@apostrophecms-pro/palette` module.

### Fixes

- Fix 404 error when viewing/editing a doc which draft has a different version of the slug than the published one.
- Fixed a bug where multiple home pages can potentially be inserted into the database if the
  default locale is renamed. Introduced the `async apos.doc.bestAposDocId(criteria)` method to
  help identify the right `aposDocId` when inserting a document that might exist in
  other locales.
- Fixed a bug where singletons like the global doc might not be inserted at all if they
  exist under the former name of the default locale and there are no other locales.

## 3.48.0 (2023-05-26)

### Adds

- For performance, add `apos.modules['piece-type']getManagerApiProjection` method to reduce the amount of data returned in the manager
  modal. The projection will contain the fields returned in the method in addition to the existing manager modal
  columns.
- Add `apos.schema.getRelationshipQueryBuilderChoicesProjection` method to set the projection used in
  `apos.schema.relationshipQueryBuilderChoices`.
- Rich-text inline images now copies the `alt` attribute from the original image from the Media Library.

### Changes

- Remove `stripPlaceholderBrs` and `restorePlaceholderBrs` from `AposRichTextWidgetEditor.vue` component.
- Change tiptap `Gapcursor` display to use a vertical blinking cursor instead of an horizontal cursor, which allow users to add text before and after inline images and tables.
- You can set `max-width` on `.apos-rich-text-toolbar__inner` to define the width of the rich-text toolbar. It will now
  flow on multiple lines if needed.
- The `utilityRail` prop of `AposSchema` now defaults to `false`, removing
  the need to explicitly pass it in almost all contexts.
- Mark `apos.modules['doc-type']` methods `getAutocompleteTitle`, `getAutocompleteProjection` and `autocomplete` as
  deprecated. Our admin UI does not use them, it uses the `autocomplete('...')` query builder.
  More info at <https://v3.docs.apostrophecms.org/reference/query-builders.html#autocomplete>'.
- Print a warning with a clear explanation if a module's `index.js` file contains
  no `module.exports` object (often due to a typo), or it is empty.

### Fixes

- Now errors and exits when a piece-type or widget-type module has a field object with the property `type`. Thanks to [NuktukDev](https://github.com/nuktukdev) for this contribution.
- Add a default page type value to prevent the dropdown from containing an empty value.

## 3.47.0 (2023-05-05)

### Changes

- Since Node 14 and MongoDB 4.2 have reached their own end-of-support dates,
  we are **no longer supporting them for A3.** Note that our dependency on
  `jsdom` 22 is incompatible with Node 14. Node 16 and Node 18 are both
  still supported. However, because Node 16 reaches its
  end-of-life date quite soon (September), testing and upgrading directly
  to Node 18 is strongly recommended.
- Updated `sluggo` to version 1.0.0.
- Updated `jsdom` to version `22.0.0` to address an installation warning about the `word-wrap` module.

### Fixes

- Fix `extendQueries` to use super pattern for every function in builders and methods (and override properties that are not functions).

## 3.46.0 (2023-05-03)

### Fixes

- Adding or editing a piece no longer immediately refreshes the main content area if a widget editor is open. This prevents interruption of the widget editing process
  when working with the `@apostrophecms/ai-helper` module, and also helps in other situations.
- Check that `e.doc` exists when handling `content-changed` event.
- Require updated `uploadfs` version with no dependency warnings.

### Adds

- Allow sub-schema fields (array and object) to follow parent schema fields using the newly introduced `following: '<parentField'` syntax, where the starting `<` indicates the parent level. For example `<parentField` follows a field in the parent level, `<<grandParentField` follows a field in the grandparent level, etc. The change is fully backward compatible with the current syntax for following fields from the same schema level.

### Changes

- Debounce search to prevent calling search on every key stroke in the manager modal.
- Various size and spacing adjustments in the expanded Add Content modal UI

## 3.45.1 (2023-04-28)

### Fixes

- Added missing styles to ensure consistent presentation of the rich text insert menu.
- Fixed a bug in which clicking on an image in the media manager would close the "insert
  image" dialog box.
- Update `html-to-text` package to the latest major version.

## 3.45.0 (2023-04-27)

### Adds

- Rich text widgets now support the `insert` option, an array
  which currently may contain the strings `image` and `table` in order to add a
  convenient "insert menu" that pops up when the slash key is pressed.
  This provides a better user experience for rich text features that shouldn't
  require that the user select existing text before using them.
- Auto expand inline array width if needed using `width: max-content` in the admin UI.
- The "browse" button is now available when selecting pages and pieces
  to link to in the rich text editor.
- The "browse" button is also available when selecting inline images
  in the rich text editor.
- Images are now previewed in the relationship field's compact list view.
- The new `apos-refreshing` Apostrophe bus event can be used to prevent
  Apostrophe from refreshing the main content zone of the page when images
  and pieces are edited, by clearing the `refresh` property of the object
  passed to the event.
- To facilitate custom click handlers, an `apos.modal.onTopOf(el1, el2)` function is now
  available to check whether an element is considered to be "on top of" another element in
  the modal stack.

### Changes

- The `v-click-outside-element` Vue directive now understands that modals "on top of"
  an element should be considered to be "inside" the element, e.g. clicks on them
  shouldn't close the link dialog etc.

### Fixes

- Fix various issues on conditional fields that were occurring when adding new widgets with default values or selecting a falsy value in a field that has a conditional field relying on it.
  Populate new or existing doc instances with default values and add an empty `null` choice to select fields that do not have a default value (required or not) and to the ones configured with dynamic choices.
- Rich text widgets save more reliably when many actions are taken quickly just before save.
- Fix an issue in the `oembed` field where the value was kept in memory after cancelling the widget editor, which resulted in saving the value if the widget was nested and the parent widget was saved.
  Also improve the `oembed` field UX by setting the input as `readonly` rather than `disabled` when fetching the video metadata, in order to avoid losing its focus when typing.

## 3.44.0 (2023-04-13)

### Adds

- `checkboxes` fields now support a new `style: 'combobox'` option for a better multiple-select experience when there
  are many choices.
- If the new `guestApiAccess` option is set to `true` for a piece type or for `@apostrophecms/page`,
  Apostrophe will allow all logged-in users to access the GET-method REST APIs of that
  module, not just users with editing privileges, even if `publicApiProjection` is not set.
  This is useful when the goal is to allow REST API access to "guest" users who have
  project-specific reasons to fetch access content via REST APIs.
- `test-lib/utils.js` has new `createUser` and `loginAs` methods for the convenience of
  those writing mocha tests of Apostrophe modules.
- `batchOperations` permissions: if a `permission` property is added to any entry in the `batchOperations` cascade of a piece-type module, this permission will be checked for every user. See `batchOperations` configuration in `modules/@apostrophecms/piece-type/index.js`. The check function `checkBatchOperationsPermissions` can be extended. Please note that this permission is checked only to determine whether to offer the operation.

### Fixes

- Fix child page slug when title is deleted

## 3.43.0 (2023-03-29)

### Adds

- Add the possibility to override the default "Add Item" button label by setting the `itemLabel` option of an `array` field.
- Adds `touch` task for every piece type. This task invokes `update` on each piece, which will execute all of the same event handlers that normally execute when a piece of that type is updated. Example usage: `node app article:touch`.

### Fixes

- Hide the suggestion help from the relationship input list when the user starts typing a search term.
- Hide the suggestion hint from the relationship input list when the user starts typing a search term except when there are no matches to display.
- Disable context menu for related items when their `relationship` field has no sub-[`fields`](https://v3.docs.apostrophecms.org/guide/relationships.html#providing-context-with-fields) configured.
- Logic for checking whether we are running a unit test of an external module under mocha now uses `includes` for a simpler, safer test that should be more cross-platform.

## 3.42.0 (2023-03-16)

### Adds

- You can now set `style: table` on inline arrays. It will display the array as a regular HTML table instead of an accordion.
  See the [array field documentation](https://v3.docs.apostrophecms.org/reference/field-types/array.html#settings) for more information.
- You can now set `draggable: false` on inline arrays. It will disable the drag and drop feature. Useful when the order is not significant.
  See the [array field documentation](https://v3.docs.apostrophecms.org/reference/field-types/array.html#settings) for more information.
- You can now set the label and icon to display on inline arrays when they are empty.
  See the [array field documentation](https://v3.docs.apostrophecms.org/reference/field-types/array.html#whenEmpty) for more information.
- We have added a new and improved suggestion UI to relationship fields.
- The `utilityOperations` feature of piece types now supports additional properties:
  `relationship: true` (show the operation only when editing a relationship), `relationship: false` (never show
  the operation when editing a relationship), `button: true`, `icon` and `iconOnly: true`.
  When `button: true` is specified, the operation appears as a standalone button rather than
  being tucked away in the "more" menu.
- In addition, `utilityOperations` can now specify `eventOptions` with an `event` subproperty
  instead of `modalOptions`. This is useful with the new `edit` event (see below).
- Those extending our admin UI on the front end can now open a modal to create or edit a page or piece by calling
  `await apos.doc.edit({ type: 'article' })` (the type here is an example). To edit an existing document add an
  `_id` property. To copy an existing document (like our "duplicate" feature) add a `copyOf`
  property. When creating new pages, `type` can be sent to `@apostrophecms/page` for convenience
  (note that the `type` property does not override the default or current page type in the editor).
- The `edit` Apostrophe event is now available and takes an object with the same properties
  as above. This is useful when configuring `utilityOperations`.
- The `content-changed` Apostrophe event can now be emitted with a `select: true` property. If a
  document manager for the relevant content type is open, it will attempt to add the document to the
  current selection. Currently this works best with newly inserted documents.
- Localized strings in the admin UI can now use `$t(key)` to localize a string inside
  an interpolated variable. This was accomplished by setting `skipOnVariables` to false
  for i18next, solely on the front end for admin UI purposes.
- The syntax of the method defined for dynamic `choices` now accepts a module prefix to get the method from, and the `()` suffix.
  This has been done for consistency with the external conditions syntax shipped in the previous release. See the documentation for more information.
- Added the `viewPermission` property of schema fields, and renamed `permission` to `editPermission` (with backwards
  compatibility) for clarity. You can now decide if a schema field requires permissions to be visible or editable.
  See the documentation for more information.
- Display the right environment label on login page. By default, based on `NODE_ENV`, overriden by `environmentLabel` option in `@apostrophecms/login` module. The environment variable `APOS_ENV_LABEL` will override this. Note that `NODE_ENV` should generally only be set to `development` (the default) or `production` as many Node.js modules opt into optimizations suitable for all deployed environments when it is set to `production`. This is why we offer the separate `APOS_ENV_LABEL` variable.

### Fixes

- Do not log unnecessary "required" errors for hidden fields.
- Fixed a bug that prevented "Text Align" from working properly in the rich text editor in certain cases.
- Fix typo in `@apostrophecms/doc-type` and `@apostrophecms/submitted-drafts` where we were using `canCreate` instead of `showCreate` to display the `Create New` button or showing the `Copy` button in `Manager` modals.
- Send external condition results in an object so that numbers are supported as returned values.

## 3.41.1 (2023-03-07)

No changes. Publishing to make sure 3.x is tagged `latest` in npm, rather than 2.x.

## 3.41.0 (2023-03-06)

### Adds

- Handle external conditions to display fields according to the result of a module method, or multiple methods from different modules.
  This can be useful for displaying fields according to the result of an external API or any business logic run on the server. See the documentation for more information.

### Fixes

- Replace `deep-get-set` dependency with `lodash`'s `get` and `set` functions to fix the [Prototype Pollution in deep-get-set](https://github.com/advisories/GHSA-mjjj-6p43-vhhv) vulnerability. There was no actual vulnerability in Apostrophe due to the way the module was actually used, and this was done to address vulnerability scan reports.
- The "soft redirects" for former URLs of documents now work better with localization. Thanks to [Waldemar Pankratz](https://github.com/waldemar-p).
- Destroy `AreaEditor` Vue apps when the page content is refreshed in edit mode. This avoids a leak of Vue apps components being recreated while instances of old ones are still alive.

### Security

- Upgrades passport to the latest version in order to ensure session regeneration when logging in or out. This adds additional security to logins by mitigating any risks due to XSS attacks. Apostrophe is already robust against XSS attacks. For passport methods that are internally used by Apostrophe everything is still working. For projects that are accessing the passport instance directly through `self.apos.login.passport`, some verifications may be necessary to avoid any compatibility issue. The internally used methods are `authenticate`, `use`, `serializeUser`, `deserializeUser`, `initialize`, `session`.

## 3.40.1 (2023-02-18)

- No code change. Patch level bump for package update.

## 3.40.0 (2023-02-17)

### Adds

- For devops purposes, the `APOS_BASE_URL` environment variable is now respected as an override of the `baseUrl` option.

### Fixes

- Do not display shortcut conflicts at startup if there are none.
- Range field correctly handles the `def` attribute set to `0` now. The `def` property will be used when the field has no value provided; a value going over the max or below the min threshold still returns `null`.
- `select` fields now work properly when the `value` of a choice is a boolean rather than a string or a number.

## 3.39.2 (2023-02-03)

### Fixes

- Hotfix for a backwards compatibility break in webpack that triggered a tiptap bug. The admin UI build will now succeed as expected.

## 3.39.1 (2023-02-02)

### Fixes

- Rescaling cropped images with the `@apostrophecms/attachment:rescale` task now works correctly. Thanks to [Waldemar Pankratz](https://github.com/waldemar-p) for this contribution.

## 3.39.0 (2023-02-01)

### Adds

- Basic support for editing tables by adding `table` to the rich text toolbar. Enabling `table` allows you to create tables, including `td` and `th` tags, with the ability to merge and split cells. For now the table editing UI is basic, all of the functionality is there but we plan to add more conveniences for easy table editing soon. See the "Table" dropdown for actions that are permitted based on the current selection.
- `superscript` and `subscript` may now be added to the rich text widget's `toolbar` option.
- Early beta-quality support for adding inline images to rich text, by adding `image` to the rich text toolbar. This feature works reliably, however the UI is not mature yet. In particular you must search for images by typing part of the title. We will support a proper "browse" experience here soon. For good results you should also configure the `imageStyles` option. You will also want to style the `figure` tags produced. See the documentation for more information.
- Support for `div` tags in the rich text toolbar, if you choose to include them in `styles`. This is often necessary for A2 content migration and can potentially be useful in new work when combined with a `class` if there is no suitable semantic block tag.
- The new `@apostrophecms/attachment:download-all --to=folder` command line task is useful to download all of your attachments from an uploadfs backend other than local storage, especially if you do not have a more powerful "sync" utility for that particular storage backend.
- A new `loadingType` option can now be set for `image-widget` when configuring an `area` field. This sets the `loading` attribute of the `img` tag, which can be used to enable lazy loading in most browsers. Thanks to [Waldemar Pankratz](https://github.com/waldemar-p) for this contribution.
- Two new module-level options have been added to the `image-widget` module: `loadingType` and `size`. These act as fallbacks for the same options at the area level. Thanks to [Waldemar Pankratz](https://github.com/waldemar-p) for this contribution.

### Fixes

- Adding missing require (`bluebird`) and fallback (`file.crops || []`) to `@apostrophecms/attachment:rescale`-task

## 3.38.1 (2023-01-23)

### Fixes

- Version 3.38.0 introduced a regression that temporarily broke support for user-edited content in locales with names like `de-de` (note the lowercase country name). This was inadvertently introduced in an effort to improve support for locale fallback when generating static translations of the admin interface. Version 3.38.1 brings back the content that temporarily appeared to be missing for these locales (it was never removed from the database), and also achieves the original goal. **However, if you created content for such locales using `3.38.0` (released five days ago) and wish to keep that content,** rather than reverting to the content from before `3.38.0`, see below.

### Adds

- The new `i18n:rename-locale` task can be used to move all content from one locale name to another, using the `--old` and `--new` options. By default, any duplicate keys for content existing in both locales will stop the process. However you can specify which content to keep in the event of a duplicate key error using the `--keep=localename` option. Note that the value of `--new` should match the a locale name that is currently configured for the `@apostrophecms/i18n` module.

Example:

```
# If you always had de-de configured as a locale, but created
# a lot of content with Apostrophe 3.38.0 which incorrectly stored
# it under de-DE, you can copy that content. In this case we opt
# to keep de-de content in the event of any conflicts
node app @apostrophecms/i18n:rename-locale --old=de-DE --new=de-de --keep=de-de
```

## 3.38.0 (2023-01-18)

### Adds

- Emit a `beforeSave` event from the `@apostrophecms:notification` module, with `req` and the `notification` as arguments, in order to give the possibility to override the notification.
- Emit a `beforeInsert` event from the `@apostrophecms:attachment` module, with `req` and the `doc` as arguments, in order to give the possibility to override the attachment.
- Emit a `beforeSaveSafe` event from the `@apostrophecms:user` module, with `req`, `safeUser` and `user` as arguments, in order to give the possibility to override properties of the `safeUser` object which contains password hashes and other information too sensitive to be stored in the aposDocs collection.
- Automatically convert failed uppercase URLs to their lowercase version - can be disabled with `redirectFailedUpperCaseUrls: false` in `@apostrophecms/page/index.js` options. This only comes into play if a 404 is about to happen.
- Automatically convert country codes in locales like `xx-yy` to `xx-YY` before passing them to `i18next`, which is strict about uppercase country codes.
- Keyboard shortcuts conflicts are detected and logged on to the terminal.

### Fixes

- Invalid locales passed to the i18n locale switching middleware are politely mapped to 400 errors.
- Any other exceptions thrown in the i18n locale switching middleware can no longer crash the process.
- Documents kept as the `previous` version for undo purposes were not properly marked as such, breaking the public language switcher in some cases. This was fixed and a migration was added for existing data.
- Uploading an image in an apostrophe area with `minSize` requirements will not trigger an unexpected error anymore. If the image is too small, a notification will be displayed with the minimum size requirements. The `Edit Image` modal will now display the minimum size requirements, if any, above the `Browse Images` field.
- Some browsers saw the empty `POST` response for new notifications as invalid XML. It will now return an empty JSON object with the `Content-Type` set to `application/json`.

## 3.37.0 (2023-01-06)

### Adds

- Dynamic choice functions in schemas now also receive a data object with their original doc id for further inspection by your function.
- Use `mergeWithCustomize` when merging extended source Webpack configuration. Introduce overideable asset module methods `srcCustomizeArray` and `srcCustomizeObject`, with reasonable default behavior, for fine tuning Webpack config arrays and objects merging. More info - [the Webpack mergeWithCustomize docs](https://github.com/survivejs/webpack-merge#mergewithcustomize-customizearray-customizeobject-configuration--configuration)
- The image widget now accepts a `placeholderImage` option that works like `previewImage` (just specify a file extension, like `placeholderImage: 'jpg'`, and provide the file `public/placeholder.jpg` in the module). The `placeholderUrl` option is still available for backwards compatibility.

### Fixes

- `docId` is now properly passed through array and object fields and into their child schemas.
- Remove module `@apostrophecms/polymorphic-type` name alias `@apostrophecms/polymorphic`. It was causing warnings
  e.g. `A permission.can() call was made with a type that has no manager: @apostrophecms/polymorphic-type`.
- The module `webpack.extensions` configuration is not applied to the core Admin UI build anymore. This is the correct and intended behavior as explained in the [relevant documentation](https://v3.docs.apostrophecms.org/guide/webpack.html#extending-webpack-configuration).
- The `previewImage` option now works properly for widget modules loaded from npm and those that subclass them. Specifically, the preview image may be provided in the `public/` subdirectory of the original module, the project-level configuration of it, or a subclass.

## 3.36.0 (2022-12-22)

### Adds

- `shortcut` option for piece modules, allowing easy re-mapping of the manager command shortcut per module.

### Fixes

- Ensure there are no conflicting command shortcuts for the core modules.

## 3.35.0 (2022-12-21)

### Adds

- Introduced support for linking directly to other Apostrophe documents in a rich text widget. The user can choose to link to a URL, or to a page. Linking to various piece types can also be enabled with the `linkWithType` option. This is equivalent to the old `apostrophe-rich-text-permalinks` module but is included in the core in A3. See the [documentation](https://v3.docs.apostrophecms.org/guide/core-widgets.html#rich-text-widget) for details.
- Introduced support for the `anchor` toolbar control in the rich text editor. This allows named anchors to be inserted. These are rendered as `span` tags with the given `id` and can then be linked to via `#id`, providing basic support for internal links. HTML 4-style named anchors in legacy content (`name` on `a` tags) are automatically migrated upon first edit.
- German translation i18n file created for the Apostrophe Admin-UI. Thanks to [Noah Gysin](https://github.com/NoahGysin) for this contribution.
- Introduced support for keyboard shortcuts in admin UI. Hitting `?` will display the list of available shortcuts. Developpers can define their own shortcuts by using the new `@apostrophecms/command-menu` module and the `commands` property. Please check the [keyboard shortcut documentation](https://v3.docs.apostrophecms.org/guide/command-menu.html) for more details.

### Fixes

- The `bulletList` and `orderedList` TipTap toolbar items now work as expected.
- When using the autocomplete/typeahead feature of relationship fields, typing a space at the start no longer results in an error.
- Replace [`credential`](https://www.npmjs.com/package/credential) package with [`credentials`](https://www.npmjs.com/package/credentials) to fix the [`mout` Prototype Pollution vulnerability](https://cve.mitre.org/cgi-bin/cvename.cgi?name=CVE-2020-7792). There was no actual vulnerability in Apostrophe or credential due to the way the module was actually used, and this was done to address vulnerability scan reports.
- Added a basic implementation of the missing "Paste from Clipboard" option to Expanded Widget Previews.

## 3.34.0 (2022-12-12)

### Fixes

- Nested areas work properly in widgets that have the `initialModal: false` property.
- Apostrophe's search index now properly incorporates most string field types as in A2.

### Adds

- Relationships load more quickly.
- Parked page checks at startup are faster.
- Tasks to localize and unlocalize piece type content (see `node app help [yourModuleName]:localize` and `node app help [yourModuleName]:unlocalize`).

## 3.33.0 (2022-11-28)

### Adds

- You can now set `inline: true` on schema fields of type `array`. This displays a simple editing interface in the context of the main dialog box for the document in question, avoiding the need to open an additional dialog box. Usually best for cases with just one field or just a few. If your array field has a large number of subfields the default behavior (`inline: false`) is more suitable for your needs. See the [array field](https://v3.docs.apostrophecms.org/reference/field-types/array.html) documentation for more information.
- Batch feature for publishing pieces.
- Add extensibility for `rich-text-widget` `defaultOptions`. Every key will now be used in the `AposRichTextWidgetEditor`.

### Fixes

- Prior to this release, widget templates that contained areas pulled in from related documents would break the ability to add another widget beneath.
- Validation of object fields now works properly on the browser side, in addition to server-side validation, resolving UX issues.
- Provisions were added to prevent any possibility of a discrepancy in relationship loading results under high load. It is not clear whether this A2 bug was actually possible in A3.

## 3.32.0 (2022-11-09)

### Adds

- Adds Reset Password feature to the login page. Note that the feature must be enabled and email delivery must be properly configured. See the [documentation](https://v3.docs.apostrophecms.org/reference/modules/login.html) for more details.
- Allow project-level developer to override bundling decisions by configuring the `@apostrophecms/asset` module. Check the [module documentation](https://v3.docs.apostrophecms.org/reference/modules/asset.html#options) for more information.

### Fixes

- Query builders for regular select fields have always accepted null to mean "do not filter on this property." Now this also works for dynamic select fields.
- The i18n UI state management now doesn't allow actions while it's busy.
- Fixed various localization bugs in the text of the "Update" dropdown menu.
- The `singleton: true` option for piece types now automatically implies `showCreate: false`.
- Remove browser console warnings by handling Tiptap Editor's breaking changes and duplicated plugins.
- The editor modal now allocates more space to area fields when possible, resolving common concerns about editing large widgets inside the modal.

## 3.31.0 (2022-10-27)

### Adds

- Adds `placeholder: true` and `initialModal: false` features to improve the user experience of adding widgets to the page. Checkout the [Widget Placeholders documentation](https://v3.docs.apostrophecms.org/guide/areas-and-widgets.html#adding-placeholder-content-to-widgets) for more detail.

### Fixes

- When another user is editing the document, the other user's name is now displayed correctly.

## 3.30.0 (2022-10-12)

### Adds

- New `APOS_LOG_ALL_ROUTES` environment variable. If set, Apostrophe logs information about all middleware functions and routes that are executed on behalf of a particular URL.
- Adds the `addFileGroups` option to the `attachment` module. Additionally it exposes a new method, `addFileGroup(group)`. These allow easier addition of new file groups or extension of the existing groups.

### Fixes

- Vue 3 may now be used in a separate webpack build at project level without causing problems for the admin UI Vue 2 build.
- Fixes `cache` module `clear-cache` CLI task message
- Fixes help message for `express` module `list-routes` CLI task

## 3.29.1 (2022-10-03)

### Fixes

- Hotfix to restore Node 14 support. Of course Node 16 is also supported.

## 3.29.0 (2022-10-03)

### Adds

- Areas now support an `expanded: true` option to display previews for widgets. The Expanded Widget Preview Menu also supports grouping and display columns for each group.
- Add "showQuery" in piece-page-type in order to override the query for the "show" page as "indexQuery" does it for the index page

### Fixes

- Resolved a bug in which users making a password error in the presence of pre-login checks such as a CAPTCHA were unable to try again until they refreshed the page.

## 3.28.1 (2022-09-15)

### Fixes

- `AposInputBoolean` can now be `required` and have the value `false`.
- Schema fields containing boolean filters can now list both `yes` and `no` choices according to available values in the database.
- Fix attachment `getHeight()` and `getWidth()` template helpers by changing the assignment of the `attachment._crop` property.
- Change assignment of `attachment._focalPoint` for consistency.

## 3.28.0 (2022-08-31)

### Fixes

- Fix UI bug when creating a document via a relationship.

### Adds

- Support for uploading `webp` files for display as images. This is supported by all current browsers now that Microsoft has removed IE11. For best results, you should run `npm update` on your project to make sure you are receiving the latest release of `uploadfs` which uses `sharp` for image processing. Thanks to [Isaac Preston](https://github.com/ixc7) for this addition.
- Clicking outside a modal now closes it, the same way the `Escape` key does when pressed.
- `checkboxes` fields now support `min` and `max` properties. Thanks to [Gabe Flores](https://github.com/gabeflores-appstem).

## 3.27.0 (2022-08-18)

### Adds

- Add `/grid` `POST` route in permission module, in addition to the existing `GET` one.
- New utility script to help find excessively heavy npm dependencies of apostrophe core.

### Changes

- Extract permission grid into `AposPermissionGrid` vue component.
- Moved `stylelint` from `dependencies` to `devDependencies`. The benefit may be small because many projects will depend on `stylelint` at project level, but every little bit helps install speed, and it may make a bigger difference if different major versions are in use.

## 3.26.1 (2022-08-06)

### Fixes

Hotfix: always waits for the DOM to be ready before initializing the Apostrophe Admin UI. `setTimeout` alone might not guarantee that every time. This issue has apparently become more frequent in the latest versions of Chrome.

- Modifies the `login` module to return an empty object in the API session cookie response body to avoid potential invalid JSON error if `response.json()` is retrieved.

## 3.26.0 (2022-08-03)

### Adds

- Tasks can now be registered with the `afterModuleReady` flag, which is more useful than `afterModuleInit` because it waits for the module to be more fully initialized, including all "improvements" loaded via npm. The original `afterModuleInit` flag is still supported in case someone was counting on its behavior.
- Add `/grid` `POST` route in permission module, in addition to the existing `GET` one, to improve extensibility.
- `@apostrophecms/express:list-routes` command line task added, to facilitate debugging.

### Changes

- Since Microsoft has ended support for IE11 and support for ES5 builds is responsible for a significant chunk of Apostrophe's installation time, the `es5: true` option no longer produces an IE11 build. For backwards compatibility, developers will receive a warning, but their build will proceed without IE11 support. IE11 ES5 builds can be brought back by installing the optional [@apostrophecms/asset-es5](https://github.com/apostrophecms/asset-es5) module.

### Fixes

- `testModule: true` works in unit tests of external Apostrophe modules again even with modern versions of `mocha`, thanks to [Amin Shazrin](https://github.com/ammein).
- `getObjectManager` is now implemented for `Object` field types, fixing a bug that prevented the use of areas found in `object` schema fields within templates. Thanks to [James R T](https://github.com/jamestiotio).

## 3.25.0 (2022-07-20)

### Adds

- `radio` and `checkboxes` input field types now support a server side `choices` function for supplying their `choices` array dynamically, just like `select` fields do. Future custom field types can opt into this functionality with the field type flag `dynamicChoices: true`.

### Fixes

- `AposSelect` now emits values on `change` event as they were originally given. Their values "just work" so you do not have to think about JSON anymore when you receive it.
- Unpinned tiptap as the tiptap team has made releases that resolve the packaging errors that caused us to pin it in 3.22.1.
- Pinned `vue-loader` to the `15.9.x` minor release series for now. The `15.10.0` release breaks support for using `npm link` to develop the `apostrophe` module itself.
- Minimum version of `sanitize-html` bumped to ensure a potential denial-of-service vector is closed.

## 3.24.0 (2022-07-06)

### Adds

- Handle `private: true` locale option in i18n module, preventing logged out users from accessing the content of a private locale.

### Fixes

- Fix missing title translation in the "Array Editor" component.
- Add `follow: true` flag to `glob` functions (with `**` pattern) to allow registering symlink files and folders for nested modules
- Fix disabled context menu for relationship fields editing ([#3820](https://github.com/apostrophecms/apostrophe/issues/3820))
- In getReq method form the task module, extract the right `role` property from the options object.
- Fix `def:` option in `array` fields, in order to be able to see the default items in the array editor modal

## 3.23.0 (2022-06-22)

### Adds

- Shared Drafts: gives the possibility to share a link which can be used to preview the draft version of page, or a piece `show` page.
- Add `Localize` option to `@apostrophecms/image`. In Edit mode the context bar menu includes a "Localize" option to start cloning this image into other locales.

### Fixes

- Update `sass` to [`1.52.3`+](https://github.com/sass/dart-sass/pull/1713) to prevent the error `RangeError: Invalid value: Not in inclusive range 0..145: -1`. You can now fix that by upgrading with `npm update`. If it does not immediately clear up the issue in development, try `node app @apostrophecms/asset:clear-cache`.
- Fix a potential issue when URLs have a query string, in the `'@apostrophecms/page:notFound'` handler of the `soft-redirect` module.

## 3.22.1 (2022-06-17)

- Hotfix: temporarily pin versions of tiptap modules to work around packaging error that breaks import of the most recent releases. We will unpin as soon as this is fixed upstream. Fixes a bug where `npm update` would fail for A3 projects.

## 3.22.0 (2022-06-08)

### Adds

- Possibility to pass options to webpack extensions from any module.

### Fixes

- Fix a Webpack cache issue leading to modules symlinked in `node_modules` not being rebuilt.
- Fixes login maximum attempts error message that wasn't showing the plural when lockoutMinutes is more than 1.
- Fixes the text color of the current array item's slat label in the array editor modal.
- Fixes the maximum width of an array item's slat label so as to not obscure the Remove button in narrow viewports.
- If an array field's titleField option is set to a select field, use the selected option's label as the slat label rather its value.
- Disable the slat controls of the attachment component while uploading.
- Fixes bug when re-attaching the same file won't trigger an upload.
- AposSlat now fully respects the disabled state.

## 3.21.1 (2022-06-04)

### Fixes

- Work around backwards compatibility break in `sass` module by pinning to `sass` `1.50.x` while we investigate. If you saw the error `RangeError: Invalid value: Not in inclusive range 0..145: -1` you can now fix that by upgrading with `npm update`. If it does not immediately clear up the issue in development, try `node app @apostrophecms/asset:clear-cache`.

## 3.21.0 (2022-05-25)

### Adds

- Trigger only the relevant build when in a watch mode (development). The build paths should not contain comma (`,`).
- Adds an `unpublish` method, available for any doc-type.
  An _Unpublish_ option has also been added to the context menu of the modal when editing a piece or a page.
- Allows developers to group fields in relationships the same way it's done for normal schemas.

### Fixes

- Vue files not being parsed when running eslint through command line, fixes all lint errors in vue files.
- Fix a bug where some Apostrophe modules symlinked in `node_modules` are not being watched.
- Recover after webpack build error in watch mode (development only).
- Fixes an edge case when failing (throw) task invoked via `task.invoke` will result in `apos.isTask()` to always return true due to `apos.argv` not reverted properly.

## 3.20.1 (2022-05-17)

### Fixes

- Minor corrections to French translation.

## 3.20.0

### Adds

- Adds French translation of the admin UI (use the `fr` locale).

## 3.19.0

### Adds

- New schema field type `dateAndTime` added. This schema field type saves in ISO8601 format, as UTC (Universal Coordinated Time), but is edited in a user-friendly way in the user's current time zone and locale.
- Webpack disk cache for better build performance in development and, if appropriately configured, production as well.
- In development, Webpack rebuilds the front end without the need to restart the Node.js process, yielding an additional speedup. To get this speedup for existing projects, see the `nodemonConfig` section of the latest `package.json` in [a3-boilerplate](https://github.com/apostrophecms/a3-boilerplate) for the new "ignore" rules you'll need to prevent nodemon from stopping the process and restarting.
- Added the new command line task `apostrophecms/asset:clear-cache` for clearing the webpack disk cache. This should be necessary only in rare cases where the configuration has changed in ways Apostrophe can't automatically detect.
- A separate `publishedLabel` field can be set for any schema field of a page or piece. If present it is displayed instead of `label` if the document has already been published.

### 3.18.1

### Fixes

- The admin UI now rebuilds properly in a development environment when new npm modules are installed in a multisite project (`apos.rootDir` differs from `apos.npmRootDir`).

## 3.18.0 (2022-05-03)

### Adds

- Images may now be cropped to suit a particular placement after selecting them. SVG files may not be cropped as it is not possible in the general case.
- Editors may also select a "focal point" for the image after selecting it. This ensures that this particular point remains visible even if CSS would otherwise crop it, which is a common issue in responsive design. See the `@apostrophecms/image` widget for a sample implementation of the necessary styles.
- Adds the `aspectRatio` option for image widgets. When set to `[ w, h ]` (a ratio of width to height), images are automatically cropped to this aspect ratio when chosen for that particular widget. If the user does not crop manually, then cropping happens automatically.
- Adds the `minSize` option for image widgets. This ensures that the images chosen are at least the given size `[ width, height ]`, and also ensures the user cannot choose something smaller than that when cropping.
- Implements OpenTelemetry instrumentation.
- Developers may now specify an alternate Vue component to be used for editing the subfields of relationships, either at the field level or as a default for all relationships with a particular piece type.
- The widget type base module now always passes on the `components` option as browser data, so that individual widget type modules that support contextual editing can be implemented more conveniently.
- In-context widget editor components now receive a `focused` prop which is helpful in deciding when to display additional UI.
- Adds new configuration option - `beforeExit` async handler.
- Handlers listening for the `apostrophe:run` event are now able to send an exit code to the Apostrophe bootstrap routine.
- Support for Node.js 17 and 18. MongoDB connections to `localhost` will now successfully find a typical dev MongoDB server bound only to `127.0.0.1`, Apostrophe can generate valid ipv6 URLs pointing back to itself, and `webpack` and `vue-loader` have been updated to address incompatibilities.
- Adds support for custom context menus provided by any module (see `apos.doc.addContextOperation()`).
- The `AposSchema` component now supports an optional `generation` prop which may be used to force a refresh when the value of the object changes externally. This is a compromise to avoid the performance hit of checking numerous subfields for possible changes every time the `value` prop changes in response to an `input` event.
- Adds new event `@apostrophecms/doc:afterAllModesDeleted` fired after all modes of a given document are purged.

### Fixes

- Documentation of obsolete options has been removed.
- Dead code relating to activating in-context widget editors have been removed. They are always active and have been for some time. In the future they might be swapped in on scroll, but there will never be a need to swap them in "on click."
- The `self.email` method of modules now correctly accepts a default `from` address configured for a specific module via the `from` subproperty of the `email` option to that module. Thanks to `chmdebeer` for pointing out the issue and the fix.
- Fixes `_urls` not added on attachment fields when pieces API index is requested (#3643)
- Fixes float field UI bug that transforms the value to integer when there is no field error and the first number after the decimal is `0`.
- The `nestedModuleSubdirs` feature no longer throws an error and interrupts startup if a project contains both `@apostrophecms/asset` and `asset`, which should be considered separate module names.

## 3.17.0 (2022-03-31)

### Adds

- Full support for the [`object` field type](https://v3.docs.apostrophecms.org/reference/field-types/object.html), which works just like `array` but stores just one sub-object as a property, rather than an array of objects.
- To help find documents that reference related ones via `relationship` fields, implement backlinks of related documents by adding a `relatedReverseIds` field to them and keeping it up to date. There is no UI based on this feature yet but it will permit various useful features in the near future.
- Adds possibility for modules to [extend the webpack configuration](https://v3.docs.apostrophecms.org/guide/webpack.html).
- Adds possibility for modules to [add extra frontend bundles for scss and js](https://v3.docs.apostrophecms.org/guide/webpack.html). This is useful when the `ui/src` build would otherwise be very large due to code used on rarely accessed pages.
- Loads the right bundles on the right pages depending on the page template and the loaded widgets. Logged-in users have all the bundles on every page, because they might introduce widgets at any time.
- Fixes deprecation warnings displayed after running `npm install`, for dependencies that are directly included by this package.
- Implement custom ETags emission when `etags` cache option is enabled. [See the documentation for more information](https://v3.docs.apostrophecms.org/guide/caching.html).
  It allows caching of pages and pieces, using a cache invalidation mechanism that takes into account related (and reverse related) document updates, thanks to backlinks mentioned above.
  Note that for now, only single pages and pieces benefit from the ETags caching system (pages' and pieces' `getOne` REST API route, and regular served pages).
  The cache of an index page corresponding to the type of a piece that was just saved will automatically be invalidated. However, please consider that it won't be effective when a related piece is saved, therefore the cache will automatically be invalidated _after_ the cache lifetime set in `maxAge` cache option.

### Fixes

- Apostrophe's webpack build now works properly when developing code that imports module-specific npm dependencies from `ui/src` or `ui/apos` when using `npm link` to develop the module in question.
- The `es5: true` option to `@apostrophecms/asset` works again.

## 3.16.1 (2022-03-21)

### Fixes

- Fixes a bug in the new `Cache-Control` support introduced by 3.16.0 in which we get the logged-out homepage right after logging in. This issue only came into play if the new caching options were enabled.

## 3.16.0 (2022-03-18)

### Adds

- Offers a simple way to set a Cache-Control max-age for Apostrophe page and GET REST API responses for pieces and pages. [See the documentation for more information](https://v3.docs.apostrophecms.org/guide/caching.html).
- API keys and bearer tokens "win" over session cookies when both are present. Since API keys and bearer tokens are explicitly added to the request at hand, it never makes sense to ignore them in favor of a cookie, which is implicit. This also simplifies automated testing.
- `data-apos-test=""` selectors for certain elements frequently selected in QA tests, such as `data-apos-test="adminBar"`.
- Offer a simple way to set a Cache-Control max-age for Apostrophe page and GET REST API responses for pieces and pages.
- To speed up functional tests, an `insecurePasswords` option has been added to the login module. This option is deliberately named to discourage use for any purpose other than functional tests in which repeated password hashing would unduly limit performance. Normally password hashing is intentionally difficult to slow down brute force attacks, especially if a database is compromised.

### Fixes

- `POST`ing a new child page with `_targetId: '_home'` now works properly in combination with `_position: 'lastChild'`.

## 3.15.0 (2022-03-02)

### Adds

- Adds throttle system based on username (even when not existing), on initial login route. Also added for each late login requirement, e.g. for 2FA attempts.

## 3.14.2 (2022-02-27)

- Hotfix: fixed a bug introduced by 3.14.1 in which non-parked pages could throw an error during the migration to fix replication issues.

## 3.14.1 (2022-02-25)

- Hotfix: fixed a bug in which replication across locales did not work properly for parked pages configured via the `_children` feature. A one-time migration is included to reconnect improperly replicated versions of the same parked pages. This runs automatically, no manual action is required. Thanks to [justyna1](https://github.com/justyna13) for identifying the issue.

## 3.14.0 (2022-02-22)

### Adds

- To reduce complications for those implementing caching strategies, the CSRF protection cookie now contains a simple constant string, and is not recorded in `req.session`. This is acceptable because the real purpose of the CSRF check is simply to verify that the browser has sent the cookie at all, which it will not allow a cross-origin script to do.
- As a result of the above, a session cookie is not generated and sent at all unless `req.session` is actually used or a user logs in. Again, this reduces complications for those implementing caching strategies.
- When logging out, the session cookie is now cleared in the browser. Formerly the session was destroyed on the server side only, which was sufficient for security purposes but could create caching issues.
- Uses `express-cache-on-demand` lib to make similar and concurrent requests on pieces and pages faster.
- Frontend build errors now stop app startup in development, and SCSS and JS/Vue build warnings are visible on the terminal console for the first time.

### Fixes

- Fixed a bug when editing a page more than once if the page has a relationship to itself, whether directly or indirectly. Widget ids were unnecessarily regenerated in this situation, causing in-context edits after the first to fail to save.
- Pages no longer emit double `beforeUpdate` and `beforeSave` events.
- When the home page extends `@apostrophecms/piece-page-type`, the "show page" URLs for individual pieces should not contain two slashes before the piece slug. Thanks to [Martí Bravo](https://github.com/martibravo) for the fix.
- Fixes transitions between login page and `afterPasswordVerified` login steps.
- Frontend build errors now stop the `@apostrophecms/asset:build` task properly in production.
- `start` replaced with `flex-start` to address SCSS warnings.
- Dead code removal, as a result of following up on JS/Vue build warnings.

## 3.13.0 - 2022-02-04

### Adds

- Additional requirements and related UI may be imposed on native ApostropheCMS logins using the new `requirements` feature, which can be extended in modules that `improve` the `@apostrophecms/login` module. These requirements are not imposed for single sign-on logins via `@apostrophecms/passport-bridge`. See the documentation for more information.
- Adds latest Slovak translation strings to SK.json in `i18n/` folder. Thanks to [Michael Huna](https://github.com/Miselrkba) for the contribution.
- Verifies `afterPasswordVerified` requirements one by one when emitting done event, allows to manage errors ans success before to go to the next requirement. Stores and validate each requirement in the token. Checks the new `askForConfirmation` requirement option to go to the next step when emitting done event or waiting for the confirm event (in order to manage success messages). Removes support for `afterSubmit` for now.

### Fixes

- Decodes the testReq `param` property in `serveNotFound`. This fixes a problem where page titles using diacritics triggered false 404 errors.
- Registers the default namespace in the Vue instance of i18n, fixing a lack of support for un-namespaced l10n keys in the UI.

## 3.12.0 - 2022-01-21

### Adds

- It is now best practice to deliver namespaced i18n strings as JSON files in module-level subdirectories of `i18n/` named to match the namespace, e.g. `i18n/ourTeam` if the namespace is `ourTeam`. This allows base class modules to deliver phrases to any namespace without conflicting with those introduced at project level. The `i18n` option is now deprecated in favor of the new `i18n` module format section, which is only needed if `browser: true` must be specified for a namespace.
- Brought back the `nestedModuleSubdirs` feature from A2, which allows modules to be nested in subdirectories if `nestedModuleSubdirs: true` is set in `app.js`. As in A2, module configuration (including activation) can also be grouped in a `modules.js` file in such subdirectories.

### Fixes

- Fixes minor inline documentation comments.
- UI strings that are not registered localization keys will now display properly when they contain a colon (`:`). These were previously interpreted as i18next namespace/key pairs and the "namespace" portion was left out.
- Fixes a bug where changing the page type immediately after clicking "New Page" would produce a console error. In general, areas and checkboxes now correctly handle their value being changed to `null` by the parent schema after initial startup of the `AposInputArea` or `AposInputCheckboxes` component.
- It is now best practice to deliver namespaced i18n strings as JSON files in module-level subdirectories of `i18n/` named to match the namespace, e.g. `i18n/ourTeam` if the namespace is `ourTeam`. This allows base class modules to deliver phrases to any namespace without conflicting with those introduced at project level. The `i18n` option is now deprecated in favor of the new `i18n` module format section, which is only needed if `browser: true` must be specified for a namespace.
- Removes the `@apostrophecms/util` module template helper `indexBy`, which was using a lodash method not included in lodash v4.
- Removes an unimplemented `csrfExceptions` module section cascade. Use the `csrfExceptions` _option_ of any module to set an array of URLs excluded from CSRF protection. More information is forthcoming in the documentation.
- Fix `[Object Object]` in the console when warning `A permission.can() call was made with a type that has no manager` is printed.

### Changes

- Temporarily removes `npm audit` from our automated tests because of a sub-dependency of vue-loader that doesn't actually cause a security vulnerability for apostrophe.

## 3.11.0 - 2022-01-06

### Adds

- Apostrophe now extends Passport's `req.login` to emit an `afterSessionLogin` event from the `@apostrophecms:login` module, with `req` as an argument. Note that this does not occur at all for login API calls that return a bearer token rather than establishing an Express session.

### Fixes

- Apostrophe's extension of `req.login` now accounts for the `req.logIn` alias and the skippable `options` parameter, which is relied upon in some `passport` strategies.
- Apostrophe now warns if a nonexistent widget type is configured for an area field, with special attention to when `-widget` has been erroneously included in the name. For backwards compatibility this is a startup warning rather than a fatal error, as sites generally did operate successfully otherwise with this type of bug present.

### Changes

- Unpins `vue-click-outside-element` the packaging of which has been fixed upstream.
- Adds deprecation note to `__testDefaults` option. It is not in use, but removing would be a minor BC break we don't need to make.
- Allows test modules to use a custom port as an option on the `@apostrophecms/express` module.
- Removes the code base pull request template to instead inherit the organization-level template.
- Adds `npm audit` back to the test scripts.

## 3.10.0 - 2021-12-22

### Fixes

- `slug` type fields can now have an empty string or `null` as their `def` value without the string `'none'` populating automatically.
- The `underline` feature works properly in tiptap toolbar configuration.
- Required checkbox fields now properly prevent editor submission when empty.
- Pins `vue-click-outside-element` to a version that does not attempt to use `eval` in its distribution build, which is incompatible with a strict Content Security Policy.

### Adds

- Adds a `last` option to fields. Setting `last: true` on a field puts that field at the end of the field's widget order. If more than one field has that option active the true last item will depend on general field registration order. If the field is ordered with the `fields.order` array or field group ordering, those specified orders will take precedence.

### Changes

- Adds deprecation notes to the widget class methods `getWidgetWrapperClasses` and `getWidgetClasses` from A2.
- Adds a deprecation note to the `reorganize` query builder for the next major version.
- Uses the runtime build of Vue. This has major performance and bundle size benefits, however it does require changes to Apostrophe admin UI apps that use a `template` property (components should require no changes, just apps require an update). These apps must now use a `render` function instead. Since custom admin UI apps are not yet a documented feature we do not regard this as a bc break.
- Compatible with the `@apostrophecms/security-headers` module, which supports a strict `Content-Security-Policy`.
- Adds a deprecation note to the `addLateCriteria` query builder.
- Updates the `toCount` doc type query method to use Math.ceil rather than Math.floor plus an additional step.

## 3.9.0 - 2021-12-08

### Adds

- Developers can now override any Vue component of the ApostropheCMS admin UI by providing a component of the same name in the `ui/apos/components` folder of their own module. This is not always the best approach, see the documentation for details.
- When running a job, we now trigger the notification before to run the job, this way the progress notification ID is available from the job and the notification can be dismissed if needed.
- Adds `maxUi`, `maxLabel`, `minUi`, and `minLabel` localization strings for array input and other UI.

### Fixes

- Fully removes references to the A2 `self.partial` module method. It appeared only once outside of comments, but was not actually used by the UI. The `self.render` method should be used for simple template rendering.
- Fixes string interpolation for the confirmation modal when publishing a page that has an unpublished parent page.
- No more "cannot set headers after they are sent to the client" and "req.res.redirect not defined" messages when handling URLs with extra trailing slashes.
- The `apos.util.runPlayers` method is not called until all of the widgets in a particular tree of areas and sub-areas have been added to the DOM. This means a parent area widget player will see the expected markup for any sub-widgets when the "Edit" button is clicked.
- Properly activates the `apostropheI18nDebugPlugin` i18next debugging plugin when using the `APOS_SHOW_I18N` environment variable. The full set of l10n emoji indicators previously available for the UI is now available for template and server-side strings.
- Actually registers piece types for site search unless the `searchable` option is `false`.
- Fixes the methods required for the search `index` task.

### Changes

- Adds localization keys for the password field component's min and max error messages.

## 3.8.1 - 2021-11-23

### Fixes

- The search field of the pieces manager modal works properly. Thanks to [Miro Yovchev](https://github.com/myovchev) for pointing out the issue and providing a solution.
- Fixes a bug in `AposRichTextWidgetEditor.vue` when a rich text widget was specifically configured with an empty array as the `styles` option. In that case a new empty rich text widget will initiate with an empty paragraph tag.
- The`fieldsPresent` method that is used with the `presentFieldsOnly` option in doc-type was broken, looking for properties in strings and wasn't returning anything.

## 3.8.0 - 2021-11-15

### Adds

- Checkboxes for pieces are back, a main checkbox allows to select all page items. When all pieces on a page are checked, a banner where the user can select all pieces appears. A launder for mongo projections has been added.
- Registered `batchOperations` on a piece-type will now become buttons in the manager batch operations "more menu" (styled as a kebab icon). Batch operations should include a label, `messages` object, and `modalOptions` for the confirmation modal.
- `batchOperations` can be grouped into a single button with a menu using the `group` cascade subproperty.
- `batchOperations` can be conditional with an `if` conditional object. This allows developers to pass a single value or an array of values.
- Piece types can have `utilityOperations` configured as a top-level cascade property. These operations are made available in the piece manager as new buttons.
- Notifications may now include an `event` property, which the AposNotification component will emit on mount. The `event` property should be set to an object with `name` (the event name) and optionally `data` (data included with the event emission).
- Adds support for using the attachments query builder in REST API calls via the query string.
- Adds contextual menu for pieces, any module extending the piece-type one can add actions in this contextual menu.
- When clicking on a batch operation, it opens a confirmation modal using modal options from the batch operation, it also works for operations in grouped ones. operations name property has been renamed in action to work with AposContextMenu component.
- Beginning with this release, a module-specific static asset in your project such as `modules/mymodulename/public/images/bg.png` can always be referenced in your `.scss` and `.css` files as `/modules/mymodulename/images/bg.png`, even if assets are actually being deployed to S3, CDNs, etc. Note that `public` and `ui/public` module subdirectories have separate functions. See the documentation for more information.
- Adds AposFile.vue component to abstract file dropzone UI, uses it in AposInputAttachment, and uses it in the confirmation modal for pieces import.
- Optionally add `dimensionAttrs` option to image widget, which sets width & height attributes to optimize for Cumulative Layout Shift. Thank you to [Qiao Lin](https://github.com/qclin) for the contribution.

### Fixes

- The `apos.util.attachmentUrl` method now works correctly. To facilitate that, `apos.uploadsUrl` is now populated browser-side at all times as the frontend logic originally expected. For backwards compatibility `apos.attachment.uploadsUrl` is still populated when logged in.
- Widget players are now prevented from being played twice by the implementing vue component.

### Changes

- Removes Apostrophe 2 documentation and UI configuration from the `@apostrophecms/job` module. These options were not yet in use for A3.
- Renames methods and removes unsupported routes in the `@apostrophecms/job` module that were not yet in use. This was not done lightly, but specifically because of the minimal likelihood that they were in use in project code given the lack of UI support.
  - The deprecated `cancel` route was removed and will likely be replaced at a later date.
  - `run` was renamed `runBatch` as its purpose is specifically to run processes on a "batch selected" array of pieces or pages.
  - `runNonBatch` was renamed to `run` as it is the more generic job-running method. It is likely that `runBatch` will eventually be refactored to use this method.
  - The `good` and `bad` methods are renamed `success` and `failure`, respectively. The expected methods used in the `run` method were similarly renamed. They still increment job document properties called `good` and `bad`.
- Comments out the unused `batchSimpleRoute` methods in the page and piece-type modules to avoid usage before they are fully implemented.
- Optionally add `dimensionAttrs` option to image widget, which sets width & height attributes to optimize for Cumulative Layout Shift.
- Temporarily removes `npm audit` from our automated tests because of a sub-dependency of uploadfs that doesn't actually cause a security vulnerability for apostrophe.

## 3.7.0 - 2021-10-28

### Adds

- Schema select field choices can now be populated by a server side function, like an API call. Set the `choices` property to a method name of the calling module. That function should take a single argument of `req`, and return an array of objects with `label` and `value` properties. The function can be async and will be awaited.
- Apostrophe now has built-in support for the Node.js cluster module. If the `APOS_CLUSTER_PROCESSES` environment variable is set to a number, that number of child processes are forked, sharing the same listening port. If the variable is set to `0`, one process is forked for each CPU core, with a minimum of `2` to provide availability during restarts. If the variable is set to a negative number, that number is added to the number of CPU cores, e.g. `-1` is a good way to reserve one core for MongoDB if it is running on the same server. This is for production use only (`NODE_ENV=production`). If a child process fails it is restarted automatically.

### Fixes

- Prevents double-escaping interpolated localization strings in the UI.
- Rich text editor style labels are now run through a localization method to get the translated strings from their l10n keys.
- Fixes README Node version requirement (Node 12+).
- The text alignment buttons now work immediately in a new rich text widget. Previously they worked only after manually setting a style or refreshing the page. Thanks to Michelin for their support of this fix.
- Users can now activate the built-in date and time editing popups of modern browsers when using the `date` and `time` schema field types.
- Developers can now `require` their project `app.js` file in the Node.js REPL for debugging and inspection. Thanks to [Matthew Francis Brunetti](https://github.com/zenflow).
- If a static text phrase is unavailable in both the current locale and the default locale, Apostrophe will always fall back to the `en` locale as a last resort, which ensures the admin UI works if it has not been translated.
- Developers can now `require` their project `app.js` in the Node.js REPL for debugging and inspection
- Ensure array field items have valid \_id prop before storing. Thanks to Thanks to [Matthew Francis Brunetti](https://github.com/zenflow).

### Changes

- In 3.x, `relationship` fields have an optional `builders` property, which replaces `filters` from 2.x, and within that an optional `project` property, which replaces `projection` from 2.x (to match MongoDB's `cursor.project`). Prior to this release leaving the old syntax in place could lead to severe performance problems due to a lack of projections. Starting with this release the 2.x syntax results in an error at startup to help the developer correct their code.
- The `className` option from the widget options in a rich text area field is now also applied to the rich text editor itself, for a consistently WYSIWYG appearance when editing and when viewing. Thanks to [Max Mulatz](https://github.com/klappradla) for this contribution.
- Adds deprecation notes to doc module `afterLoad` events, which are deprecated.
- Removes unused `afterLogin` method in the login module.

## 3.6.0 - 2021-10-13

### Adds

- The `context-editing` apostrophe admin UI bus event can now take a boolean parameter, explicitly indicating whether the user is actively typing or performing a similar active manipulation of controls right now. If a boolean parameter is not passed, the existing 1100-millisecond debounced timeout is used.
- Adds 'no-search' modifier to relationship fields as a UI simplification option.
- Fields can now have their own `modifiers` array. This is combined with the schema modifiers, allowing for finer grained control of field rendering.
- Adds a Slovak localization file. Activate the `sk` locale to use this. Many thanks to [Michael Huna](https://github.com/Miselrkba) for the contribution.
- Adds a Spanish localization file. Activate the `es` locale to use this. Many thanks to [Eugenio Gonzalez](https://github.com/egonzalezg9) for the contribution.
- Adds a Brazilian Portuguese localization file. Activate the `pt-BR` locale to use this. Many thanks to [Pietro Rutzen](https://github.com/pietro-rutzen) for the contribution.

### Fixes

- Fixed missing translation for "New Piece" option on the "more" menu of the piece manager, seen when using it as a chooser.
- Piece types with relationships to multiple other piece types may now be configured in any order, relative to the other piece types. This sometimes appeared to be a bug in reverse relationships.
- Code at the project level now overrides code found in modules that use `improve` for the same module name. For example, options set by the `@apostrophecms/seo-global` improvement that ships with `@apostrophecms/seo` can now be overridden at project level by `/modules/@apostrophecms/global/index.js` in the way one would expect.
- Array input component edit button label is now propertly localized.
- A memory leak on each request has been fixed, and performance improved, by avoiding the use of new Nunjucks environments for each request. Thanks to Miro Yovchev for pointing out the leak.
- Fragments now have access to `__t()`, `getOptions` and other features passed to regular templates.
- Fixes field group cascade merging, using the original group label if none is given in the new field group configuration.
- If a field is conditional (using an `if` option), is required, but the condition has not been met, it no longer throws a validation error.
- Passing `busy: true` to `apos.http.post` and related methods no longer produces an error if invoked when logged out, however note that there will likely never be a UI for this when logged out, so indicate busy state in your own way.
- Bugs in document modification detection have been fixed. These bugs caused edge cases where modifications were not detected and the "Update" button did not appear, and could cause false positives as well.

### Changes

- No longer logs a warning about no users if `testModule` is true on the app.

## 3.5.0 - 2021-09-23

- Pinned dependency on `vue-material-design-icons` to fix `apos-build.js` build error in production.
- The file size of uploaded media is visible again when selected in the editor, and media information such as upload date, dimensions and file size is now properly localized.
- Fixes moog error messages to reflect the recommended pattern of customization functions only taking `self` as an argument.
- Rich Text widgets now instantiate with a valid element from the `styles` option rather than always starting with an unclassed `<p>` tag.
- Since version 3.2.0, apostrophe modules to be loaded via npm must appear as explicit npm dependencies of the project. This is a necessary security and stability improvement, but it was slightly too strict. Starting with this release, if the project has no `package.json` in its root directory, the `package.json` in the closest ancestor directory is consulted.
- Fixes a bug where having no project modules directory would throw an error. This is primarily a concern for module unit tests where there are no additional modules involved.
- `css-loader` now ignores `url()` in css files inside `assets` so that paths are left intact, i.e. `url(/images/file.svg)` will now find a static file at `/public/images/file.svg` (static assets in `/public` are served by `express.static`). Thanks to Matic Tersek.
- Restored support for clicking on a "foreign" area, i.e. an area displayed on the page whose content comes from a piece, in order to edit it in an appropriate way.
- Apostrophe module aliases and the data attached to them are now visible immediately to `ui/src/index.js` JavaScript code, i.e. you can write `apos.alias` where `alias` matches the `alias` option configured for that module. Previously one had to write `apos.modules['module-name']` or wait until next tick. However, note that most modules do not push any data to the browser when a user is not logged in. You can do so in a custom module by calling `self.enableBrowserData('public')` from `init` and implementing or extending the `getBrowserData(req)` method (note that page, piece and widget types already have one, so it is important to extend in those cases).
- `options.testModule` works properly when implementing unit tests for an npm module that is namespaced.

### Changes

- Cascade grouping (e.g., grouping fields) will now concatenate a group's field name array with the field name array of an existing group of the same name. Put simply, if a new piece module adds their custom fields to a `basics` group, that field will be added to the default `basics` group fields. Previously the new group would have replaced the old, leaving inherited fields in the "Ungrouped" section.
- AposButton's `block` modifier now less login-specific

### Adds

- Rich Text widget's styles support a `def` property for specifying the default style the editor should instantiate with.
- A more helpful error message if a field of type `area` is missing its `options` property.

## 3.4.1 - 2021-09-13

No changes. Publishing to correctly mark the latest 3.x release as "latest" in npm.

## 3.4.0 - 2021-09-13

### Security

- Changing a user's password or marking their account as disabled now immediately terminates any active sessions or bearer tokens for that user. Thanks to Daniel Elkabes for pointing out the issue. To ensure all sessions have the necessary data for this, all users logged in via sessions at the time of this upgrade will need to log in again.
- Users with permission to upload SVG files were previously able to do so even if they contained XSS attacks. In Apostrophe 3.x, the general public so far never has access to upload SVG files, so the risk is minor but could be used to phish access from an admin user by encouraging them to upload a specially crafted SVG file. While Apostrophe typically displays SVG files using the `img` tag, which ignores XSS vectors, an XSS attack might still be possible if the image were opened directly via the Apostrophe media library's convenience link for doing so. All SVG uploads are now sanitized via DOMPurify to remove XSS attack vectors. In addition, all existing SVG attachments not already validated are passed through DOMPurify during a one-time migration.

### Fixes

- The `apos.attachment.each` method, intended for migrations, now respects its `criteria` argument. This was necessary to the above security fix.
- Removes a lodash wrapper around `@apostrophecms/express` `bodyParser.json` options that prevented adding custom options to the body parser.
- Uses `req.clone` consistently when creating a new `req` object with a different mode or locale for localization purposes, etc.
- Fixes bug in the "select all" relationship chooser UI where it selected unpublished items.
- Fixes bug in "next" and "previous" query builders.
- Cutting and pasting widgets now works between locales that do not share a hostname, provided that you switch locales after cutting (it does not work between tabs that are already open on separate hostnames).
- The `req.session` object now exists in task `req` objects, for better compatibility. It has no actual persistence.
- Unlocalized piece types, such as users, may now be selected as part of a relationship when browsing.
- Unpublished localized piece types may not be selected via the autocomplete feature of the relationship input field, which formerly ignored this requirement, although the browse button enforced it.
- The server-side JavaScript and REST APIs to delete pieces now work properly for pieces that are not subject to either localization or draft/published workflow at all the (`localize: false` option). UI for this is under discussion, this is just a bug fix for the back end feature which already existed.
- Starting in version 3.3.1, a newly added image widget did not display its image until the page was refreshed. This has been fixed.
- A bug that prevented Undo operations from working properly and resulted in duplicate widget \_id properties has been fixed.
- A bug that caused problems for Undo operations in nested widgets, i.e. layout or multicolumn widgets, has been fixed.
- Duplicate widget \_id properties within the same document are now prevented on the server side at save time.
- Existing duplicate widget \_id properties are corrected by a one-time migration.

### Adds

- Adds a linter to warn in dev mode when a module name include a period.
- Lints module names for `apostrophe-` prefixes even if they don't have a module directory (e.g., only in `app.js`).
- Starts all `warnDev` messages with a line break and warning symbol (⚠️) to stand out in the console.
- `apos.util.onReady` aliases `apos.util.onReadyAndRefresh` for brevity. The `apos.util.onReadyAndRefresh` method name will be deprecated in the next major version.
- Adds a developer setting that applies a margin between parent and child areas, allowing developers to change the default spacing in nested areas.

### Changes

- Removes the temporary `trace` method from the `@apostrophecms/db` module.
- Beginning with this release, the `apostrophe:modulesReady` event has been renamed `apostrophe:modulesRegistered`, and the `apostrophe:afterInit` event has been renamed `apostrophe:ready`. This better reflects their actual roles. The old event names are accepted for backwards compatibility. See the documentation for more information.
- Only autofocuses rich text editors when they are empty.
- Nested areas now have a vertical margin applied when editing, allowing easier access to the parent area's controls.

## 3.3.1 - 2021-09-01

### Fixes

- In some situations it was possible for a relationship with just one selected document to list that document several times in the returned result, resulting in very large responses.
- Permissions roles UI localized correctly.
- Do not crash on startup if users have a relationship to another type. This was caused by the code that checks whether any users exist to present a warning to developers. That code was running too early for relationships to work due to event timing issues.

## 3.3.0 - 2021-08-30

### Fixes

- Addresses the page jump when using the in-context undo/redo feature. The page will immediately return users to their origin scroll position after the content refreshes.
- Resolves slug-related bug when switching between images in the archived view of the media manager. The slug field was not taking into account the double slug prefix case.
- Fixes migration task crash when parking new page. Thanks to [Miro Yovchev](https://www.corllete.com/) for this fix.
- Fixes incorrect month name in `AposCellDate`, which can be optionally used in manage views of pieces. Thanks to [Miro Yovchev](https://www.corllete.com/) for this fix.

### Adds

- This version achieves localization (l10n) through a rich set of internationalization (i18n) features. For more information, [see the documentation](https://v3.docs.apostrophecms.org/).
- There is support for both static string localization and dynamic content localization.
- The home page, other parked pages, and the global document are automatically replicated to all configured locales at startup. Parked properties are refreshed if needed. Other pages and pieces are replicated if and when an editor chooses to do so.
- An API route has been added for voluntary replication, i.e. when deciding a document should exist in a second locale, or desiring to overwrite the current draft contents in locale `B` with the draft contents of locale `A`.
- Locales can specify `prefix` and `hostname` options, which are automatically recognized by middleware that removes the prefix dynamically where appropriate and sets `req.locale`. In 3.x this works more like the global site `prefix` option. This is a departure from 2.x which stored the prefix directly in the slug, creating maintenance issues.
- Locales are stateless: they are never recorded in the session. This eliminates many avenues for bugs and bad SEO. However, this also means the developer must fully distinguish them from the beginning via either `prefix` or `hostname`. A helpful error message is displayed if this is not the case.
- Switching locales preserves the user's editing session even if on separate hostnames. To enable this, if any locales have hostnames, all configured locales must have hostnames and/or baseUrl must be set for those that don't.
- An API route has been added to discover the locales in which a document exists. This provides basic information only for performance (it does not report `title` or `_url`).
- Editors can "localize" documents, copying draft content from one locale to another to create a corresponding document in a different locale. For convenience related documents, such as images and other pieces directly referenced by the document's structure, can be localized at the same time. Developers can opt out of this mechanism for a piece type entirely, check the box by default for that type, or leave it as an "opt-in" choice.
- The `@apostrophecms/i18n` module now uses `i18next` to implement static localization. All phrases in the Vue-based admin UI are passed through `i18next` via `this.$t`, and `i18next` is also available via `req.t()` in routes and `__t()` in templates. Apostrophe's own admin UI phrases are in the `apostrophe` namespace for a clean separation. An array of locale codes, such as `en` or `fr` or `en-au`, can be specified using the `locales` option to the `@apostrophecms/i18n` module. The first locale is the default, unless the `defaultLocale` option is set. If no locales are set, the locale defaults to `en`. The `i18next-http-middleware` locale guesser is installed and will select an available locale if possible, otherwise it will fall back to the default.
- In the admin UI, `v-tooltip` has been extended as `v-apos-tooltip`, which passes phrases through `i18next`.
- Developers can link to alternate locales by iterating over `data.localizations` in any page template. Each element always has `locale`, `label` and `homePageUrl` properties. Each element also has an `available` property (if true, the current context document is available in that locale), `title` and a small number of other document properties are populated, and `_url` redirects to the context document in that locale. The current locale is marked with `current: true`.
- To facilitate adding interpolated values to phrases that are passed as a single value through many layers of code, the `this.$t` helper provided in Vue also accepts an object argument with a `key` property. Additional properties may be used for interpolation.
- `i18next` localization JSON files can be added to the `i18n` subdirectory of _any_ module, as long as its `i18n` option is set. The `i18n` object may specify `ns` to give an `i18next` namespace, otherwise phrases are in the default namespace, used when no namespace is specified with a `:` in an `i18next` call. The default namespace is yours for use at project level. Multiple modules may contribute to the same namespace.
- If `APOS_DEBUG_I18N=1` is set in the environment, the `i18next` debug flag is activated. For server-side translations, i.e. `req.t()` and `__t()`, debugging output will appear on the server console. For browser-side translations in the Vue admin UI, debugging output will appear in the browser console.
- If `APOS_SHOW_I18N=1` is set in the environment, all phrases passed through `i18next` are visually marked, to make it easier to find those that didn't go through `i18next`. This does not mean translations actually exist in the JSON files. For that, review the output of `APOS_DEBUG_I18N=1`.
- There is a locale switcher for editors.
- There is a backend route to accept a new locale on switch.
- A `req.clone(properties)` method is now available. This creates a clone of the `req` object, optionally passing in an object of properties to be set. The use of `req.clone` ensures the new object supports `req.get` and other methods of a true `req` object. This technique is mainly used to obtain a new request object with the same privileges but a different mode or locale, i.e. `mode: 'published'`.
- Fallback wrappers are provided for the `req.__()`, `res.__()` and `__()` localization helpers, which were never official or documented in 3.x but may be in use in projects ported from 2.x. These wrappers do not localize but do output the input they are given along with a developer warning. You should migrate them to use `req.t()` (in server-side javascript) or `__t()` (Nunjucks templates).

### Changes

- Bolsters the CSS that backs Apostrophe UI's typography to help prevent unintended style leaks at project-level code.
- Removes the 2.x series changelog entries. They can be found in the 2.0 branch in Github.

## 3.2.0 - 2021-08-13

### Fixes

- `req.hostname` now works as expected when `trustProxy: true` is passed to the `@apostrophecms/express` module.
- Apostrophe loads modules from npm if they exist there and are configured in the `modules` section of `app.js`. This was always intended only as a way to load direct, intentional dependencies of your project. However, since npm "flattens" the dependency tree, dependencies of dependencies that happen to have the same name as a project-level Apostrophe module could be loaded by default, crashing the site or causing unexpected behavior. So beginning with this release, Apostrophe scans `package.json` to verify an npm module is actually a dependency of the project itself before attempting to load it as an Apostrophe module.
- Fixes the reference to sanitize-html defaults in the rich text widget.
- Fixes the `toolbarToAllowedStyles` method in the rich text widget, which was not returning any configuration.
- Fixes the broken text alignment in rich text widgets.
- Adds a missing npm dependency on `chokidar`, which Apostrophe and Nunjucks use for template refreshes. In most environments this worked anyway due to an indirect dependency via the `sass` module, but for stability Apostrophe should depend directly on any npm module it uses.
- Fixes the display of inline range inputs, notably broken when using Palette
- Fixes occasional unique key errors from migrations when attempting to start up again with a site that experienced a startup failure before inserting its first document.
- Requires that locale names begin with a letter character to ensure order when looping over the object entries.
- Unit tests pass in MongoDB 5.x.

### Adds

- Adds Cut and Paste to area controls. You can now Cut a widget to a virtual clipboard and paste it in suitable areas. If an area
  can include the widget on the clipboard, a special Clipboard widget will appear in area's Add UI. This works across pages as well.

### Changes

- Apostrophe's Global's UI (the @apostrophecms/global singleton has moved from the admin bar's content controls to the admin utility tray under a cog icon.
- The context bar's document Edit button, which was a cog icon, has been rolled into the doc's context menu.

## 3.1.3 - 2021-07-16

### Fixes

- Hotfix for an incompatibility between `vue-loader` and `webpack` 5.45.0 which causes a crash at startup in development, or asset build time in production. We have temporarily pinned our dependency to `webpack` 5.44.x. We are [contributing to the discussion around the best long-term fix for vue-loader](https://github.com/vuejs/vue-loader/issues/1854).

## 3.1.2 - 2021-07-14

### Changes

- Removes an unused method, `mapMongoIdToJqtreeId`, that was used in A2 but is no longer relevant.
- Removes deprecated and non-functional steps from the `edit` method in the `AposDocsManager.vue` component.
- Legacy migrations to update 3.0 alpha and 3.0 beta sites to 3.0 stable are still in place, with no functional changes, but have been relocated to separate source files for ease of maintenance. Note that this is not a migration path for 2.x databases. Tools for that are forthcoming.

## 3.1.1 - 2021-07-08

### Fixes

- Two distinct modules may each have their own `ui/src/index.scss` file, similar to the fix already applied to allow multiple `ui/src/index.js` files.

## 3.1.0 - 2021-06-30

### Fixes

- Corrects a bug that caused Apostrophe to rebuild the admin UI on every nodemon restart, which led to excessive wait times to test new code. Now this happens only when `package-lock.json` has been modified (i.e. you installed a new module that might contain new Apostrophe admin UI code). If you are actively developing Apostrophe admin UI code, you can opt into rebuilding all the time with the `APOS_DEV=1` environment variable. In any case, `ui/src` is always rebuilt in a dev environment.
- Updates `cheerio`, `deep-get-set`, and `oembetter` versions to resolve vulnerability warnings.
- Modules with a `ui/src` folder, but no other content, are no longer considered "empty" and do not generate a warning.
- Pushing a secondary context document now always results in entry to draft mode, as intended.
- Pushing a secondary context document works reliably, correcting a race condition that could cause the primary document to remain in context in some cases if the user was not already in edit mode.

### Changes

- Deprecates `self.renderPage` method for removal in next major version.
- Since `ui/src/index.js` files must export a function to avoid a browser error in production which breaks the website experience, we now detect this at startup and throw a more helpful error to prevent a last-minute discovery in production.

## 3.0.1 - 2021-06-17

### Fixes

- Fixes an error observed in the browser console when using more than one `ui/src/index.js` file in the same project. Using more than one is a good practice as it allows you to group frontend code with an appropriate module, or ship frontend code in an npm module that extends Apostrophe.
- Migrates all of our own frontend players and utilities from `ui/public` to `ui/src`, which provides a robust functional test of the above.
- Executes `ui/src` imports without waiting for next tick, which is appropriate as we have positioned it as an alternative to `ui/public` which is run without delay.

## 3.0.0 - 2021-06-16

### Breaks

- Previously our `a3-boilerplate` project came with a webpack build that pushed code to the `ui/public` folder of an `asset` module. Now the webpack build is not needed because Apostrophe takes care of compiling `ui/src` for us. This is good! However, **if you are transitioning your project to this new strategy, you will need to remove the `modules/asset/ui/public` folder from your project manually** to ensure that webpack-generated code originally intended for webpack-dev-server does not fail with a `publicPath` error in the console.
- The `CORE_DEV=1` environment setting has been changed to `APOS_DEV=1` because it is appropriate for anyone who is actively developing custom Apostrophe admin UI using `ui/apos` folders in their own modules.
- Apostrophe now uses Dart Sass, aka the `sass` npm module. The `node-sass` npm module has been deprecated by its authors for some time now. Most existing projects will be unaffected, but those writing their own Apostrophe UI components will need to change any `/deep/` selectors to `::v-deep` and consider making other Dart Sass updates as well. For more information see the [Dart Sass documentation](https://sass-lang.com/dart-sass). Those embracing the new `ui/src` feature should also bear in mind that Dart Sass is being used.

### Changes

- Relationship ids are now stored as aposDocIds (without the locale and mode part). The appropriate locale and mode are known from the request. This allows easy comparison and copying of these properties across locales and fixes a bug with reverse relationships when publishing documents. A migration has been added to take care of this conversion on first startup.
- The `attachment` field type now correctly limits file uploads by file type when using the `fileGroup` field option.
- Uploading SVG files is permitted in the Media Library by default.

### Adds

- Apostrophe now enables you to ship frontend JavaScript and Sass (using the SCSS syntax) without your own webpack configuration.
- Any module may contain modern JavaScript in a `ui/src/index.js` file, which may use `import` to bring in other files in the standard way. Note that **`ui/src/index.js must export a function`**. These functions are called for you in the order modules are initialized.
- Any module may contain a Sass (SCSS) stylesheet in a `ui/src/index.scss` file, which may also import other Sass (SCSS) files.
- Any project that requires IE11 support for `ui/src` JavaScript code can enable it by setting the `es5: true` option to the `@apostrophecms/asset` module. Apostrophe produces separate builds for IE11 and modern browsers, so there is no loss of performance in modern browsers. Code is automatically compiled for IE11 using `babel` and missing language features are polyfilled using `core-js` so you can use promises, `async/await` and other standard modern JavaScript features.
- `ui/public` is still available for raw JavaScript and CSS files that should be pushed _as-is_ to the browser. The best use of this feature is to deliver the output of your own custom webpack build, if you have one.
- Adds browser-side `editMode` flag that tracks the state of the current view (edit or preview), located at `window.apos.adminBar.editMode`.
- Support for automatic inline style attribute sanitization for Rich Text widgets.
- Adds text align controls for Rich Text widgets. The following tools are now supported as part of a rich text widget's `toolbar` property:
  -- `alignLeft`
  -- `alignRight`
  -- `alignCenter`
  -- `alignJustify`
- `@apostrophecms/express` module now supports the `trustProxy: true` option, allowing your reverse proxy server (such as nginx) to pass on the original hostname, protocol and client IP address.

### Fixes

- Unit tests passing again. Temporarily disabled npm audit checks as a source of critical failures owing to upstream issues with third-party packages which are not actually a concern in our use case.
- Fixed issues with the query builder code for relationships. These issues were introduced in beta 3 but did not break typical applications, except for displaying distinct choices for existing values of a relationship field.
- Checkbox field types can now be used as conditional fields.
- Tracks references to attachments correctly, and introduces a migration to address any attachments previously tracked as part of documents that merely have a relationship to the proper document, i.e. pages containing widgets that reference an image piece.
- Tracks the "previously published" version of a document as a legitimate reference to any attachments, so that they are not discarded and can be brought back as expected if "Undo Publish" is clicked.
- Reverse relationships work properly for published documents.
- Relationship subfields are now loaded properly when `reverseOf` is used.
- "Discard Draft" is available when appropriate in "Manage Pages" and "Manage Pieces."
- "Discard Draft" disables the "Submit Updates" button when working as a contributor.
- Relationship subfields can now be edited when selecting in the full "manage view" browser, as well as in the compact relationship field view which worked previously.
- Relationship subfields now respect the `def` property.
- Relationship subfields are restored if you deselect a document and then reselect it within a single editing experience, i.e. accidentally deselect and immediately reselect, for instance.
- A console warning when editing subfields for a new relationship was fixed.
- Field type `color`'s `format` option moved out of the UI options and into the general options object. Supported formats are "rgb", "prgb", "hex6", "hex3", "hex8", "name", "hsl", "hsv". Pass the `format` string like:

```js
myColorField: {
  type: 'color',
  label: 'My Color',
  options: {
    format: 'hsl'
  }
}
```

- Restored Vue dependency to using semantic versioning now that Vue 2.6.14 has been released with a fix for the bug that required us to pin 2.6.12.
- Nunjucks template loader is fully compatible with Linux in a development environment.
- Improved template performance by reusing template loaders.
- `min` and `max` work properly for both string-like and number-like fields.
- Negative numbers, leading minus and plus signs, and trailing periods are accepted in the right ways by appropriate field types.
- If a user is inadvertently inserted with no password, set a random password on the backend for safety. In tests it appears that login with a blank password was already forbidden, but this provides an additional level of certainty.
- `data.page` and `data.contextOptions` are now available in `widget.html` templates in most cases. Specifically, they are available when loading the page, (2) when a widget has just been inserted on the page, and (3) when a widget has just been edited and saved back to the page. However, bear in mind that these parameters are never available when a widget is being edited "out of context" via "Page Settings", via the "Edit Piece" dialog box, via a dialog box for a parent widget, etc. Your templates should be written to tolerate the absence of these parameters.
- Double slashes in the slug cannot be used to trick Apostrophe into serving as an open redirect (fix ported to 3.x from 2.92.0).
- The global doc respects the `def` property of schema fields when first inserted at site creation time.
- Fixed fragment keyword arguments being available when not a part of the fragment signature.

## 3.0.0-beta.3.1 - 2021-06-07

### Breaks

- This backwards compatibility break actually occurred in 3.0.0-beta.3 and was not documented at that time, but it is important to know that the following Rich Text tool names have been updated to match Tiptap2's convention:
  -- `bullet_list` -> `bulletList`
  -- `ordered_list` -> `orderedList`
  -- `code_block` -> `codeBlock`
  -- `horizontal_rule` -> `horizontalRule`

### Fixes

- Rich Text default tool names updated, no longer broken. Bug introduced in 3.0.0-beta.3.
- Fixed Rich Text's tool cascade to properly account for core defaults, project level defaults, and area-specific options.

## 3.0.0-beta.3 - 2021-06-03

### Security Fixes

The `nlbr` and `nlp` Nunjucks filters marked their output as safe to preserve the tags that they added, without first escaping their input, creating a CSRF risk. These filters have been updated to escape their input unless it has already been marked safe. No code changes are required to templates whose input to the filter is intended as plaintext, however if you were intentionally leveraging this bug to output unescaped HTML markup you will need to make sure your input is free of CSRF risks and then use the `| safe` filter before the `| nlbr` or `| nlp` filter.

### Adds

- Added the `ignoreUnusedFolderWarning` option for modules that intentionally might not be activated or inherited from in a particular startup.
- Better explanation of how to replace macros with fragments, in particular how to call the fragments with `{% render fragmentName(args) %}`.

### Fixes

- Temporarily pinned to Vue 2.6.12 to fix an issue where the "New" button in the piece manager modals disappeared. We think this is a bug in the newly released Vue 2.6.13 but we are continuing to research it.
- Updated dependencies on `sanitize-html` and `nodemailer` to new major versions, causing no bc breaks at the ApostropheCMS level. This resolved two critical vulnerabilities according to `npm audit`.
- Removed many unused dependencies.
- The data retained for "Undo Publish" no longer causes slug conflicts in certain situations.
- Custom piece types using `localized: false` or `autopublish: true,` as well as singleton types, now display the correct options on the "Save" dropdown.
- The "Save and View," "Publish and View" and/or "Save Draft and Preview" options now appear only if an appropriate piece page actually exists for the piece type.
- Duplicating a widget now properly assigns new IDs to all copied sub-widgets, sub-areas and array items as well.

- Added the `ignoreUnusedFolderWarning` option for modules that intentionally might not be activated or inherited from in a particular startup.
- If you refresh the page while previewing or editing, you will be returned to that same state.

### Notices

- Numerous `npm audit` vulnerability warnings relating to `postcss` 7.x were examined, however it was determined that these are based on the idea of a malicious SASS coder attempting to cause a denial of service. Apostrophe developers would in any case be able to contribute JavaScript as well and so are already expected to be trusted parties. This issue must be resolved upstream in packages including both `stylelint` and `vue-loader` which have considerable work to do before supporting `postcss` 8.x, and in any case public access to write SASS is not part of the attack surface of Apostrophe.

### Changes

- When logging out on a page that only exists in draft form, or a page with access controls, you are redirected to the home page rather than seeing a 404 message.

- Rich text editor upgraded to [tiptap 2.x beta](https://www.tiptap.dev) :tada:. On the surface not a lot has changed with the upgrade, but tiptap 2 has big improvements in terms of speed, composability, and extension support. [See the technical differences of tiptap 1 and 2 here](https://www.tiptap.dev/overview/upgrade-guide#reasons-to-upgrade-to-tiptap-2x)

## 3.0.0-beta.2 - 2021-05-21

### **Breaks**

- The `updateModified: false` option, formerly supported only by `apos.doc.update`, has been renamed to `setModified: false` and is now supported by `apos.doc.insert` as well. If explicitly set to false, the insert and update methods will leave the `modified` property alone, rather than trying to detect or infer whether a change has been made to the draft relative to the published version.
- The `permission` module no longer takes an `interestingTypes` option. Instead, doc type managers may set their `showPermissions` option to `true` to always be broken out separately in the permissions explorer, or explicitly set it to `false` to never be mentioned at all, even on a list of typical piece types that have the same permissions. This allows module creators to ship the right options with their modules rather than requiring the developer to hand-configure `interestingTypes`.
- When editing users, the permissions explorer no longer lists "submitted draft" as a piece type.
- Removed `apos.adminBar.group` method, which is unlikely to be needed in 3.x. One can group admin bar items into dropdowns via the `groups` option.
- Raw HTML is no longer permitted in an `apos.notify` message parameter. Instead, `options.buttons` is available. If present, it must be an array of objects with `type` and `label` properties. If `type` is `'event'` then that button object must have `name` and `data` properties, and when clicked the button will trigger an apos bus event of the given `name` with the provided `data` object. Currently `'event'` is the only supported value for `type`.

### Adds

- The name `@apostrophecms/any-page-type` is now accepted for relationships that should match any page. With this change, the doc type manager module name and the type name are now identical for all types in 3.x. However, for backwards compatibility `@apostrophecms/page` is still accepted. `apos.doc.getManager` will accept either name.
- Sets the project root-level `views` directory as the default fallback views directory. This is no longer a necessary configuration in projects unless they want to change it on the `@apostrophecms/template` option `viewsFolderFallback`.
- The new `afterAposScripts` nunjucks block allows for pushing markup after Apostrophe's asset bundle script tag, at the end of the body. This is a useful way to add a script tag for Webpack's hot reload capabilities in development while still ensuring that Apostrophe's utility methods are available first, like they are in production.
- An `uploadfs` option may be passed to the `@apostrophecms/asset` module, in order to pass options configuring a separate instance of `uploadfs` specifically for the static assets. The `@apostrophecms/uploadfs` module now exports a method to instantiate an uploadfs instance. The default behavior, in which user-uploaded attachments and static assets share a single instance of uploadfs, is unchanged. Note that asset builds never use uploadfs unless `APOS_UPLOADFS_ASSETS=1` is set in the environment.
- `AposButtonSplit` is a new UI component that combines a button with a context menu. Users can act on a primary action or change the button's function via menu button to the right of the button itself.
- Developers can now pass options to the `color` schema field by passing a `pickerOptions` object through your field. This allows for modifying/removing the default color palette, changing the resulting color format, and disabling various UI. For full set of options [see this example](https://github.com/xiaokaike/vue-color/blob/master/src/components/Sketch.vue)
- `AposModal` now emits a `ready` event when it is fully painted and can be interacted with by users or code.
- The video widget is now compatible with vimeo private videos when the domain is on the allowlist in vimeo.

### Changes

- You can now override the parked page definition for the home page without copying the entirety of `minimumPark` from the source code. Specifically, you will not lose the root archive page if you park the home page without explicitly parking the archive page as well. This makes it easier to choose your own type for the home page, in lieu of `@apostrophecms/home-page`.

### Fixes

- Piece types like users that have a slug prefix no longer trigger a false positive as being "modified" when you first click the "New" button.
- The `name` option to widget modules, which never worked in 3.x, has been officially removed. The name of the widget type is always the name of the module, with the `-widget` suffix removed.
- The home page and other parked pages should not immediately show as "pending changes."
- In-context editing works properly when the current browser URL has a hash (portion beginning with `#`), enabling the use of the hash for project-specific work. Thanks to [https://stepanjakl.com/](Štěpán Jákl) for reporting the issue.
- When present, the `apos.http.addQueryToUrl` method preserves the hash of the URL intact.
- The home page and other parked pages should not immediately show as "pending changes."
- The browser-side `apos.http.parseQuery` function now handles objects and arrays properly again.
- The in-context menu for documents has been refactored as a smart component that carries out actions on its own, eliminating a great deal of redundant code, props and events.
- Added additional retries when binding to the port in a dev environment.
- The "Submit" button in the admin bar updates properly to "Submitted" if the submission happens in the page settings modal.
- Skipping positional arguments in fragments now works as expected.
- The rich text editor now supports specifying a `styles` array with no `p` tags properly. A newly added rich text widget initially contains an element with the first style, rather than always a paragraph. If no styles are configured, a `p` tag is assumed. Thanks to Stepan Jakl for reporting the issue.

### Changes

- Editor modal's Save button (publish / save draft / submit) now updated to use the `AposSplitButton` component. Editors can choose from several follow-up actions that occur after save, including creating another piece of content of the same type, being taken to the in-context version of the document, or being returned to the manager. Editor's selection is saved in localstorage, creating a remembered preference per content type.

## 3.0.0-beta.1.1 - 2021-05-07

### Fixes

- A hotfix for an issue spotted in beta 1 in our demo: all previously published pages of sites migrated from early alpha releases had a "Draft" label until published again.

## 3.0.0-beta.1 - 2021-05-06

### **Breaks**

- Removes the `firstName` and `lastName` fields in user pieces.
- The query parameters `apos-refresh`, `apos-edit`, `apos-mode` and `apos-locale` are now `aposRefresh`, `aposEdit`, `aposMode`and `aposLocale`. Going forward all query parameters will be camelCase for consistency with query builders.

### Changes

- Archiving a page or piece deletes any outstanding draft in favor of archiving the last published version. Previously the behavior was effectively the opposite.
- "Publish Changes" button label has been changes to "Update".
- Draft mode is no longer the default view for published documents.
- The page and piece manager views now display the title, etc. of the published version of a document, unless that document only exists in draft form. However a label is also provided indicating if a newer draft is in progress.
- Notifications have been updated with a new visual display and animation style.

### **Adds**

- Four permissions roles are supported and enforced: guest, contributor, editor and admin. See the documentation for details. Pre-existing alpha users are automatically migrated to the admin role.
- Documents in managers now have context sensitive action menus that allow actions like edit, discard draft, archive, restore, etc.
- A fragment call may now have a body using `rendercall`, just like a macro call can have a body using `call`. In addition, fragments can now have named arguments, just like macros. Many thanks to Miro Yovchev for contributing this implementation.
- Major performance improvement to the `nestedModuleSubdirs` option.
- Updates URL fields and oEmbed URL requests to use the `httpsFix` option in launder's `url()` method.
- Documents receive a state label based on their document state (draft, pending, pending updates)
- Contributors can submit drafts for review ("Submit" versus "Submit Updates").
- Editors and admins can manage submitted drafts.
- Editors and admins can easily see the number of proposed changes awaiting their attention.
- Support for virtual piece types, such as submitted drafts, which in actuality manage more than one type of doc.
- Confirm modals now support a schema which can be assessed after confirmation.
- When archiving and restoring pages, editors can chose whether the action affects only this document or this document + children
- Routes support the `before` syntax, allowing routes that are added to Express prior to the routes or middleware of another module. The syntax `before: 'middleware:moduleName'` must be used to add the route prior to the middleware of `moduleName`. If `middleware:` is not used, the route is added before the routes of `moduleName`. Note that normally all middleware is added before all routes.
- A `url` property can now optionally be specified when adding middleware. By default all middleware is global.
- The pieces REST GET API now supports returning only a count of all matching pieces, using the `?count=1` query parameter.
- Admin bar menu items can now specify a custom Vue component to be used in place of `AposButton`.
- Sets `username` fields to follow the user `title` field to remove an extra step in user creation.
- Adds default data to the `outerLayoutBase.html` `<title>` tag: `data.piece.title or data.page.title`.
- Moves the core UI build task into the start up process. The UI build runs automatically when `NODE_ENV` is *not* 'production' and when:
  1. The build folder does not yet exist.
  2. The package.json file is newer than the existing UI build.
  3. You explicitly tell it to by setting the environment variable `CORE_DEV=1`
- The new `._ids(_idOrArrayOfIds)` query builder replaces `explicitOrder` and accepts an array of document `_id`s or a single one. `_id` can be used as a multivalued query parameter. Documents are returned in the order you specify, and just like with single-document REST GET requests, the locale of the `_id`s is overridden by the `aposMode` query parameter if present.
- The `.withPublished(true)` query builder adds a `_publishedDoc` property to each returned draft document that has a published equivalent. `withPublished=1` can be used as a query parameter. Note this is not the way to fetch only published documents. For that, use `.locale('en:published')` or similar.
- The server-side implementation of `apos.http.post` now supports passing a `FormData` object created with the `[form-data](https://www.npmjs.com/package/form-data)` npm module. This keeps the API parallel with the browser-side implementation and allows for unit testing the attachments feature, as well as uploading files to internal and external APIs from the server.
- `manuallyPublished` computed property moved to the `AposPublishMixin` for the use cases where that mixin is otherwise warranted.
- `columns` specified for a piece type's manage view can have a name that uses "dot notation" to access a subproperty. Also, for types that are localized, the column name can begin with `draft:` or `published:` to specifically display a property of the draft or published version of the document rather than the best available. When a prefix is not used, the property comes from the published version of the document if available, otherwise from the draft.
- For page queries, the `children` query builder is now supported in query strings, including the `depth` subproperty. For instance you could fetch `/api/v1/@apostrophecms/page/id-of-page?children=1` or `/api/v1/@apostrophecms/page/id-of-page?children[depth]=3`.
- Setting `APOS_LOG_ALL_QUERIES=1` now logs the projection, skip, limit and sort in addition to the criteria, which were previously logged.

### **Fixes**

- Fragments can now call other fragments, both those declared in the same file and those imported, just like macros calling other macros. Thanks to Miro Yovchev for reporting the issue.
- There was a bug that allowed parked properties, such as the slug of the home page, to be edited. Note that if you don't want a property of a parked page to be locked down forever you can use the `_defaults` feature of parked pages.
- A required field error no longer appears immediately when you first start creating a user.
- Vue warning in the pieces manager due to use of value rather than name of column as a Vue key. Thanks to Miro Yovchev for spotting the issue.
- "Save Draft" is not an appropriate operation to offer when editing users.
- Pager links no longer break due to `aposRefresh=1` when in edit mode. Also removed superfluous `append` query parameter from these.
- You may now intentionally clear the username and slug fields in preparation to type a new value. They do not instantly repopulate based on the title field when you clear them.
- Language of buttons, labels, filters, and other UI updated and normalized throughout.
- A contributor who enters the page tree dialog box, opens the editor, and selects "delete draft" from within the editor of an individual page now sees the page tree reflect that change right away.
- The page manager listens for content change events in general and its refresh mechanism is robust in possible situations where both an explicit refresh call and a content change event occur.
- Automatically retries once if unable to bind to the port in a dev environment. This helps with occasional `EADDRINUSE` errors during nodemon restarts.
- Update the current page's context bar properly when appropriate after actions such as "Discard Draft."
- The main archive page cannot be restored, etc. via the context menu in the page tree.
- The context menu and "Preview Draft" are both disabled while errors are present in the editor dialog box.
- "Duplicate" should lead to a "Publish" button, not an "Update" button, "Submit" rather than "Submit Update," etc.
- When you "Duplicate" the home page you should be able to set a slug for the new page (parked properties of parked pages should be editable when making a duplicate).
- When duplicating the home page, the suggested slug should not be `/` as only one page can have that slug at a time.
- Attention is properly called to a slug conflict if it exists immediately when the document is opened (such as making a copy where the suggested slug has already been used for another copy).
- "Preview Draft" never appears for types that do not use drafts.
- The toggle state of admin bar utility items should only be mapped to an `is-active` class if, like palette, they opt in with `toggle: true`
- Fixed unique key errors in the migrate task by moving the parking of parked pages to a new `@apostrophecms/migrate:after` event handler, which runs only after migrations, whether that is at startup (in dev) or at the end of the migration task (in production).
- UI does not offer "Archive" for the home page, or other archived pages.
- Notification checks and other polling requests now occur only when the tab is in the foreground, resolving a number of problems that masqueraded as other bugs when the browser hit its connection limit for multiple tabs on the same site.
- Parked pages are now parked immediately after database migrations are checked and/or run. In dev this still happens at each startup. In production this happens when the database is brand new and when the migration task is manually run.

## 3.0.0-alpha.7 - 2021-04-07

### Breaks

- The `trash` property has been renamed `archived`, and throughout the UI we refer to "archiving" and the "archive" rather than "move to trash" and the "trash can." A database migration is included to address this for existing databases. However, **if you set the minimumPark option, or used a boilerplate in which it is set,** you will need to \*\*change the settings for the `parkedId: 'trash'` page to match those [currently found in the `minimumPark` option setting in the `@apostrophecms/page` source code](https://github.com/apostrophecms/apostrophe/blob/481252f9bd8f42b62648a0695105e6e9250810d3/modules/%40apostrophecms/page/index.js#L25-L32).

### Adds

- General UX and UI improvements to the experience of moving documents to and from the archive, formerly known as the trash.
- Links to each piece are available in the manage view when appropriate.
- Search is implemented in the media library.
- You can now pass core widgets a `className` option when configuring them as part of an area.
- `previewDraft` for pieces, adds a Preview Draft button on creation for quick in-context editing. Defaults to true.

### Changes

- Do not immediately redirect to new pages and pieces.
- Restored pieces now restore as unpublished drafts.
- Refactored the admin bar component for maintainability.
- Notification style updates

### Fixes

- Advisory lock no longer triggers an update to the modification timestamp of a document.
- Attempts to connect Apostrophe 3.x to an Apostrophe 2.x database are blocked to prevent content loss.
- "Save as Draft" is now available as soon as a new document is created.
- Areas nested in array schema fields can now be edited in context.
- When using `apos.image.first`, the alt attribute of the image piece is available on the returned attachment object as `._alt`. In addition, `_credit` and `_creditUrl` are available.
- Fixes relating to the editing of widgets in nested areas, both on the page and in the modal.
- Removed published / draft switch for unpublished drafts.
- "Publish Changes" appears only at appropriate times.
- Notifications moved from the bottom right of the viewport to the bottom center, fixing some cases of UI overlap.

## 3.0.0-alpha.6.1 - 2021-03-26

### Fixes

- Conditional fields (`if`) and the "following values" mechanism now work properly in array item fields.
- When editing "Page Settings" or a piece, the "publish" button should not be clickable if there are errors.

## 3.0.0-alpha.6 - 2021-03-24

### Adds

- You can "copy" a page or a piece via the ⠇ menu.
- When moving the current page or piece to the trash, you are taken to the home page.
- `permissions: false` is supported for piece and page insert operations.
- Adds note to remove deprecated `allowedInChooser` option on piece type filters.
- UX improvement: "Move to Trash" and "Restore" buttons added for pieces, replacing the boolean field. You can open a piece that is in the trash in a read-only way in order to review it and click "Restore."
- Advisory lock support has been completed for all content types, including on-page, in-context editing. This prevents accidental conflicts between editors.
- Image widgets now accept a `size` context option from the template, which can be used to avoid sending a full-width image for a very small placement.
- Additional improvements.

### Fixes

- Fixes error from missing `select` method in `AposPiecesManager` component.
- No more migration messages at startup for brand-new sites.
- `max` is now properly implemented for relationships when using the manager dialog box as a chooser.
- "Trash" filter now displays its state properly in the piece manager dialog box.
- Dragging an image to the media library works reliably.
- Infinite loop warning when editing page titles has been fixed.
- Users can locate the tab that still contains errors when blocked from saving a piece due to schema field errors.
- Calling `insert` works properly in the `init` function of a module.
- Additional fixes.

### Breaks

- Apostrophe's instance of `uploadfs` has moved from `apos.attachment.uploadfs` to `apos.uploadfs`. The `uploadfs` configuration option has similarly moved from the `@apostrophecms/attachment` module to the `@apostrophecms/uploadfs` module. `imageSizes` is still an option to `@apostrophecms/attachment`.

## 3.0.0-alpha.5 - 2021-02-11

- Conditional fields are now supported via the new `if` syntax. The old 2.x `showFields` feature has been replaced with `if: { ... }`.
- Adds the option to pass context options to an area for its widgets following the `with` keyword. Context options for widgets not in that area (or that don't exist) are ignored. Syntax: `{% area data.page, 'areaName' with { '@apostrophecms/image: { size: 'full' } } %}`.
- Advisory locking has been implemented for in-context editing, including nested contexts like the palette module. Advisory locking has also been implemented for the media manager, completing the advisory locking story.
- Detects many common configuration errors at startup.
- Extends `getBrowserData` in `@apostrophecms/doc-type` rather than overwriting the method.
- If a select element has no default, but is required, it should default to the first option. The select elements appeared as if this were the case, but on save you would be told to make a choice, forcing you to change and change back. This has been fixed.
- Removes 2.x piece module option code, including for `contextual`, `manageViews`, `publishMenu`, and `contextMenu`.
- Removes admin bar module options related to 2.x slide-out UI: `openOnLoad`, `openOnHomepageLoad`, `closeDelay`.
- Fixed a bug that allowed users to appear to be in edit mode while looking at published content in certain edge cases.
- The PATCH API for pages can now infer the correct \_id in cases where the locale is specified in the query string as an override, just like other methods.
- Check permissions for the delete and publish operations.
- Many bug fixes.

### Breaks

- Changes the `piecesModuleName` option to `pieceModuleName` (no "s") in the `@apostrophecms/piece-page-type` module. This feature is used only when you have two or more piece page types for the same piece type.

## 3.0.0-alpha.4.2 - 2021-01-27

- The `label` option is no longer required for widget type modules. This was already true for piece type and page type modules.
- Ability to namespace asset builds. Do not push asset builds to uploadfs unless specified.

### Breaking changes

- Removes the `browser` module option, which was only used by the rich text widget in core. All browser data should now be added by extending or overriding `getBrowserData` in a module. Also updates `getComponentName` to reference `options.components` instead of `options.browser.components`.

## 3.0.0-alpha.4.1

- Hotfix: the asset module now looks for a `./release-id` file (relative to the project), not a `./data/release-id` file, because `data` is not a deployed folder and the intent of `release-id` is to share a common release identifier between the asset build step and the deployed instances.

## 3.0.0-alpha.4

- **"Fragments" have been added to the Apostrophe template API, as an alternative to Nunjucks' macros, to fully support areas and async components.** [See the A3 alpha documentation](https://a3.docs.apos.dev/guide/widgets-and-templates/fragments.html) for instructions on how to use this feature.
- **CSS files in the `ui/public` subdirectory of any module are now bundled and pushed to the browser.** This allows you to efficiently deliver your CSS assets, just as you can deliver JS assets in `ui/public`. Note that these assets must be browser-ready JS and CSS, so it is customary to use your own webpack build to generate them. See [the a3-boilerplate project](https://github.com/apostrophecms/a3-boilerplate) for an example, especially `webpack.config.js`.
- **More support for rendering HTML in REST API requests.** See the `render-areas` query parameter in [piece and page REST API documentation](https://a3.docs.apos.dev/reference/api/pieces.html#get-api-v1-piece-name).
- **Context bar takeover capability,** for situations where a secondary document should temporarily own the undo/redo/publish UI.
- **Unpublished pages in the tree** are easier to identify
- **Range fields** have been added.
- **Support for npm bundles is back.** It works just like in 2.x, but the property is `bundle`, not `moogBundle`. Thanks to Miro Yovchev.

### Breaking changes

- **A3 now uses webpack 5.** For now, **due to a known issue with vue-loader, your own project must also be updated to use webpack 5.** The a3-boilerplate project has been updated accordingly, so you may refer to [the a3-boilerplate project](https://github.com/apostrophecms/a3-boilerplate) for an example of the changes to be made, notably in `webpack.config.js` and `package.json`. We are in communication with upstream developers to resolve the issue so that projects and apostrophe core can use different major versions of webpack.

## 3.0.0-alpha.3

Third alpha release of 3.x. Introduced draft mode and the "Publish Changes" button.

## 3.0.0-alpha.2

Second alpha release of 3.x. Introduced a distinct "edit" mode.

## 3.0.0-alpha.1

First alpha release of 3.x.
