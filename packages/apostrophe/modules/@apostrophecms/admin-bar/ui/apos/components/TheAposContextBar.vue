<template>
  <div :class="classes">
    <template v-if="contextBarActive">
      <div class="apos-admin-bar__control-group">
        <TheAposContextUndoRedo
          :v-if="editMode"
          :can-undo="canUndo"
          :can-redo="canRedo"
          @undo="undo"
          @redo="redo"
        />
        <TheAposContextBreakpointPreviewMode
          v-if="isBreakpointPreviewModeEnabled"
          :screens="breakpointPreviewModeScreens"
          :resizable="breakpointPreviewModeResizable"
          @switch-breakpoint-preview-mode="addContextLabel"
          @reset-breakpoint-preview-mode="removeContextLabel"
        />
        <TheAposSavingIndicator
          :key="'status'"
          :retrying="retrying"
          :editing="editing"
          :saving="saving"
          :saved="saved"
        />
      </div>

      <TheAposContextTitle
        v-if="!hasCustomUi"
        class="apos-admin-bar__control-group"
        :context="context"
        :draft-mode="draftMode"
        @switch-draft-mode="switchDraftMode"
      />
      <TheAposContextModeAndSettings
        ref="modeAndSettings"
        class="apos-admin-bar__control-group"
        :context="context"
        :published="published"
        :edit-mode="editMode"
        :has-custom-ui="hasCustomUi"
        :can-publish="canPublish"
        :ready-to-publish="readyToPublish"
        :custom-publish-label="customPublishLabel"
        @switch-edit-mode="switchEditMode"
        @publish="onPublish"
      />
    </template>
  </div>
</template>

<script>
import { mapState } from 'pinia';
import { markRaw, toRaw } from 'vue';
import { klona } from 'klona';
import { getTabId, getOutsideSave } from 'Modules/@apostrophecms/ui/utils';
import AposPublishMixin from 'Modules/@apostrophecms/ui/mixins/AposPublishMixin';
import AposAdvisoryLockMixin from 'Modules/@apostrophecms/ui/mixins/AposAdvisoryLockMixin';
import { useModalStore } from 'Modules/@apostrophecms/ui/stores/modal';
import { useWidgetStore } from 'Modules/@apostrophecms/ui/stores/widget';
import { isWithoutHistory } from 'Modules/@apostrophecms/admin-bar/lib/history.js';
import { replay, html } from 'Modules/@apostrophecms/rich-text-widget/lib/context-history.js';
import * as editorRegistry from 'Modules/@apostrophecms/rich-text-widget/lib/editor-registry.js';
import { useContextOperationsStore } from 'Modules/@apostrophecms/ui/stores/contextOperations.js';
// See Changes belongs to the versions module, but its payload must load
// before the page markup goes in, which only `refresh` can order. The points
// marked "versions module" are the ones that could move there
import { useSeeChangesStore } from 'Modules/@apostrophecms/document-versions/stores/seeChanges.js';

// Undo history deeper than this is forgotten, oldest first
const maxHistory = 500;

// The key of a patch that does nothing but set one value, as opposed to one
// that operates on a list, such as `$push`
function singleValueKey(patch) {
  const keys = Object.keys(patch);
  return ((keys.length === 1) && !keys[0].startsWith('$')) ? keys[0] : null;
}

// The keys of an entry for the undo history, as opposed to a bare patch,
// which is what `context-edited` was given before undo could be done
// without replaying every edit since the page was loaded
const entryKeys = [ 'patch', 'inverse', 'target', 'onSaved' ];

// The `onSaved` callbacks of the patches waiting to be saved, by patch
const onSavedByPatch = new WeakMap();

// Widgets busy while a write from outside the page is under way, by the
// document `_id` it writes, see `onContentChangeStarting`
const busyWrites = new Map();
// A write whose end never arrives leaves nothing busy longer than this
const busyTimeout = 30000;

export default {
  name: 'TheAposContextBar',
  mixins: [ AposPublishMixin, AposAdvisoryLockMixin ],
  emits: [ 'visibility-changed' ],
  data() {
    const query = apos.http.parseQuery(location.search);
    // If the URL references a draft, go into draft mode but then clean up the
    // URL
    const draftMode = query.aposMode || 'published';
    if (draftMode === 'draft') {
      const newQuery = { ...query };
      delete newQuery.aposMode;
      history.replaceState(null, '', apos.http.addQueryToUrl(location.href, newQuery));
    }
    return {
      // The undo history: one entry per action, see `onContextEdited` and
      // `onContextHistoryRecord`
      patchesSinceLoaded: [],
      undone: [],
      // Forward patches of entries forgotten from the bottom of the history,
      // still needed to replay it from `original` (see
      // `refreshAfterHistoryChange`)
      committedPatches: [],
      // The entry the next edit may still be merged into, if it is part of
      // the same burst of typing
      mergeableEntryId: null,
      // The draft's `updatedAt` when edit mode was left, to tell on the way
      // back whether someone else saved it meanwhile (see
      // `checkHistoryOnReturn`)
      editLeftUpdatedAt: null,
      nextEntryId: 1,
      historyBusy: false,
      savePromise: null,
      patchesSinceSave: [],
      // Fields an editor on the page wrote from outside, handed over for the
      // next save, by path (see `AposEditorMixin`)
      outsidePending: {},
      editMode: false,
      // See Changes, a mode within edit mode: the page shows the changes of
      // the draft since its last publication. Never remembered across
      // page loads
      seeChanges: false,
      draftMode,
      queryDraftMode: query.aposMode,
      original: null,
      saving: false,
      editing: false,
      editingTimeout: null,
      retrying: false,
      saved: false,
      savingTimeout: null,
      published: null,
      context: window.apos.adminBar.context
        ? {
          ...window.apos.adminBar.context
        }
        : {},
      contextStack: [],
      // If a published context doc itself is not editable this will contain a
      // hint that the draft version is editable, when appropriate. It should
      // only be consulted when the context doc is published and not editable
      draftIsEditable: false
    };
  },
  computed: {
    ...mapState(useModalStore, [ 'hasChooserModal' ]),
    contextBarActive() {
      return window.apos.adminBar.contextBar &&
        (this.canEdit || this.moduleOptions.canLocalize);
    },
    canEdit() {
      return this.context._edit || ((this.context.aposLocale && this.context.aposLocale.endsWith(':published')) &&
        this.draftIsEditable);
    },
    classes() {
      if (!this.contextBarActive) {
        return {};
      } else {
        return {
          'apos-admin-bar__row': true,
          'apos-admin-bar__row--utils': true
        };
      }
    },
    needToAutosave() {
      return !!this.patchesSinceSave.length;
    },
    canPublish() {
      return this.context._publish || apos.modules[this.context.type].canPublish;
    },
    readyToPublish() {
      if (this.canPublish) {
        return this.context.modified && (!this.needToAutosave) && (!this.editing);
      } else if (this.context.submitted) {
        return this.context.updatedAt > this.context.submitted.at;
      } else if (this.context.lastPublishedAt) {
        return this.context.updatedAt > this.context.lastPublishedAt;
      } else {
        return true;
      }
    },
    moduleOptions() {
      return window.apos.adminBar;
    },
    action() {
      return apos.modules[this.context.type].action;
    },
    hasCustomUi() {
      return this.contextStack.length > 0;
    },
    customPublishLabel() {
      return (this.hasCustomUi && apos.modules[this.context.type].publishLabel) || null;
    },
    canUndo() {
      return this.patchesSinceLoaded.length > 0;
    },
    canRedo() {
      return this.undone.length > 0;
    },
    autopublish() {
      return this.context.autopublish ?? this.moduleOptions.autopublish;
    },
    isBreakpointPreviewModeEnabled() {
      return this.moduleOptions.breakpointPreviewMode.enable || false;
    },
    breakpointPreviewModeScreens() {
      return this.moduleOptions.breakpointPreviewMode.screens || {};
    },
    breakpointPreviewModeResizable() {
      return this.moduleOptions.breakpointPreviewMode.resizable || false;
    }
  },
  watch: {
    editMode(newVal) {
      window.apos.adminBar.editMode = newVal;
      apos.bus.$emit('admin-bar-edit-mode', newVal);
    },
    seeChanges(newVal) {
      window.apos.adminBar.seeChanges = newVal;
      useContextOperationsStore().setChecked('see-changes', newVal);
      // Versions module
      useSeeChangesStore().setActive(newVal);
    },
    contextBarActive() {
      this.$nextTick(() => {
        this.$emit('visibility-changed');
      });
    }
  },
  async mounted() {
    apos.bus.$on('revert-published-to-previous', this.onRevertPublishedToPrevious);
    apos.bus.$on('set-context', this.onSetContext);
    apos.bus.$on('push-context', this.onPushContext);
    apos.bus.$on('pop-context', this.onPopContext);
    apos.bus.$on('context-editing', this.onContextEditing);
    apos.bus.$on('context-edited', this.onContextEdited);
    apos.bus.$on('outside-handed-over', this.onOutsideHandedOver);
    apos.bus.$on('context-history-record', this.onContextHistoryRecord);
    apos.bus.$on('content-changed', this.onContentChanged);
    apos.bus.$on('content-change-starting', this.onContentChangeStarting);
    apos.bus.$on('content-change-settled', this.onContentChangeSettled);
    // Versions module: its See Changes operation
    apos.bus.$on('see-changes', this.onSeeChanges);

    window.addEventListener('beforeunload', this.onBeforeUnload);
    window.addEventListener('storage', this.onStorage);

    // Kept as an alias of the ui module's tab id
    window.apos.adminBar.tabId = getTabId();
    window.apos.adminBar.editMode = false;
    window.apos.adminBar.seeChanges = false;
    window.apos.adminBar.setEditMode = this.setEditMode;
    window.apos.adminBar.hasUnsavedChanges = this.hasUnsavedChanges;
    const lastBaseContext = JSON.parse(sessionStorage.getItem('aposLastBaseContext') || '{}');
    // Explicit query parameter beats our state on the previous page
    lastBaseContext.draftMode = this.queryDraftMode || lastBaseContext.draftMode;
    if (lastBaseContext.aposDocId === this.context.aposDocId) {
      if (lastBaseContext.draftMode !== this.draftMode) {
        await this.setContext({ mode: lastBaseContext.draftMode });
      }
      if (this.editMode !== lastBaseContext.editMode) {
        await this.switchEditMode(true);
      }
    }
    await this.updateDraftIsEditable();
    this.rememberLastBaseContext();
    this.published = await this.getPublished();

    apos.util.onReadyAndRefresh(() => {
      if (window.apos.adminBar.scrollPosition) {
        setTimeout(() => {
          window.scroll({
            left: window.apos.adminBar.scrollPosition.x,
            top: window.apos.adminBar.scrollPosition.y
          });
          window.apos.adminBar.scrollPosition = null;
        }, 0);
      }
    });
  },
  methods: {
    // Implements the `set-context` Apostrophe event, which can change the mode
    // (`draft` or `published`), the locale (such as `en`), and the context
    // document (`doc`). Navigates to `doc._url` if it differs from the
    // browser's current URL in the new mode, whether it is the current context
    // doc or not.
    //
    // Accepts `mode`, `locale` and `doc` properties in its options object.
    // Whether the mode and locale are changing or not, if the `_url` of `doc`
    // in the final mode and locale does not match the current URL, navigate to
    // it. `doc` becomes the new context doc if it is not already.
    //
    // You should not emit `set-context` with a doc that has no `_url`, nor
    // do you need to because the user's browsing context does not change
    // when creating such a doc.
    //
    // If `locale` or `mode` are not passed, those parameters remain unchanged.
    // If `doc` is not passed the current context doc is assumed.
    //
    // See also `onPushContext` and `onPopContext` for a way to set a temporary
    // context document, such as global or palette, while it is being edited
    // "on the page."
    //
    // TODO: locales are not fully implemented in the UI yet. They are
    // considered in this API to reduce bc breaks in forthcoming betas.
    async onSetContext({
      mode,
      locale,
      doc
    }) {
      await this.setContext({
        mode,
        locale,
        doc,
        navigate: true
      });
      apos.bus.$emit('context-changed', {
        mode,
        locale,
        doc
      });
    },
    async onPushContext({
      doc
    }) {
      await this.leaveSeeChanges({ refresh: false });
      if (!this.draftMode !== 'draft') {
        await this.switchDraftMode('draft');
      }
      if (!this.editMode) {
        await this.switchEditMode(true);
      }
      this.contextStack.push({
        doc: this.context,
        original: this.original,
        patchesSinceLoaded: this.patchesSinceLoaded,
        undone: this.undone,
        committedPatches: this.committedPatches
      });
      this.original = klona(doc);
      this.patchesSinceLoaded = [];
      this.undone = [];
      this.committedPatches = [];
      this.mergeableEntryId = null;
      await this.setContext({
        doc,
        mode: 'draft',
        navigate: false
      });
      // So that on-page areas react like foreign areas while
      // palette or another nested context is up
      await this.refresh();
    },
    async onPopContext() {
      const layer = this.contextStack.pop();
      this.original = layer.original;
      this.patchesSinceLoaded = layer.patchesSinceLoaded;
      this.undone = layer.undone;
      this.committedPatches = layer.committedPatches;
      this.mergeableEntryId = null;
      await this.setContext({
        doc: layer.doc
      });
      // So that areas revert to being editable
      await this.refresh();
    },
    // Accept a hint that a user is actively typing and/or manipulating controls
    // and it would best not to enable a save button or a "...Saved" indication
    // yet to avoid a frenetic display and/or a situation where not everything
    // is ready to be saved yet.
    //
    // If the event is emitted with a boolean value of `true`, the emitter takes
    // responsibility for later emitting `false` to indicate active
    // typing/manipulating is no longer in progress. If the event is emitted
    // with no value then there is a 1100-millisecond, debounced timeout.

    async onContextEditing(state) {
      if ((typeof state) === 'boolean') {
        this.editing = state;
      } else {
        if (!this.editing) {
          this.editing = true;
        }
        if (this.editingTimeout) {
          clearTimeout(this.editingTimeout);
        }
        this.editingTimeout = setTimeout(() => {
          this.editing = false;
          // Wait slightly longer than the rich text editor does
          // before sending us a context-edited event
        }, 1100);
      }
    },
    async onPublish() {
      if (!this.canPublish) {
        const submitted = await this.submitDraft(this.context);
        if (submitted) {
          this.context = {
            ...this.context,
            submitted
          };
        }
      } else {
        const published = await this.publish(this.context);
        if (published) {
          this.context = {
            ...this.context,
            lastPublishedAt: Date.now(),
            modified: false
          };
          this.published = published;
        }
      }
    },
    // `apos.adminBar.hasUnsavedChanges()`: the page has in-context changes
    // not saved yet, being saved or still being typed, the state that asks
    // before the page is left. Reactive when read inside a watcher
    hasUnsavedChanges() {
      return Boolean(this.patchesSinceSave.length || this.saving || this.editing);
    },
    onBeforeUnload(e) {
      if (this.hasUnsavedChanges()) {
        e.preventDefault();
        // No actual control over the message is possible in modern browsers,
        // but Chrome requires we set a string here
        e.returnValue = '';
      }
    },
    async save() {
      let saved = false;
      // More patches could get pushed during the async call to
      // send the previous batch, so keep going until we clear
      // the queue
      while (this.patchesSinceSave.length) {
        const patchesSinceSave = this.patchesSinceSave;
        this.retrying = false;
        this.saving = true;
        this.patchesSinceSave = [];
        try {
          this.saved = false;
          const body = {
            _patches: patchesSinceSave
          };
          const outside = this.outsidePending;
          if (Object.keys(outside).length) {
            body._outside = getOutsideSave(outside);
          }
          this.addLockToRequest(body);
          const doc = await apos.http.patch(`${this.action}/${this.context._id}`, {
            body
          });
          this.context = doc;
          if (body._outside) {
            this.outsidePending = Object.fromEntries(
              Object.entries(this.outsidePending)
                .filter(([ path ]) => !Object.hasOwn(outside, path))
            );
          }
          this.retrying = false;
          saved = true;
          this.settlePatches(patchesSinceSave, null);
        } catch (e) {
          if (this.isLockedError(e)) {
            this.settlePatches([ ...patchesSinceSave, ...this.patchesSinceSave ], e);
            await this.showLockedError(e);
            return this.lockNotAvailable();
          }
          if ((e.status >= 400) && (e.status < 500)) {
            // The server refused this change and will refuse it again, so
            // retrying would spin forever with nothing to show for it. Say
            // so, unless whoever made every change refused does, and let
            // whatever else is waiting through
            const raw = patchesSinceSave.map(patch => toRaw(patch));
            if (!raw.every(patch => onSavedByPatch.has(patch))) {
              // eslint-disable-next-line no-console
              console.error(e);
              apos.notify('apostrophe:changeNotSaved', {
                type: 'error',
                icon: 'alert-circle-icon'
              });
            }
            // Nothing to undo
            this.patchesSinceLoaded = this.patchesSinceLoaded.filter(entry => {
              const patch = toRaw(entry).patch;
              return !(raw.includes(patch) && onSavedByPatch.has(patch));
            });
            this.settlePatches(patchesSinceSave, e);
            continue;
          }
          this.patchesSinceSave = [ ...patchesSinceSave, ...this.patchesSinceSave ];
          // Wait 5 seconds between attempts if errors occur
          await new Promise((resolve, reject) => {
            setTimeout(() => resolve(), 5000);
          });
          this.retrying = true;
        }
      }
      this.saving = false;
      this.saved = true;
      // Versions module: See Changes shows the draft as saved
      if (saved && this.seeChanges) {
        await this.refresh({
          scrollcheck: true
        });
      }
    },
    onOutsideHandedOver({ fields }) {
      this.outsidePending = {
        ...this.outsidePending,
        ...fields
      };
    },
    // Calls the `onSaved` of each patch that has one
    settlePatches(patches, error) {
      for (const patch of patches.map(patch => toRaw(patch))) {
        const onSaved = onSavedByPatch.get(patch);
        onSavedByPatch.delete(patch);
        onSaved?.(error);
      }
    },
    // Switch the mode to 'published' or 'draft'.
    //
    // May refresh or navigate to another URL if needed, depending on whether
    // _url differs between draft and published. May do nothing if the mode
    // matches the existing one.
    async switchDraftMode(mode) {
      await this.setContext({
        mode
      });
    },
    // Implementation detail of onSetContext and onPushContext.
    // Carries out a refresh if not leaving the page.
    async setContext({
      mode,
      locale,
      doc,
      navigate = false
    }) {
      mode = mode || this.draftMode;
      locale = locale || apos.i18n.locale;
      doc = doc || this.context;
      if (!doc) {
        return;
      }

      if ((mode === this.draftMode) && (locale === apos.i18n.locale)) {
        if ((this.context._id === doc._id) && (!this.urlDiffers(doc._url))) {
          return;
        } else if (navigate && this.urlDiffers(doc._url)) {
          await this.unlock();
          return window.location.assign(doc._url);
        } else {
          await this.unlock();
        }
      }
      // The refresh or navigation below shows the page without the mode,
      // or, when the switch fails, the refresh after it
      const leftSeeChanges = this.seeChanges;
      await this.leaveSeeChanges({ refresh: false });
      try {
        // Returns the doc as represented in the new locale and mode
        const action = window.apos.modules[doc.type].action;
        const modeDoc = await apos.http.get(`${action}/${doc._id}`, {
          busy: true,
          qs: {
            aposMode: mode,
            aposLocale: locale
          }
        });
        if (navigate && (!modeDoc._url)) {
          await apos.alert({
            heading: 'apostrophe:pageDoesNotExistYet',
            description: 'apostrophe:pageDoesNotExistYetDescription',
            interpolate: {
              mode,
              locale
            }
          });
          if (leftSeeChanges) {
            await this.refresh();
          }
          return;
        }
        window.sessionStorage.setItem('aposStateChange', Date.now());
        window.sessionStorage.setItem('aposStateChangeSeen', '{}');
        // Published mode ends edit mode, and another locale is another
        // document, which edit mode locks below
        if ((mode === 'published') || (locale !== apos.i18n.locale)) {
          if ((mode === 'published') && this.editMode) {
            await this.leaveEdit();
          }
          await this.unlock();
        }
        if (mode === 'published') {
          this.editMode = false;
        }
        // Patch the module options. This is necessary because we're simulating
        // something that normally would involve a new page load, but without
        // the UX negatives of that. TODO: VueX as a long term fix
        window.apos.adminBar.context = modeDoc;
        window.apos.adminBar.contextId = modeDoc._id;
        this.context = modeDoc;
        this.published = await this.getPublished();
        await this.updateDraftIsEditable();
        this.draftMode = mode;
        if (navigate) {
          if (!await this.refreshOrReload(modeDoc._url)) {
            if (this.editMode) {
              if (!await this.lock(`${this.action}/${this.context._id}`)) {
                this.lockNotAvailable();
              }
            }
          }
        } else {
          if (this.editMode) {
            if (!await this.lock(`${this.action}/${this.context._id}`)) {
              this.lockNotAvailable();
            }
          }
          if (!this.contextStack.length) {
            // Refresh the context document on the page, if it is not a pushed
            // special case with its own rendering, like the palette
            await this.refresh();
          }
        }
      } catch (e) {
        if (e.status === 404) {
          // TODO don't get this far, check this in advance and disable it in
          // the UI
          await apos.alert({
            heading: 'apostrophe:doesNotExistYet',
            description: 'apostrophe:doesNotExistYetDescription'
          });
        } else {
          await apos.alert({
            heading: 'apostrophe:error',
            description: 'apostrophe:unableToSwitchModes'
          });
        }
        if (leftSeeChanges) {
          await this.refresh();
        }
      }
      this.rememberLastBaseContext();
    },
    // An edit to the context document. Accepts `{ patch, inverse, target }`:
    // the patch to save, the patch that takes it back (or a list of patches
    // that do, applied in order), and a description of
    // what was edited, so that undoing it can show the user where. See
    // `showTarget` for the properties of `target`.
    //
    // `onSaved(error)`, when given, is called with `null` once the patch is
    // saved, or with the error when the server refused it or the lock was
    // lost. A refused edit leaves the undo history, and when every patch
    // refused has an `onSaved`, telling the user is left to them.
    //
    // A bare patch is accepted too, as it was before. Such an edit can
    // still be undone, but only the old way: by replaying every edit since
    // the page was loaded and rendering the page again.
    onContextEdited(payload) {
      const isEntry = !!payload?.patch &&
        (typeof payload.patch === 'object') &&
        Object.keys(payload).every(key => entryKeys.includes(key));
      const patch = klona(isEntry ? payload.patch : payload);
      if (isWithoutHistory()) {
        // A change to save that is not an action of the user's to undo:
        // typing its editor already recorded step by step
        // (`onContextHistoryRecord`), or content an editor provisioned for
        // itself. Nothing to add to the history, and nothing about to be
        // redone was overwritten
        this.queuePatch(patch, payload.onSaved);
        return;
      }
      const entry = {
        id: this.nextEntryId++,
        patch,
        inverse: (isEntry && payload.inverse) ? klona(payload.inverse) : null,
        target: (isEntry && payload.target) ? { ...payload.target } : null
      };
      const top = this.patchesSinceLoaded.at(-1);
      if (
        this.editing &&
        entry.inverse &&
        (entry.target?.kind === 'field') &&
        top &&
        (top.id === this.mergeableEntryId) &&
        (top.target?.docId === entry.target.docId) &&
        (top.target?.patchKey === entry.target.patchKey)
      ) {
        // The user is still typing in the same field, and saving what they
        // have so far. Undo takes back the whole burst, so keep the inverse
        // from before it started
        top.patch = entry.patch;
      } else {
        this.pushEntry(entry);
        this.mergeableEntryId = (entry.target?.kind === 'field') ? entry.id : null;
      }
      this.undone = [];
      this.queuePatch(patch, isEntry ? payload.onSaved : null);
    },
    // What a rich text editor on the page did, as ProseMirror steps. The
    // editor saves the result by itself, see `isWithoutHistory`. Records that
    // continue the same typing are merged into one entry, as tiptap's own
    // history would group them
    onContextHistoryRecord(record) {
      const top = this.patchesSinceLoaded.at(-1);
      if (
        !record.newGroup &&
        top?.richText &&
        (top.id === this.mergeableEntryId) &&
        (top.richText.instanceKey === record.instanceKey)
      ) {
        const richText = top.richText;
        richText.steps.push(...record.steps);
        richText.inverses.push(...record.inverses);
        richText.docAfter = record.docAfter;
        richText.selectionAfter = record.selectionAfter;
      } else {
        const entry = {
          id: this.nextEntryId++,
          // Documents and steps are immutable, and would only be slowed
          // down by reactivity
          richText: markRaw({
            ...record,
            steps: [ ...record.steps ],
            inverses: [ ...record.inverses ]
          }),
          target: {
            kind: 'richText',
            patchKey: record.target,
            widgetId: record.target?.match(/^@([^.]+)\./)?.[1]
          }
        };
        this.pushEntry(entry);
        this.mergeableEntryId = entry.id;
      }
      this.undone = [];
    },
    pushEntry(entry) {
      this.patchesSinceLoaded.push(entry);
      if (this.patchesSinceLoaded.length > maxHistory) {
        const forgotten = this.patchesSinceLoaded.shift();
        for (const patch of this.forwardPatches(forgotten)) {
          this.commitPatch(patch);
        }
      }
    },
    // Remember what an edge too old to be undone did, so that the document
    // can still be rebuilt from `original` if an edit that has no inverse
    // has to be undone the old way
    commitPatch(patch) {
      const key = singleValueKey(patch);
      if (key) {
        // Setting a value outright makes every earlier setting of the same
        // value beside the point. Without this the list would grow by one
        // for every burst of typing in a long session
        this.committedPatches = this.committedPatches
          .filter(existing => singleValueKey(existing) !== key);
      }
      this.committedPatches.push(patch);
    },
    // The patches that make the edit in `entry`, in order: one, or several
    // for a write made outside the page
    forwardPatches(entry) {
      if (entry.richText) {
        return entry.richText.target
          ? [ { [entry.richText.target]: html(entry.richText, 'redo') } ]
          : [];
      }
      return [ entry.patch ].flat();
    },
    queuePatch(patch, onSaved) {
      if (onSaved) {
        onSavedByPatch.set(patch, onSaved);
      }
      this.patchesSinceSave.push(patch);
      if (!this.saving) {
        this.savePromise = this.save();
      }
    },
    // Resolves once everything queued so far has been saved
    async flushSaves() {
      if (this.patchesSinceSave.length && !this.saving) {
        this.savePromise = this.save();
      }
      await this.savePromise;
    },
    async onContentChanged(e) {
      if (this.hasChooserModal) {
        return;
      }

      if (
        (e.doc && (e.doc._id === this.context._id)) ||
        (e.docIds && e.docIds.includes(this.context._id))
      ) {
        if (e.action === 'delete') {
          if (!this.contextStack.length) {
            // With the current page gone, we need to move to safe ground
            location.assign(`${window.apos.prefix}/`);
          }
        } else {
          this.context = await apos.http.get(`${this.action}/${this.context._id}`, {
            busy: true
          });
        }
      }

      // Check that refresh hasn't been disabled for this page type
      const contextOptions = this.context
        ? apos.modules[this.context.type]
        : { contentChangedRefresh: true };
      if (!e.localeSwitched && contextOptions.contentChangedRefresh) {
        await this.refresh({
          scrollcheck: e.action === 'history'
        });
      }
    },
    // A write from outside the page, such as the assistant's, starts: the
    // widgets it names on this page are busy until it settles
    onContentChangeStarting({ docId, ids = [] } = {}) {
      if (docId !== this.context._id) {
        return;
      }
      this.clearBusy(docId);
      useWidgetStore().setBusyWidgets(ids, true);
      busyWrites.set(docId, {
        ids,
        timer: setTimeout(() => this.clearBusy(docId), busyTimeout)
      });
    },
    clearBusy(docId) {
      const busy = busyWrites.get(docId);
      if (!busy) {
        return;
      }
      clearTimeout(busy.timer);
      useWidgetStore().setBusyWidgets(busy.ids, false);
      busyWrites.delete(docId);
    },
    // A write from outside the page has settled, with `parts`, each part it
    // changed with its value before and after (see the harness's change
    // events). In edit mode it is one step of the undo history, shown in
    // place: writes of one request to the page fold into one step, unless
    // anything was done in between. Otherwise the page renders it again.
    //
    // What the editor is typing where the write landed is saved first, the
    // later save of the two. The write is then shown in place only while the
    // draft still holds it, else the page renders the draft as saved.
    //
    // A publish from outside (`published`) changes no draft content: the
    // page's document is read again in its mode, with its published copy,
    // and a page showing the published copy renders it again
    async onContentChangeSettled({
      docId, requestId, written, published, entryId, parts
    } = {}) {
      const busy = busyWrites.get(docId);
      try {
        if (written && published) {
          const document = _id => _id.replace(/:(draft|published)$/, '');
          if (document(docId) !== document(this.context._id)) {
            return;
          }
          this.context = await apos.http.get(`${this.action}/${this.context._id}`, {});
          this.published = await this.getPublished();
          if (this.draftMode === 'published') {
            await this.refresh();
          }
          return;
        }
        if (!written || (docId !== this.context._id)) {
          return;
        }
        if (!this.editMode || !parts) {
          await this.saveTyping();
          this.context = await apos.http.get(`${this.action}/${this.context._id}`, {});
          await this.refresh();
          return;
        }
        if (!parts.length) {
          this.context = await apos.http.get(`${this.action}/${this.context._id}`, {});
          return;
        }
        const patch = parts.map(part => ({ [part.key]: part.after }));
        const inverse = parts.map(part => ({ [part.key]: part.before }));
        const top = this.patchesSinceLoaded.at(-1);
        if (
          (top?.outside?.entryId === entryId) &&
          (top.outside.requestId === requestId)
        ) {
          top.patch = [ ...top.patch, ...patch ];
          top.inverse = [ ...inverse, ...top.inverse ];
        } else {
          this.pushEntry({
            id: this.nextEntryId++,
            patch,
            inverse,
            target: {
              docId,
              widgetId: getWidgetId(parts[0])
            },
            outside: {
              requestId,
              entryId
            }
          });
        }
        this.mergeableEntryId = null;
        this.undone = [];
        await this.saveTyping(parts);
        this.context = await apos.http.get(`${this.action}/${this.context._id}`, {});
        if (this.seeChanges) {
          await this.refresh({ scrollcheck: true });
          return;
        }
        const base = Object.fromEntries(parts.map(part => [ part.key, part.before ]));
        const shown = await this.isAsPatched(patch).catch(() => false) &&
          patch.map(each => this.applyToPage(each, [], base)).every(Boolean);
        if (!shown) {
          await this.saveTyping();
          await this.refresh({ scrollcheck: true });
        }
      } finally {
        // Out of reach until shown, unless the next write took them over
        if (busyWrites.get(docId) === busy) {
          this.clearBusy(docId);
        }
      }

      // A widget the part is, or the first one it added or changed
      function getWidgetId({
        key, before, after
      }) {
        if (!key.startsWith('@')) {
          return null;
        }
        if (after?.metaType !== 'area') {
          return key.substring(1);
        }
        const was = new Map((before?.items || [])
          .map(item => [ item._id, JSON.stringify(item) ]));
        const item = (after.items || []).find(item => {
          return was.get(item._id) !== JSON.stringify(item);
        });
        return item?._id || null;
      }
    },
    // Saves what the editor is typing on the page, as leaving the field
    // does: an editor's unsaved typing goes with its focus. With `parts` of
    // a write from outside the page, only typing in one of them. Resolves
    // once the page has nothing left to save
    async saveTyping(parts) {
      const active = document.activeElement;
      if (
        active?.matches('textarea, input, select, [contenteditable="true"]') &&
        active.closest('[data-apos-refreshable]') &&
        (!parts || parts.some(part => isIn(part)))
      ) {
        active.blur();
        // A rich text editor saves on the tick after it loses focus
        await this.$nextTick();
      }
      await this.flushSaves();

      // Whether focus is in what `part` wrote: the field it names, or a
      // widget or array item it holds
      function isIn({
        key, before, after
      }) {
        const field = active.closest('[data-apos-wysiwyg-field-editable]')
          ?.getAttribute('data-patch-key');
        const widgetId = active.closest('[data-apos-widget-id]')
          ?.getAttribute('data-apos-widget-id');
        const typed = field || (widgetId && `@${widgetId}`);
        if (!typed) {
          return false;
        }
        const [ name ] = typed.split('.');
        if (!name.startsWith('@')) {
          return name === key;
        }
        const id = name.substring(1);
        return (key === name) || holds(before, id) || holds(after, id);
      }

      function holds(value, id) {
        return !!value && (typeof value === 'object') &&
          ((value._id === id) || Object.values(value).some(each => holds(each, id)));
      }
    },
    // `apos.adminBar.setEditMode(editing)`: edit mode switched from outside
    // the admin bar, as its Edit and Preview buttons do, when they are
    // offered. Resolves whether edit mode is on once the page shows it; a
    // lock someone else holds may leave it off
    async setEditMode(editing) {
      if (this.contextBarActive && (editing !== this.editMode) &&
        (editing || !this.hasCustomUi)) {
        await this.switchEditMode(editing);
      }
      return this.editMode;
    },
    async switchEditMode(editing) {
      if (!editing) {
        await this.leaveSeeChanges({ refresh: false });
        await this.leaveEdit();
      }
      this.editMode = editing;
      if (editing) {
        if (!await this.lock(`${this.action}/${this.context._id}`)) {
          this.lockNotAvailable();
          return;
        }
        await this.checkHistoryOnReturn();
      } else {
        // Preview frees the page for other tabs, users and AI tools at once,
        // not when the lock expires
        await this.unlock();
      }
      if (this.draftMode !== 'draft') {
        // Entering edit mode implies entering draft mode and
        // a refresh.
        await this.switchDraftMode('draft');
      } else {
        await this.refresh();
      }
    },
    // Edit mode ends, before the lock is released: what is still being typed
    // or saved is saved while this tab holds the lock, so that nobody can
    // take the page in between and have the save refused. A lock already
    // lost would refuse it anyway. Remembers the draft as saved, for
    // `checkHistoryOnReturn`
    async leaveEdit() {
      if (this.locked) {
        await this.saveTyping();
      }
      this.editLeftUpdatedAt = this.context.updatedAt || null;
    },
    // Edit mode again, under the lock: the undo history and its baseline are
    // of the draft as this tab left it. If anyone else saved the draft since,
    // another editor or an AI tool, undoing would put back what this tab last
    // saw over their changes, so the history starts over
    async checkHistoryOnReturn() {
      const left = this.editLeftUpdatedAt;
      this.editLeftUpdatedAt = null;
      if (!left) {
        return;
      }
      let draft = null;
      try {
        draft = await apos.http.get(`${this.action}/${this.context._id}`, {
          busy: true,
          qs: {
            aposMode: 'draft'
          }
        });
      } catch (e) {
        // Unknown, so treated as changed
      }
      if (draft && (draft.updatedAt === left)) {
        return;
      }
      this.forgetHistory();
      if (draft && (this.draftMode === 'draft')) {
        this.context = draft;
      }
    },
    // The undo history starts over; the next refresh in edit mode takes the
    // page as it is as the new baseline
    forgetHistory() {
      this.original = null;
      this.patchesSinceLoaded = [];
      this.undone = [];
      this.committedPatches = [];
      this.mergeableEntryId = null;
    },
    // The See Changes item of the context menu, see `enterSeeChanges`
    async onSeeChanges({ checked }) {
      if (checked) {
        await this.enterSeeChanges();
      } else {
        await this.leaveSeeChanges();
      }
    },
    // The page is rendered again from the draft marked with its changes
    // since the last publication, which the See Changes store holds for
    // the markers. Only for the context document itself, in edit mode
    async enterSeeChanges() {
      if (!this.editMode || this.hasCustomUi || this.seeChanges) {
        return;
      }
      // The changes are those of the draft as saved
      await this.flushSaves();
      this.seeChanges = true;
      this.openSeeChanges();
      await this.refresh();
    },
    // The mode's window. It closes itself when the mode ends; closed by the
    // user, it ends the mode and focus goes back to the menu that holds the
    // See Changes item. Versions module, the focus return included
    async openSeeChanges() {
      const { components } = apos.modules['@apostrophecms/document-versions'];
      await apos.modal.execute(components.seeChanges);
      if (this.seeChanges) {
        await this.leaveSeeChanges();
        this.$refs.modeAndSettings?.$el.querySelector('[aria-haspopup="menu"]')?.focus();
      }
    },
    async leaveSeeChanges({ refresh = true } = {}) {
      if (!this.seeChanges) {
        return;
      }
      this.seeChanges = false;
      // Versions module
      useSeeChangesStore().clear();
      if (refresh) {
        await this.refresh();
      }
    },
    async refresh(options = {}) {
      // In breakpoint preview mode, uses the fake body.
      const refreshable = document.querySelector('[data-apos-refreshable-body]') ||
        document.querySelector('[data-apos-refreshable]');
      if (options.scrollcheck) {
        window.apos.adminBar.scrollPosition = {
          x: window.scrollX,
          y: window.scrollY
        };
      }

      if (!refreshable) {
        apos.bus.$emit('refreshed');
        this.rememberLastBaseContext();
        return;
      }
      const { action } = window.apos.modules[this.context.type];
      let doc;
      try {
        doc = await apos.http.get(`${action}/${this.context.aposDocId}`, {
          qs: {
            aposMode: this.draftMode,
            aposLocale: apos.i18n.locale,
            project: { _url: 1 }
          }
        });
      } catch (err) {
        return;
      }

      // Only the mode asks for the page marked with its changes, never the
      // address bar, where a link followed in the mode can carry it
      const params = new URLSearchParams(window.location.search);
      let search = window.location.search;
      if (params.has('aposSeeChanges')) {
        params.delete('aposSeeChanges');
        search = params.size ? `?${params}` : '';
      }

      if (this.urlDiffers(doc._url)) {
        // Slug changed, change browser URL to reflect the actual url of the doc
        doc._url = doc._url + search;
        history.replaceState(null, '', doc._url);
      } else {
        // No genuine slug change, e.g. the current path is just the
        // context doc's canonical URL with extra path segments appended
        // (piecesFilters paths generated by `static: true`). Fetch
        // content from the actual current browser URL rather than the
        // bare doc._url, otherwise any filter path segments and query
        // string driving the current view would be lost and we'd render
        // the unfiltered index instead.
        doc._url = window.location.pathname + search;
      }

      // Versions module, awaited here so the markers exist before the areas mount
      if (this.seeChanges && !await useSeeChangesStore().load(this.context._id)) {
        await this.leaveSeeChanges({ refresh: false });
      }

      const qs = {
        ...apos.http.parseQuery(search),
        aposRefresh: '1',
        aposMode: this.draftMode,
        ...(this.editMode
          ? {
            aposEdit: '1'
          }
          : {}),
        ...(this.seeChanges
          ? {
            aposSeeChanges: '1'
          }
          : {})
      };

      if (doc._url) {
        const html = await apos.http.get(doc._url, {
          qs,
          headers: {
            'Cache-Control': 'no-cache'
          },
          draft: true,
          busy: true,
          prefix: false
        });
        // See Changes shows the page read only. The outer element, so that
        // it survives a switch of the breakpoint preview, which moves the
        // page in and out of its own body
        document.querySelector('[data-apos-refreshable]')
          .toggleAttribute('data-apos-read-only', this.seeChanges);
        refreshable.innerHTML = html;
      }

      if (this.editMode && !this.seeChanges && (!this.original)) {
        // the first time we enter edit mode on the page, we need to
        // establish a baseline for undo/redo. Use our
        // "@ notation" PATCH feature. Sort the areas by DOM depth
        // to ensure parents patch before children
        this.original = {};
        const els = Array.from(document.querySelectorAll('[data-apos-area-newly-editable]'))
          .filter(el => el.getAttribute('data-doc-id') === this.context._id);
        els.sort((a, b) => {
          const da = depth(a);
          const db = depth(b);
          if (da < db) {
            return -1;
          } else if (db > da) {
            return 1;
          } else {
            return 0;
          }
        });
        for (const el of els) {
          const data = JSON.parse(el.getAttribute('data'));
          this.original[`@${data._id}`] = data;
        }
      }
      apos.bus.$emit('refreshed');
      this.rememberLastBaseContext();
    },
    async onDismissSubmission() {
      if (await this.dismissSubmission(this.context)) {
        this.context = {
          ...this.context,
          submitted: null
        };
      }
    },
    async onRevertPublishedToPrevious(data) {
      try {
        const response = await apos.http.post(`${data.action}/${data._id}/revert-published-to-previous`, {
          body: {},
          busy: true
        });
        await apos.notify('apostrophe:restoredPrevious', {
          type: 'success',
          dismiss: true
        });
        // This handler covers the modals too, so make sure it's
        // for the context document before altering any admin bar state
        // because of it
        if (data._id.replace(/:.*$/, '') === (this.context._id.replace(/:.*$/, ''))) {
          this.context = {
            ...this.context,
            modified: true,
            // If lastPublishedAt isn't present use a reasonable fallback, as
            // there can be published documents that never went through the
            // published API (parked pages not published since, etc)
            lastPublishedAt: response && (response.lastPublishedAt || response.updatedAt)
          };
          // No refresh is needed here because we're still in draft mode
          // looking at the draft mode, and the thing that changed is the
          // published mode
        }
      } catch (e) {
        await apos.alert({
          heading: this.$t('apostrophe:error'),
          description: e.message || this.$t('apostrophe:errorWhileRestoring'),
          localize: false
        });
      }
    },
    async undo() {
      if (!this.canUndo || this.historyBusy) {
        return;
      }
      const entry = this.patchesSinceLoaded.at(-1);
      // Only a step of a write made outside the page waits for its check;
      // the user's own go at once, as they always have
      if (entry.outside && (!await this.confirmHistoryChange(entry, 'undo') ||
        (this.patchesSinceLoaded.at(-1) !== entry))) {
        return;
      }
      if (!this.isReversible(entry)) {
        this.undone.push(this.patchesSinceLoaded.pop());
        return this.refreshAfterHistoryChange('apostrophe:undoFailed');
      }
      if (await this.applyHistoryChange(entry, 'undo', 'apostrophe:undoFailed')) {
        this.undone.push(this.patchesSinceLoaded.pop());
      }
    },
    async redo() {
      if (!this.canRedo || this.historyBusy) {
        return;
      }
      const entry = this.undone.at(-1);
      if (entry.outside && (!await this.confirmHistoryChange(entry, 'redo') ||
        (this.undone.at(-1) !== entry))) {
        return;
      }
      if (!this.isReversible(entry)) {
        this.patchesSinceLoaded.push(this.undone.pop());
        return this.refreshAfterHistoryChange('apostrophe:redoFailed');
      }
      if (await this.applyHistoryChange(entry, 'redo', 'apostrophe:redoFailed')) {
        this.patchesSinceLoaded.push(this.undone.pop());
      }
    },
    isReversible(entry) {
      return !!(entry.richText || entry.inverse);
    },
    // For a step the page did not make itself, such as the assistant's
    // write: asks the server whether those parts changed since the step (or
    // since its undo, for a redo). If they did, the user decides whether
    // undoing may replace that change. Resolves whether to go on
    async confirmHistoryChange(entry, direction) {
      const undo = direction === 'undo';
      this.historyBusy = true;
      try {
        await this.flushSaves();
        if (await this.isAsPatched(undo ? entry.patch : entry.inverse)) {
          return true;
        }
        return await apos.confirm({
          icon: false,
          heading: undo ? 'apostrophe:undoChangedSinceHeading' : 'apostrophe:redoChangedSinceHeading',
          description: undo
            ? 'apostrophe:undoChangedSinceDescription'
            : 'apostrophe:redoChangedSinceDescription',
          negativeLabel: 'apostrophe:keep',
          affirmativeLabel: undo ? 'apostrophe:undoAnyway' : 'apostrophe:redoAnyway'
        });
      } catch (e) {
        // Unchecked, it goes on as any other step does
        // eslint-disable-next-line no-console
        console.error(e);
        return true;
      } finally {
        this.historyBusy = false;
      }
    },
    // Whether the draft as saved holds every value `patches` set, as far as
    // the versions module can tell
    async isAsPatched(patches) {
      const { action } = apos.modules['@apostrophecms/document-versions'] || {};
      if (!action) {
        return true;
      }
      const { asPatched } = await apos.http.post(`${action}/as-patched`, {
        body: {
          docId: this.context._id,
          patches
        }
      });
      return asPatched !== false;
    },
    // Undo or redo `entry` in place: change what is on the page, and save
    // the change just like any other edit. Nothing else on the page is
    // rendered again. Resolves to true if the change was made
    async applyHistoryChange(entry, direction, errorMessageKey) {
      this.historyBusy = true;
      // Whatever is typed next starts an entry of its own
      this.mergeableEntryId = null;
      try {
        let patch;
        if (entry.richText) {
          const richText = entry.richText;
          const editor = !this.seeChanges &&
            editorRegistry.find(richText.instanceKey, richText.target);
          if (editor) {
            // The editor shows the change and saves it, as it does typing.
            // ProseMirror scrolls to the change itself
            replay(editor.editor, richText, direction);
            editor.flush();
            editor.editor.view.focus();
            return true;
          }
          // The editor is gone, so patch its value like any other
          if (!richText.target) {
            throw new Error('A rich text editor recorded history without a historyTarget, and is no longer on the page');
          }
          patch = {
            [richText.target]: html(richText, direction)
          };
        } else {
          patch = klona((direction === 'undo') ? entry.inverse : entry.patch);
        }
        // An inverse can be a list of patches, applied in order
        const patches = Array.isArray(patch) ? patch : [ patch ];
        if (this.seeChanges) {
          // Versions module: nothing on the page is edited in See Changes,
          // which renders it again once the change is saved
          patches.forEach(patch => this.queuePatch(patch));
          return true;
        }
        const removed = [];
        const shown = patches
          .map(patch => this.applyToPage(patch, removed))
          .every(Boolean);
        // Putting this edit back means putting back what was just taken off
        // the page, which is not always what the edit itself added: a widget
        // can have gained content since, as a layout does when it fills
        // itself with columns
        const restore = (direction === 'undo') ? entry.patch : entry.inverse;
        for (const patch of (Array.isArray(restore) ? restore : [ restore ])) {
          this.refreshRestore(patch, removed);
        }
        patches.forEach(patch => this.queuePatch(patch));
        if (shown) {
          await this.$nextTick();
          this.showTarget(entry.target);
        } else {
          // Nothing on the page claimed it, so render the whole document
          // again, as undo always used to
          await this.flushSaves();
          await this.showWholeDocument();
        }
        // The page shows the change, so a selection can follow it
        apos.bus.$emit('context-history-applied', {
          target: entry.target,
          direction
        });
        return true;
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error(e);
        apos.notify(errorMessageKey, { type: 'error' });
        return false;
      } finally {
        this.historyBusy = false;
      }
    },
    // Ask whatever on the page holds the content `patch` touches, such as an
    // area editor or a field edited in place, to show the change. Returns
    // true if something did
    applyToPage(patch, removed = [], base = null) {
      let claimed = false;
      apos.bus.$emit('context-history-apply', {
        patch,
        removed,
        // Only for a change made elsewhere and shown here: the values its
        // keys had before it
        base,
        claim() {
          claimed = true;
        }
      });
      return claimed;
    },
    // Bring the patch that puts these widgets back up to date with what they
    // held when they were taken away
    refreshRestore(patch, removed) {
      if (!removed.length || !patch?.$push) {
        return;
      }
      const push = Object.values(patch.$push)[0];
      if (!push?.$each?.length) {
        return;
      }
      push.$each = push.$each.map(widget => {
        const captured = removed.find(item => item._id === widget._id);
        return captured ? klona(captured) : widget;
      });
    },
    // Scroll to what an undo or redo just changed, if it is not on screen,
    // and point it out. `target` may have `patchKey`, the field edited in
    // place; `widgetId`, the widget edited; and `anchorId`, a neighboring
    // widget to fall back on when the widget itself is no longer there
    showTarget(target) {
      if (!target) {
        return;
      }
      const selectors = [];
      if (target.patchKey) {
        selectors.push(`[data-apos-wysiwyg-field-editable][data-patch-key="${CSS.escape(target.patchKey)}"]`);
      }
      for (const id of [ target.widgetId, target.anchorId ]) {
        if (id) {
          selectors.push(`[data-apos-widget-id="${CSS.escape(id)}"]`);
        }
      }
      const widgetStore = useWidgetStore();
      for (const selector of selectors) {
        const el = document.querySelector(selector);
        if (el) {
          if (!widgetStore.isElementInView(el)) {
            widgetStore.scrollToElement(el);
          }
          widgetStore.flashElement(el);
          return;
        }
      }
    },
    async showWholeDocument() {
      if (!this.contextStack.length) {
        await this.refresh({
          scrollcheck: true
        });
      } else {
        apos.bus.$emit('content-changed', {
          doc: this.context,
          action: 'history'
        });
      }
    },
    // The way undo worked before edits came with their inverses, still
    // needed for an edit without one: replay every edit since the page was
    // loaded, then render the page again
    async refreshAfterHistoryChange(errorMessageKey) {
      this.historyBusy = true;
      this.mergeableEntryId = null;
      try {
        // An autosave arriving after the replay would undo the undo
        await this.flushSaves();
        this.saving = true;
        this.context = await apos.http.patch(`${this.action}/${this.context._id}`, {
          body: {
            _patches: [
              this.original,
              ...this.committedPatches,
              ...this.patchesSinceLoaded
                .flatMap(entry => this.forwardPatches(entry))
            ]
          },
          busy: true
        });
        this.saving = false;
        await this.showWholeDocument();
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error(e);
        apos.notify(errorMessageKey, { type: 'error' });
      } finally {
        this.saving = false;
        this.historyBusy = false;
      }
    },
    // returns true if the browser is about to navigate away
    async refreshOrReload(url) {
      if (this.urlDiffers(url)) {
        // Slug changed, must navigate
        window.location.assign(url);
        return true;
      } else {
        // No URL change means we can refresh just the content area
        await this.refresh();
        return false;
      }
    },
    urlDiffers(url) {
      if (!url) {
        return false;
      }

      const normalizedUrl = url.replace(/^https?:\/\/[^/]+\//, '/');
      const currentPageUrl = window.location.pathname + window.location.search;

      if (normalizedUrl === currentPageUrl) {
        return false;
      }

      // The context doc's canonical URL may be a path prefix of the
      // current page's path (e.g. context doc is `/blog` and we're
      // viewing a piecesFilters path like `/blog/categories/events`,
      // generated when the piece-index module is configured with
      // `static: true`). That's not a slug change, just additional path
      // segments appended by the page itself, so don't treat it as a
      // difference requiring reconciliation. We don't require matching
      // the entire path, just the segment boundary, and we exclude the
      // root path ("/") from this check since virtually every path is
      // "under" it.
      const normalizedPath = normalizedUrl.split('?')[0];
      const currentPath = window.location.pathname;
      if (normalizedPath !== '/' && currentPath.startsWith(`${normalizedPath}/`)) {
        return false;
      }

      return true;
    },
    lockNotAvailable() {
      if (this.contextStack.length) {
        // If we try to edit palette and someone else has it locked,
        // we should just revert to the page context. Ask the palette
        // (or similar tool) to close itself, including popping the context
        apos.bus.$emit('context-close', this.context);
      } else {
        // If the context is the page, we should stay, but in preview mode
        this.switchEditMode(false);
      }
    },
    async updateDraftIsEditable() {
      if (this.context.aposLocale && this.context.aposLocale.endsWith('published') && !this.context._edit) {
        // A contributor might be able to edit the draft
        try {
          const draftContext = await apos.http.get(`${this.action}/${this.context._id}`, {
            busy: true,
            qs: {
              aposMode: 'draft',
              aposLocale: this.context.aposLocale.split(':')[0]
            }
          });
          this.draftIsEditable = draftContext && draftContext._edit;
        } catch (e) {
          // eslint-disable-next-line no-console
          console.error(e);
        }
      }
    },
    async getPublished() {
      const moduleOptions = window.apos.modules?.[this.context.type];
      const manuallyPublished = moduleOptions?.localized && !this.autopublish;
      if (manuallyPublished && this.context.lastPublishedAt) {
        const action = window.apos.modules[this.context.type].action;
        try {
          const doc = await apos.http.get(`${action}/${this.context._id}`, {
            busy: true,
            qs: {
              aposMode: 'published'
            }
          });
          return doc;
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error(error);
        }
      }
      return null;
    },
    rememberLastBaseContext() {
      sessionStorage.setItem('aposLastBaseContext', JSON.stringify({
        aposDocId: this.context.aposDocId,
        draftMode: this.draftMode,
        editMode: this.editMode
      }));
    },
    addContextLabel({
      label
    }) {
      document.querySelector('[data-apos-context-label]')
        ?.replaceChildren(document.createTextNode(this.$t(label)));
    },
    removeContextLabel() {
      document.querySelector('[data-apos-context-label]')?.replaceChildren();
    }
  }
};

function depth(el) {
  let depth = 0;
  while (el) {
    el = el.parentNode;
    depth++;
  }
  return depth;
}
</script>
<style lang="scss" scoped>
.apos-admin-bar__row--utils,
.apos-admin-bar__control-group {
  display: flex;
  align-items: center;
}

.apos-admin-bar__control-group {
  flex: 1;
  height: 100%;

  .apos-admin-bar__control-set {
    align-items: center;
    width: auto;
  }
}
</style>
