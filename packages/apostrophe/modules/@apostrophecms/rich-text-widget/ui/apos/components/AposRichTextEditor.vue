<template>
  <div
    class="apos-rich-text-editor"
    :class="{ 'apos-rich-text-editor--inline': inline }"
    @keydown.capture="onKeydownCapture"
    @keyup="handleUIKeyup"
  >
    <!--
      The bubble menu sizes itself to the editor with container query units,
      so it needs a query container that is exactly as wide as the editor.
      That container cannot be the editor itself: inline size containment
      makes an element contribute nothing to its ancestors' intrinsic width,
      so any site that sizes an ancestor to its content — a card that is a
      flex item, say — would collapse to nothing. This overlay is out of
      flow, so it takes the editor's width without ever being asked for one
    -->
    <div
      ref="menus"
      class="apos-rich-text-editor__menus"
    >
      <bubble-menu
        v-if="editor && !isReadOnly"
        plugin-key="richTextMenu"
        class="bubble-menu"
        :class="{ 'apos-is-detached': aposMenusRoot }"
        :tippy-options="bubbleMenuTippyOptions"
        :editor="editor"
        @keyup="onMenuKeyup"
      >
        <AposContextMenuDialog
          menu-placement="top"
          :class-list="contextMenuClasses"
          :has-tip="false"
        >
          <div
            ref="toolbar"
            class="apos-rich-text-toolbar__inner"
            data-apos-test="rich-text-toolbar"
          >
            <component
              :is="(tools[item] && tools[item].component) || 'AposTiptapUndefined'"
              v-for="(item, index) in toolbar"
              :key="item + '-' + index"
              :name="item"
              :tool="tools[item]"
              :options="editorOptions"
              :editor="editor"
              @open-popover="openPopover"
              @close="closeToolbar"
              @focusout="onBtnBlur"
            />
          </div>
        </AposContextMenuDialog>
      </bubble-menu>
    </div>
    <floating-menu
      v-if="editor && !isReadOnly"
      :id="`insert-menu-${editorId}`"
      ref="insertMenu"
      plugin-key="insertMenu"
      :class="insertMenuClasses"
      :tippy-options="insertMenuTippyOptions"
      :should-show="showFloatingMenu"
      :editor="editor"
      role="listbox"
      tabindex="0"
      @keydown="closeInsertMenu"
      @keyup="onMenuKeyup"
    >
      <div class="apos-rich-text-insert-menu-heading">
        {{ $t('apostrophe:richTextInsertMenuHeading') }}
      </div>
      <ul
        class="apos-rich-text-insert-menu-wrapper"
        @keydown.prevent.arrow-up="focusInsertMenuItem(true)"
        @keydown.prevent.arrow-down="focusInsertMenuItem()"
      >
        <li
          v-for="(item, index) in insert"
          :key="`${item}-${index}`"
        >
          <AposTiptapInsertItem
            :name="item"
            :menu-item="insertMenu[item]"
            :editor="editor"
            :editor-options="getOptionsForInsertItem()"
            @done="doSuppressInsertMenu"
            @set-active-insert-menu="setActiveInsertMenu"
          />
        </li>
        <li
          v-for="choice in insertWidgetChoices"
          :key="`widget-${choice.name}`"
        >
          <AposTiptapInsertBtn
            :name="choice.name"
            :menu-item="choice"
            @click.stop="insertWidget(choice.name)"
          />
        </li>
      </ul>
    </floating-menu>
    <div
      class="apos-rich-text-editor__editor"
      :class="editorModifiers"
    >
      <!--
        A document version shows its markup as it is: the editor would drop
        the marks of what changed. Its links do not navigate, as in the
        editor
      -->
      <div
        v-if="isVersionView"
        :class="inline ? null : editorOptions.className"
        data-apos-test="rich-text-version"
        @click.prevent
      >
        <!-- eslint-disable vue/no-v-html -->
        <div
          class="apos-rich-text-editor__version"
          v-html="modelValue"
        />
        <!-- eslint-enable vue/no-v-html -->
      </div>
      <editor-content
        v-else
        :editor="editor"
        :class="inline ? null : editorOptions.className"
      />
    </div>
    <div
      v-if="showPlaceholder !== null && (!placeholderText || !isFocused)"
      class="apos-rich-text-editor__editor_after"
      :class="editorModifiers"
    >
      {{ $t(emptyLabel) }}
    </div>
    <floating-menu
      v-if="editor && !isReadOnly"
      :should-show="showTableControls"
      :tippy-options="tableTippyOptions"
      :editor="editor"
      plugin-key="tableMenu"
      role="listbox"
      tabindex="0"
    >
      <AposTiptapTableControls
        :editor="editor"
      />
    </floating-menu>
  </div>
</template>

<script>
// The reusable rich text editor. Instantiated by the rich text widget editor
// when editing a rich text widget in context, and by the `richText` schema
// field type when a rich text field appears in any schema. Everything that
// is specific to widgets, such as contextual styles and the widget's own
// schema fields, belongs in `AposRichTextWidgetEditor` and not here.
import { unref } from 'vue';
import { mapState } from 'pinia';
import {
  Editor,
  EditorContent,
  BubbleMenu,
  FloatingMenu
} from '@tiptap/vue-3';

import { Extension, getHTMLFromFragment } from '@tiptap/core';
import { Fragment } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import AposTiptapTableControls from './AposTiptapTableControls.vue';
// Starter Kit extensions
import BlockQuote from '@tiptap/extension-blockquote';
import Bold from '@tiptap/extension-bold';
import BulletList from '@tiptap/extension-bullet-list';
import Code from '@tiptap/extension-code';
import CodeBlock from '@tiptap/extension-code-block';
import Dropcursor from '@tiptap/extension-dropcursor';
import Gapcursor from '@tiptap/extension-gapcursor';
import HardBreak from '@tiptap/extension-hard-break';
import History from '@tiptap/extension-history';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import Italic from '@tiptap/extension-italic';
import OrderedList from '@tiptap/extension-ordered-list';
import Paragraph from '@tiptap/extension-paragraph';
import Strike from '@tiptap/extension-strike';
import Text from '@tiptap/extension-text';
// End starter kit extensions
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Underline from '@tiptap/extension-underline';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import Placeholder from '@tiptap/extension-placeholder';
import { klona } from 'klona';
import { createId } from 'apostrophe/lib/beneath.js';
import { useModalStore } from 'Modules/@apostrophecms/ui/stores/modal';
import { useDocVersionMarkersStore } from 'Modules/@apostrophecms/document-versions/stores/docVersionMarkers.js';
import removeSlash from 'Modules/@apostrophecms/rich-text-widget/lib/remove-slash.js';
import { withoutHistory } from 'Modules/@apostrophecms/admin-bar/lib/history.js';
import createContextHistory, { setContent, HISTORY_META } from 'Modules/@apostrophecms/rich-text-widget/lib/context-history.js';
import * as editorRegistry from 'Modules/@apostrophecms/rich-text-widget/lib/editor-registry.js';

const insertQueryHighlightKey = new PluginKey('aposInsertQueryHighlight');

export default {
  name: 'AposRichTextEditor',
  components: {
    EditorContent,
    BubbleMenu,
    FloatingMenu,
    AposTiptapTableControls
  },
  inject: {
    aposGraphKey: {
      from: 'aposGraphKey',
      default: null
    },
    aposReadOnly: {
      from: 'aposReadOnly',
      default: false
    },
    // False where an editor of the page's document saves only when asked,
    // so it never edits the page in context
    aposInContext: {
      from: 'aposInContext',
      default: true
    },
    // Returns the element the bubble and insert menus attach to, provided
    // where the editor sits in something that clips them, such as a
    // scrolling window. By default they attach inside the editor
    aposMenusRoot: {
      from: 'aposMenusRoot',
      default: null
    },
    // Provided by the area widget this editor sits in, if any
    aposAreaInsert: {
      from: 'aposAreaInsert',
      default: null
    }
  },
  props: {
    // The rich text markup being edited
    modelValue: {
      type: String,
      default: ''
    },
    // Per-instance rich text options, such as `toolbar`, `styles` and
    // `insert`. Merged over the module-level `defaultOptions`
    options: {
      type: Object,
      default() {
        return {};
      }
    },
    // Browser data of the module that governs this editor. Defaults to
    // the rich text widget module, which is also the source of the
    // configuration for `richText` schema fields
    moduleOptions: {
      type: Object,
      default() {
        return apos.modules['@apostrophecms/rich-text-widget'];
      }
    },
    docId: {
      type: String,
      required: false,
      default() {
        return null;
      }
    },
    autofocus: {
      type: Boolean,
      default: false
    },
    readOnly: {
      type: Boolean,
      default: false
    },
    // Set when the editor is mounted in place of the markup the page would
    // otherwise render, as `{% field %}` does. The editor then takes up no
    // more room than that markup did, leaving the spacing of the text to
    // the site's own styles. That means dropping the widget's `className`
    // too: the page did not render the field's value inside it, so applying
    // it here would restyle the text the moment editing began
    inline: {
      type: Boolean,
      default: false
    },
    // Distinguishes this editor's insert menu from those of any other
    // editors on the page
    editorId: {
      type: String,
      default() {
        return createId();
      }
    },
    // i18n key of the label displayed when the editor is visually empty
    emptyLabel: {
      type: String,
      default: 'apostrophe:emptyRichTextWidget'
    },
    // Who keeps the undo history. `local` is tiptap's own, as in a modal.
    // `context` is the context bar's, shared with every other edit made on
    // the page, and is what an editor mounted on the page asks for. An editor
    // that turns out not to be editing the page's document, or that sits in
    // a modal after all, keeps a local history regardless
    history: {
      type: String,
      default: 'local'
    },
    // What this editor edits, as a patch key: `@id.content` for a rich text
    // widget, the patch key of a field edited in place. Required for a
    // `context` history, which may have to patch the value directly if the
    // editor is gone by the time the user undoes their typing
    historyTarget: {
      type: String,
      default: null
    },
    // Changes when the value changed for an outside reason, such as a value
    // written from outside a modal: the editor shows it, whatever its history
    generation: {
      type: Number,
      default: null
    }
  },
  emits: [ 'update:modelValue', 'focus', 'blur', 'interaction' ],
  data() {
    return {
      editor: null,
      pending: null,
      isFocused: null,
      isShowingInsert: false,
      showPlaceholder: null,
      activeInsertMenuComponent: false,
      suppressInsertMenu: false,
      // Escape went down while the insert menu was open
      escapingInsertMenu: false,
      // What has been typed after the slash while the insert menu is open,
      // or null when it is closed
      insertQuery: null,
      // Where the insert menu is anchored while it is open, see
      // insertMenuAnchorRect
      insertMenuAnchor: null,
      hasSelection: false,
      openedPopover: false,
      // Whether the context bar keeps our history, see the `history` prop
      contextHistory: false,
      // The markup we last reported, so that a new `modelValue` we did not
      // send ourselves can be told apart from the echo of one we did
      lastEmitted: null
    };
  },
  computed: {
    ...mapState(useModalStore, [ 'getAdminChromeDirectionClass' ]),
    // Inside the versions modal: read only, with the marks of what changed
    isVersionView() {
      return useDocVersionMarkersStore().has(unref(this.aposGraphKey));
    },
    // Read only on its own, or inside a read only view
    isReadOnly() {
      return this.readOnly || this.aposReadOnly;
    },
    bubbleMenuTippyOptions() {
      return {
        // Keeps the menu inside the query container that gives `100cqw` the
        // width of the editor. Resolved when tippy mounts, not now, since
        // the ref does not exist while this is first computed
        appendTo: this.aposMenusRoot || (() => this.$refs.menus),
        maxWidth: 'none',
        duration: 100,
        zIndex: this.menusZIndex,
        // Out of its query container, the menu is given the editor's width
        ...this.aposMenusRoot && {
          onShow: instance => {
            instance.popper.style.setProperty(
              '--apos-rich-text-menus-width',
              `${this.$refs.menus.offsetWidth}px`
            );
          }
        },
        animation: 'fade',
        inertia: true,
        placement: 'bottom',
        hideOnClick: false,
        onHide: this.onBubbleHide,
        popperOptions: {
          modifiers: [
            {
              name: 'preventOverflow',
              options: {
                padding: 8,
                boundary: this.$el
              }
            }
          ]
        },
        aria: {
          content: null,
          expanded: false
        }
      };
    },
    insertMenuTippyOptions() {
      return {
        ...this.aposMenusRoot && { appendTo: this.aposMenusRoot },
        duration: 100,
        zIndex: this.menusZIndex,
        placement: 'bottom-start',
        // Anchored to the slash, not the cursor, so that the menu holds
        // still while a choice is typed after it
        getReferenceClientRect: () => this.insertMenuAnchorRect(),
        // On the page, the admin bar covers the top of the window, so the
        // menu must not flip up under it
        ...!this.aposMenusRoot && {
          popperOptions: {
            modifiers: [ 'flip', 'preventOverflow' ].map(name => ({
              name,
              options: {
                padding: {
                  top: window.apos.adminBar?.height || 0
                }
              }
            }))
          }
        },
        aria: {
          content: null,
          expanded: false
        }
      };
    },
    // Attached elsewhere, the menus share the modals' layer
    // (`$z-index-modal`): above the window they are in, under any modal
    // opened later
    menusZIndex() {
      return this.aposMenusRoot ? 2000 : 999;
    },
    // Note that context menu class-list expects a string
    contextMenuClasses() {
      const directionClass = this.getAdminChromeDirectionClass();
      const classes = [ 'apos-rich-text-toolbar' ];
      if (directionClass) {
        classes.push(directionClass);
      }
      return classes.join(' ');
    },
    insertMenuClasses() {
      const directionClass = this.getAdminChromeDirectionClass();
      return {
        'apos-rich-text-insert-menu': true,
        'apos-is-detached': !!this.aposMenusRoot,
        [directionClass]: !!directionClass
      };
    },
    tableOptions() {
      const options = this.moduleOptions.tableOptions || {};

      if (options.class) {
        options.HTMLAttributes = { class: options.class };
        delete options.class;
      }

      return options;
    },
    tableTippyOptions() {
      return {
        zIndex: 2001,
        placement: 'top',
        offset: [ 0, 35 ],
        moveTransition: 'transform 0s ease-out',
        appendTo: document.body,
        aria: {
          content: null,
          expanded: false
        }
      };
    },
    defaultOptions() {
      return this.moduleOptions.defaultOptions;
    },
    editorOptions() {
      return this.getOptionsForEditor();
    },
    initialContent() {
      const content = this.transformNamedAnchors(this.modelValue || '');
      if (content.length) {
        return content;
      }

      // If we don't supply a valid instance of the first style, then
      // the text align control will not work until the user manually
      // applies a style or refreshes the page
      const defaultStyle =
        this.editorOptions.nodes.length
          ? this.editorOptions.nodes.find(style => style.def)
          : this.editorOptions.marks.length
            ? this.editorOptions.marks.find(style => style.def)
            : null;

      const _class = defaultStyle.class ? ` class="${defaultStyle.class}"` : '';
      return `<${defaultStyle.tag}${_class}></${defaultStyle.tag}>`;
    },
    // Names of active toolbar items for this particular editor, as an array
    toolbar() {
      return this.editorOptions.toolbar;
    },
    // Information about all available toolbar items, as an object
    tools() {
      return this.moduleOptions.tools;
    },
    // Names of active insert menu items for this editor, as an array
    insert() {
      return this.editorOptions.insert || [];
    },
    // Information about all available insert menu items, as an object
    insertMenu() {
      return this.moduleOptions.insertMenu;
    },
    // The widgets the surrounding area accepts, offered after the insert
    // menu's own items. Choosing one adds it to the area after this widget.
    // None outside an area, such as in a rich text field
    insertWidgetChoices() {
      if (!this.aposAreaInsert) {
        return [];
      }
      return this.aposAreaInsert.choices().map(choice => ({
        name: choice.name,
        icon: choice.icon,
        label: choice.label,
        // The widget's own description, as the expanded "add" menu shows it
        description: apos.modules[`${choice.name}-widget`]?.description ||
          'apostrophe:richTextInsertWidgetDescription'
      }));
    },
    insertMenuOpen() {
      return this.insertQuery !== null;
    },
    // Every choice in the insert menu, in the order it lists them
    insertChoices() {
      return [
        ...this.insert.map(name => ({
          name,
          label: this.insertMenu?.[name]?.label
        })),
        ...this.insertWidgetChoices
      ];
    },
    isVisuallyEmpty() {
      const div = document.createElement('div');
      let hasSomeContent = false;
      div.innerHTML = this.modelValue?.trim();
      if (this.editor) {
        const editorJSON = this.editor.getJSON();
        // We are interested in different than the default `p` wrappers
        // when the innerHTML is empty.
        hasSomeContent = !!editorJSON?.content
          .filter(c => ![ 'defaultNode' ].includes(c.type)).length;
      }
      return (!div.textContent && !hasSomeContent);
    },
    editorModifiers () {
      const classes = [];
      if (this.isVisuallyEmpty) {
        classes.push('apos-is-visually-empty');
      }
      // Per Stu's original logic we have to deal with an edge case when the
      // page is first loading by displaying the initial placeholder then too
      // (showPlaceholder state not yet computed)
      const hasPlaceholder = this.placeholderText && this.moduleOptions.placeholder;
      if (
        (hasPlaceholder || this.insert.length) &&
        this.isFocused &&
        this.showPlaceholder !== false
      ) {
        classes.push('apos-show-initial-placeholder');
      }
      return classes;
    },
    tiptapTextCommands() {
      return this.moduleOptions.tiptapTextCommands;
    },
    tiptapTypes() {
      return this.moduleOptions.tiptapTypes;
    },
    placeholderText() {
      return this.insert.length > 0
        ? this.moduleOptions.placeholderTextWithInsertMenu
        : (this.moduleOptions.placeholderText || '');
    }
  },
  watch: {
    // Whether the slash and query are shaded, see `insertQueryHighlight`
    insertMenuOpen() {
      this.redrawInsertQuery();
    },
    // Normally the value we are given is only the echo of what we reported.
    // On the page it can also be one the context bar put back, e.g. on undo,
    // and the editor has to show it. Not done for a local history, whose
    // parent never changes the value behind our back
    modelValue(value) {
      if (!this.contextHistory || !this.editor) {
        return;
      }
      if ((value === this.lastEmitted) || (value === this.editor.getHTML())) {
        return;
      }
      setContent(this.editor, this.transformNamedAnchors(value || ''));
      // What the editor now holds. Otherwise a redo back to what we last
      // reported, as after an undo of a widget split by the insert menu,
      // would look like an echo and be ignored
      this.lastEmitted = value;
    },
    generation() {
      if (!this.editor || (this.modelValue === this.editor.getHTML())) {
        return;
      }
      setContent(this.editor, this.transformNamedAnchors(this.modelValue || ''));
      this.lastEmitted = null;
    },
    isFocused(newVal) {
      if (!newVal) {
        this.$emit('blur');
        if (this.pending) {
          this.emitUpdate();
        }
      } else {
        apos.bus.$emit('close-context-menus');
        this.$emit('focus');
      }
    },
    isShowingInsert(newVal) {
      if (newVal) {
        this.focusInsertMenuItem(false, 0);
      }
    }
  },
  mounted() {
    if (this.isVersionView) {
      return;
    }
    this.contextHistory = (this.history === 'context') &&
      this.aposInContext &&
      !!this.docId &&
      (this.docId === window.apos.adminBar?.contextId) &&
      !this.$el.closest('[data-apos-modal]');
    this.historyKey = createId();
    this.instantiateEditor();
    if (this.contextHistory) {
      editorRegistry.register(this.historyKey, {
        target: this.historyTarget,
        editor: this.editor,
        el: this.$el,
        flush: () => this.emitUpdate()
      });
    }
    apos.bus.$on('apos-refreshing', this.onAposRefreshing);
  },
  beforeUnmount() {
    editorRegistry.unregister(this.historyKey);
    this.editor?.destroy();
    apos.bus.$off('apos-refreshing', this.onAposRefreshing);
  },
  methods: {
    instantiateEditor() {
    // Cleanly namespace it so we don't conflict with other uses and instances
      const CustomPlaceholder = Placeholder.extend();
      const extensions = [
        BlockQuote,
        Bold,
        BulletList,
        Code,
        CodeBlock,
        Dropcursor,
        Gapcursor,
        HardBreak,
        this.contextHistory
          ? createContextHistory({ onRecord: this.onHistoryRecord })
          : History,
        HorizontalRule,
        Italic,
        OrderedList,
        Paragraph,
        Strike,
        Text,
        TextAlign.configure({
          types: [ 'heading', 'paragraph', 'defaultNode' ]
        }),
        Highlight,
        Underline,
        Superscript,
        Subscript,
        Table.configure(this.tableOptions),
        TableCell,
        TableHeader,
        TableRow,
        this.insertQueryHighlight(),
        CustomPlaceholder.configure({
          placeholder: () => {
            const text = this.$t(this.placeholderText);
            return text;
          },
          emptyNodeClass: 'apos-is-empty'
        }),
        FloatingMenu
      ]
        .filter(Boolean)
        .concat(this.aposTiptapExtensions());

      this.ensureExtensionsPriority(extensions);
      this.editor = new Editor({
        content: this.initialContent,
        autofocus: this.autofocus,
        editable: !this.isReadOnly,
        onUpdate: this.editorUpdate,
        extensions,
        editorProps: {
          attributes: {
            'aria-label': this.$t('apostrophe:richTextEditor')
          }
        },

        // The following events are triggered:
        //  - before the placeholder configuration function, when loading the page
        //  - after it, once the page is loaded and we interact with the editors
        // To solve this issue, use another `this.showPlaceholder` variable
        // and toggle it after the placeholder configuration function is called,
        // thanks to nextTick.
        // The proper thing would be to call nextTick inside the placeholder
        // function so that it can rely on the focus state set by these event
        // listeners, but the placeholder function is called synchronously...
        // When not autofocusing, we want to show the "Empty" placeholder right away.
        onCreate: () => {
          this.showPlaceholder = true;
        },
        onFocus: () => {
          this.isFocused = true;
          this.$nextTick(() => {
            this.showPlaceholder = false;
          });
        },
        onBlur: () => {
          this.isFocused = false;
          this.$nextTick(() => {
            this.showPlaceholder = true;
          });
        },
        onSelectionUpdate: ({ editor }) => {
          this.hasSelection = !editor.view.state.selection.empty;
          this.$nextTick(() => {
            if (this.hasSelection) {
              this.$emit('interaction');
            }
          });
        }
      });
    },
    // Insert menu items just want to know what the original options were,
    // while "editorOptions" has morphed into a different, internal
    // representation
    getOptionsForInsertItem() {
      return klona({
        ...this.defaultOptions,
        ...this.options
      });
    },
    getOptionsForEditor() {
      // Deep clone to prevent runaway recursive rendering
      // as the subproperties are mutated in several places
      // by this code and its dependencies
      let activeOptions = klona(this.options);

      activeOptions = {
        ...activeOptions,
        ...this.enhanceStyles(
          activeOptions.styles?.length
            ? activeOptions.styles
            : klona(this.defaultOptions.styles)
        )
      };
      delete activeOptions.styles;

      // Allow default options to pass through if `false`
      Object.keys(this.defaultOptions).forEach((option) => {
        if (option !== 'styles') {
          activeOptions[option] = (activeOptions[option] !== undefined)
            ? activeOptions[option]
            : this.defaultOptions[option];
        }
      });

      activeOptions.className = (activeOptions.className !== undefined)
        ? activeOptions.className
        : this.moduleOptions.className;

      if (activeOptions.toolbar.includes('styles')) {
        activeOptions.toolbar = activeOptions.toolbar.filter(t => t !== 'styles');
        if (activeOptions.marks.length) {
          activeOptions.toolbar = [ 'marks', ...activeOptions.toolbar ];
        }
        if (activeOptions.nodes.length) {
          activeOptions.toolbar = [ 'nodes', ...activeOptions.toolbar ];
        }
      }

      // The table tool is no longer part of the toolbar but will
      // automatically appear when interacting with a table element,
      // no configuration needed. If:
      // 1. The table is configured for the toolbar but not insert, move it
      // 2. remove the table tool from the toolbar
      if (activeOptions.toolbar?.some(tool => tool === 'table')) {
        if (!activeOptions.insert?.some(tool => tool === 'table')) {
          activeOptions.insert = [
            ...(activeOptions.insert || []),
            'table'
          ];
        }
        activeOptions.toolbar = activeOptions.toolbar.filter(tool => tool !== 'table');
      }
      return activeOptions;
    },
    showTableControls() {
      return this.editor?.isActive('table') ?? false;
    },
    openPopover() {
      this.openedPopover = true;
    },
    onBtnBlur(e) {
      if (this.openedPopover) {
        return;
      }
      if (this.$refs.toolbar?.contains(e.relatedTarget)) {
        return;
      }
      this.closeToolbar();
    },
    onBubbleHide() {
      apos.bus.$emit('close-context-menus', 'richText');
    },
    // Captured, so this sees the insert menu as it was when Escape went down,
    // before the menu's own handler moves focus back to the editor and the
    // menu stops showing
    onKeydownCapture(event) {
      if (event.key === 'Escape') {
        this.escapingInsertMenu = this.isShowingInsert;
      }
    },
    handleUIKeyup(event) {
      if (event.key === 'Escape') {
        // Escape that closes the insert menu goes no further: the widget
        // would take it as a request to leave, when the user only wants
        // to keep typing after the slash
        if (this.escapingInsertMenu) {
          event.stopPropagation();
          this.escapingInsertMenu = false;
        }
        this.doSuppressInsertMenu();
      } else {
        this.suppressInsertMenu = false;
      }
      this.$emit('interaction');
    },
    // A menu attached outside the editor sends its keys on from the editor,
    // as if it were inside it, but for Escape: it closes what the menu has
    // open and goes no further, the editor keeping focus
    onMenuKeyup(event) {
      if (!this.aposMenusRoot) {
        return;
      }
      event.stopPropagation();
      if (event.key === 'Escape') {
        this.handleUIKeyup(event);
        return;
      }
      this.$el.dispatchEvent(new KeyboardEvent('keyup', event));
    },
    // Pass `{ focus: false }` to leave focus where it is. Also the handler
    // of an item's `done` event
    doSuppressInsertMenu(options) {
      this.suppressInsertMenu = true;
      this.insertQuery = null;
      this.insertMenuAnchor = null;
      this.activeInsertMenuComponent = false;
      // The menu reconsiders itself only when the editor's state changes or
      // it regains focus. With focus already in the editor, as after a
      // second slash, neither happens, so it is hidden here
      this.$refs.insertMenu?.$el
        .closest('[data-tippy-root]')
        ?._tippy
        ?.hide();
      if (options?.focus !== false) {
        this.editor.commands.focus();
      }
    },
    onAposRefreshing(refreshOptions) {
      if (this.activeInsertMenuComponent) {
        refreshOptions.refresh = false;
      }
    },
    async editorUpdate() {
      // Hint that we are typing, even though we're going to
      // debounce the actual updates for performance
      if (this.aposInContext && (this.docId === window.apos.adminBar.contextId)) {
        apos.bus.$emit('context-editing');
      }
      // Debounce updates. We have our own plumbing for
      // this so that we can change our minds to update
      // right away if we lose focus.
      if (this.pending) {
        // Don't reset the timeout; we still want to save at
        // least once per second if the user is actively typing
        return;
      }

      this.pending = setTimeout(() => {
        this.emitUpdate();
      }, 1000);
    },
    emitUpdate() {
      if (this.pending) {
        clearTimeout(this.pending);
        this.pending = null;
      }
      const html = this.editor.getHTML();
      this.lastEmitted = html;
      if (this.contextHistory) {
        // What was typed is already on the undo stack, step by step (see
        // `onHistoryRecord`). This only saves it
        withoutHistory(() => this.$emit('update:modelValue', html));
      } else {
        this.$emit('update:modelValue', html);
      }
    },
    // Hand the context bar what a transaction did, for its undo stack
    onHistoryRecord(record) {
      apos.bus.$emit('context-history-record', {
        ...record,
        instanceKey: this.historyKey,
        target: this.historyTarget
      });
    },
    // Legacy content may have `id` and `name` attributes on anchor tags
    // but our tiptap anchor extension needs them on a separate `span`, so nest
    // a span to migrate this content for each relevant anchor tag encountered
    transformNamedAnchors(html) {
      const el = document.createElement('div');
      el.innerHTML = html;
      const anchors = el.querySelectorAll('a[name]');
      for (const anchor of anchors) {
        const name = anchor.getAttribute('id') || anchor.getAttribute('name');
        if (typeof name !== 'string' || !name.length) {
          continue;
        }
        const span = document.createElement('span');
        span.setAttribute('id', name);
        anchor.removeAttribute('id');
        anchor.removeAttribute('name');
        if (anchor.children.length) {
          // Migrate children of the anchor to the span
          while (anchor.firstElementChild) {
            span.append(anchor.firstElementChild);
          }
          if (anchor.attributes.length) {
            anchor.prepend(span);
          } else {
            anchor.replaceWith(span);
          }
          if (!span.innerText.length) {
            span.innerText = '⚓︎';
          }
        } else {
          // Empty anchors result in empty spans, which
          // disappear in tiptap. Wrap the anchor around
          // the next text node encountered
          let el = anchor;
          while (true) {
            if ((el.nodeType === Node.TEXT_NODE) && (el.textContent.length > 0)) {
              break;
            }
            el = traverseNextNode(el);
          }
          if (el) {
            el.parentNode.insertBefore(span, el);
            span.append(el);
          } else {
            // Still no text discovered, supply something the
            // editor can lock on to
            span.innerText = '⚓︎';
            anchor.prepend(span);
          }
        }
      }
      return el.innerHTML;
    },
    // Enhances the dev-defined styles list with tiptap
    // commands and parameters used internally.
    // WARNING: mutates its argument
    enhanceStyles(styles) {
      const self = this;
      (styles || []).forEach(style => {
        style.options = {};
        for (const key in self.tiptapTextCommands) {
          if (self.tiptapTextCommands[key].includes(style.tag)) {
            style.command = key;
          }
        }
        for (const key in self.tiptapTypes) {
          if (self.tiptapTypes[key].includes(style.tag)) {
            style.type = key;
          }
        }

        // Set heading level
        if (style.type === 'heading') {
          const level = parseInt(style.tag.split('h')[1]);
          style.options.level = level;
        }

        // Handle custom attributes
        if (style.class) {
          style.options.class = style.class;
        } else {
          style.options.class = null;
        }

        if (!style.type) {
          apos.notify('apostrophe:richTextStyleConfigWarning', {
            type: 'warning',
            dismiss: true,
            icon: 'text-box-remove-icon',
            interpolate: {
              label: style.label,
              tag: style.tag
            }
          });
        }
      });

      // ensure a default so we can rely on it throughout
      const hasDefault = !!styles.find(style => style.def);
      if (!hasDefault && styles.length) {
        // If no dev set default, use the first paragraph we can find
        if (styles.filter(style => style.type === 'paragraph').length) {
          styles.filter(style => style.type === 'paragraph')[0].def = true;
        } else {
          // Otherwise, set the first style
          styles[0].def = true;
        }
      }

      // Split styles into node and mark selects
      const result = {
        nodes: styles.filter(style => style.command === 'setNode'),
        marks: styles.filter(style => style.command !== 'setNode')
      };
      return result;
    },
    localizeStyle(style) {
      return {
        ...style,
        label: this.$t(style.label)
      };
    },
    aposTiptapExtensions() {
      return (apos.tiptapExtensions || [])
        .map(extension => extension({
          ...this.editorOptions,
          nodes: this.editorOptions.nodes.map(this.localizeStyle),
          marks: this.editorOptions.marks.map(this.localizeStyle),
          types: this.tiptapTypes
        }));
    },
    // Find the `defaultNode` extension and ensure it's registered first.
    // Any other priority related logic should be handled here.
    // Why sorting is important?
    // See https://github.com/ProseMirror/prosemirror/issues/1534#issuecomment-2984216986
    // related with list item issues and `defaultNode`.
    // NOTE: this handler mutates the input array for performance reasons.
    ensureExtensionsPriority(extensions) {
      const defaultNodeIndex = extensions.findIndex(ext => ext.name === 'defaultNode');
      if (defaultNodeIndex > 0) {
        const defaultNode = extensions.splice(defaultNodeIndex, 1)[0];
        extensions.unshift(defaultNode);
      }

      return extensions;
    },
    showFloatingMenu({
      state, oldState
    }) {
      const hasChanges = JSON.stringify(state?.doc.toJSON()) !==
        JSON.stringify(oldState?.doc.toJSON());
      const { $to } = state.selection;

      const hide = () => {
        this.isShowingInsert = false;
        this.insertQuery = null;
        this.insertMenuAnchor = null;
        return false;
      };

      if (
        !this.insertChoices.length ||
        !hasChanges ||
        ($to.nodeAfter && $to.nodeAfter.text) ||
        this.suppressInsertMenu ||
        !state.selection.empty ||
        !$to.parent.isTextblock
      ) {
        return hide();
      }

      // The line is the slash and whatever has been typed after it, the
      // query, with the cursor at its end
      const text = $to.parent.textContent;
      if (!text.startsWith('/') || ($to.parentOffset !== text.length)) {
        return hide();
      }

      // Only typing a slash on a blank line opens the menu. A line that
      // merely ends up as "/", say by backspacing "/foo" once the menu has
      // closed, does not, and neither does a slash after other text. Once
      // open, the menu stays open while the query is edited
      if (this.insertQuery === null) {
        // The same line before this change, found by position rather than
        // through the old selection: a cursor moved and a slash typed in
        // quick succession can leave the old selection behind on another
        // line. Typing within this line moves nothing before it. The line
        // may also be new, made by the slash itself, as when it is typed
        // past a table that ends the text. Either way it held no text
        const old = oldState?.doc.nodeAt($to.before());
        const hadText = old?.isTextblock && (old.textContent !== '');
        const opening = (text === '/') && !hadText;
        if (!opening) {
          return hide();
        }
        // Where the slash is now, while it is all there is on the line
        this.captureInsertMenuAnchor();
      }

      // A query that no choice starts with ends it, so it does not linger
      // over ordinary text that happens to start with a slash
      const query = text.slice(1);
      if (!this.insertMatches(query).length) {
        return hide();
      }

      this.insertQuery = query;
      this.isShowingInsert = true;
      this.$nextTick(this.selectInsertMatch);
      return true;
    },
    // Where the slash that opened the insert menu sat when it opened. Held
    // for as long as the menu stays open, since in centered or right
    // aligned text the slash itself moves as the query grows. Kept relative
    // to the editor, so that it follows the editor when the page scrolls
    insertMenuAnchorRect() {
      const editorRect = this.editor.view.dom.getBoundingClientRect();
      if (!this.insertMenuAnchor) {
        this.captureInsertMenuAnchor();
      }
      const left = editorRect.left + this.insertMenuAnchor.left;
      const top = editorRect.top + this.insertMenuAnchor.top;
      const bottom = editorRect.top + this.insertMenuAnchor.bottom;
      return {
        left,
        right: left,
        top,
        bottom,
        width: 0,
        height: bottom - top,
        x: left,
        y: top
      };
    },
    // Taken once, when the menu opens: any later, and a character already
    // typed after the slash may have moved it
    captureInsertMenuAnchor() {
      const { view, state } = this.editor;
      const editorRect = view.dom.getBoundingClientRect();
      const coords = view.coordsAtPos(state.selection.$from.start());
      this.insertMenuAnchor = {
        left: coords.left - editorRect.left,
        top: coords.top - editorRect.top,
        bottom: coords.bottom - editorRect.top
      };
    },
    // Shades the slash and the query typed after it while the insert menu
    // is open, as text that may yet become a choice. A decoration, so it
    // styles the text without becoming part of the content: nothing to
    // save, undo or clean up
    insertQueryHighlight() {
      return Extension.create({
        name: 'aposInsertQueryHighlight',
        addProseMirrorPlugins: () => [
          new Plugin({
            key: insertQueryHighlightKey,
            props: {
              decorations: (state) => this.insertQueryDecorations(state)
            }
          })
        ]
      });
    },
    insertQueryDecorations(state) {
      if (this.insertQuery === null) {
        return null;
      }
      const { $from, empty } = state.selection;
      if (!empty || !$from.parent.isTextblock) {
        return null;
      }
      const text = $from.parent.textContent;
      if (!text.startsWith('/') || ($from.parentOffset !== text.length)) {
        return null;
      }
      const start = $from.start();
      return DecorationSet.create(state.doc, [
        Decoration.inline(start, start + text.length, {
          class: 'apos-rich-text-insert-query'
        })
      ]);
    },
    // The editor draws decorations before the insert menu decides whether
    // it is open, so when it opens or closes the editor draws them again.
    // An empty transaction that is not history and changes nothing
    redrawInsertQuery() {
      this.$nextTick(() => {
        const view = this.editor?.view;
        if (!view || view.isDestroyed) {
          return;
        }
        view.dispatch(
          view.state.tr
            .setMeta(insertQueryHighlightKey, true)
            .setMeta(HISTORY_META, true)
            .setMeta('addToHistory', false)
        );
      });
    },
    // The choices whose labels start with the query, ignoring case
    insertMatches(query) {
      const prefix = query.toLowerCase();
      return this.insertChoices
        .map(({ name, label }, index) => ({
          name,
          label,
          index
        }))
        .filter(({ label }) => {
          return label && this.$t(label).toLowerCase().startsWith(prefix);
        });
    },
    // Adds a widget the area accepts where the slash is, splitting this
    // widget around it: what precedes the slash line stays here, and what
    // follows it moves to a copy of this widget after the new one. At the
    // end of the text the new widget simply follows this one, and at the
    // start it precedes it. The slash line itself goes away.
    //
    // Nothing changes until the new widget exists, as the user may cancel
    // its editor
    insertWidget(name) {
      // The new widget takes focus, not this editor
      this.doSuppressInsertMenu({ focus: false });
      // Save what was typed, so that undo comes back to it
      if (this.pending) {
        this.emitUpdate();
      }
      this.aposAreaInsert.add(name, ({ canSplit }) => this.splitAtSlash(canSplit));
    },
    // See `insertWidget` and `addBeside` in the area editor
    splitAtSlash(canSplit) {
      const { state } = this.editor;
      const { doc, schema } = state;
      const { $from } = state.selection;
      if ($from.depth !== 1) {
        // Inside a list or a table, which cannot be split around a widget:
        // the new widget follows all of it
        removeSlash(this.editor);
        const content = this.editor.getHTML();
        setContent(this.editor, content);
        this.lastEmitted = content;
        return {
          position: 'after',
          update: { content }
        };
      }
      const line = $from.index(0);
      const before = [];
      const after = [];
      doc.forEach((node, offset, index) => {
        if (index < line) {
          before.push(node);
        } else if (index > line) {
          after.push(node);
        }
      });
      const blank = (node) => node.isTextblock && !node.content.size;
      const html = (nodes) => getHTMLFromFragment(Fragment.from(nodes), schema);
      const keep = (nodes) => {
        // Not the editor's empty line at either end
        const kept = [ ...nodes ];
        while (kept.length && blank(kept[0])) {
          kept.shift();
        }
        while (kept.length && blank(kept[kept.length - 1])) {
          kept.pop();
        }
        return kept;
      };
      const head = keep(before);
      const tail = keep(after);
      let result;
      if (!tail.length) {
        result = {
          position: 'after',
          content: head
        };
      } else if (!head.length) {
        result = {
          position: 'before',
          content: tail
        };
      } else if (canSplit) {
        result = {
          position: 'after',
          content: head,
          tail
        };
      } else {
        // No room for the rest in a widget of its own, so it stays here,
        // and the new widget follows all of it
        result = {
          position: 'after',
          content: [ ...head, ...tail ]
        };
      }
      const content = html(result.content);
      // As it will now be saved, with no edit of its own to undo: the area
      // records the whole split as one
      setContent(this.editor, content);
      this.lastEmitted = this.editor.getHTML();
      return {
        position: result.position,
        update: { content: this.lastEmitted },
        tail: result.tail && { content: html(result.tail) }
      };
    },
    // A query that only one choice starts with selects that choice, so that
    // Enter inserts it. With no query, the first choice is selected, as when
    // the menu opens. Otherwise nothing is selected, and the menu itself
    // holds focus, so that typing still reaches the query
    selectInsertMatch() {
      if (!this.isShowingInsert) {
        return;
      }
      const matches = this.insertMatches(this.insertQuery || '');
      if (!this.insertQuery) {
        this.focusInsertMenuItem(false, 0);
      } else if (matches.length === 1) {
        this.focusInsertMenuItem(false, matches[0].index);
      } else {
        this.$refs.insertMenu?.$el.focus();
      }
    },
    closeInsertMenu(e) {
      if (
        [ 'ArrowUp', 'ArrowDown', 'Enter' ].includes(e.key) ||
        this.activeInsertMenuComponent
      ) {
        return;
      }
      // Space chooses the selected item until a query is typed, then it is
      // part of the query, as labels have spaces in them
      if ((e.key === ' ') && !this.insertQuery) {
        return;
      }
      // Attached outside the editor, the menu keeps focus until Escape is
      // released, so that the key ends in the menu
      if ((e.key === 'Escape') && this.aposMenusRoot) {
        return;
      }
      if (e.key === 'Backspace') {
        // Don't let the global remove-widget shortcut see this key
        e.preventDefault();
        e.stopPropagation();
        // Focus goes back to the editor at once, not on the next frame as
        // the editor's own `focus` command does, so that the next key typed
        // quickly lands in the editor rather than in the closing menu
        this.editor.view.focus();
        if (this.insertQuery || this.suppressInsertMenu) {
          // Shorten the query, keeping the menu. Or, once Escape has
          // dismissed it, delete a character as the editor would
          const { from } = this.editor.state.selection;
          this.editor.commands.deleteRange({
            from: from - 1,
            to: from
          });
        } else {
          removeSlash(this.editor);
        }
        return;
      }
      // At once, as for Backspace above
      this.editor.view.focus();
      this.activeInsertMenuComponent = false;
      // Only insert character keys. We insert them, so the browser must not
      // as well, now that focus is back in the editor
      if (e.key.length === 1) {
        e.preventDefault();
        this.editor.commands.insertContent(e.key);
      }
    },
    focusInsertMenuItem(prev = false, index) {
      if (this.activeInsertMenuComponent) {
        return;
      }
      const buttons = Array.from(this.$refs.insertMenu.$el.querySelectorAll('[data-insert-menu-item]'));
      const currentIndex = buttons.findIndex(el => el === document.activeElement);
      let targetIndex = prev ? currentIndex - 1 : currentIndex + 1;
      if (targetIndex >= buttons.length) {
        targetIndex = 0;
      }
      if (targetIndex < 0) {
        targetIndex = buttons.length - 1;
      }
      buttons[index ?? targetIndex]?.focus();
    },
    setActiveInsertMenu(isActive = true) {
      this.activeInsertMenuComponent = isActive;
    },
    closeToolbar() {
      this.openedPopover = false;
      this.editor.chain().focus().run();
    }
  }
};

function traverseNextNode(node) {
  if (node.firstChild) {
    return node.firstChild;
  }
  while (node) {
    if (node.nextSibling) {
      return node.nextSibling;
    }
    node = node.parentNode;
  }
  return null;
}
</script>

<style lang="scss" scoped>
  $z-index-button-background: 1;
  $z-index-button-foreground: 2;

  .apos-rich-text-editor {
    position: relative;
    min-width: 0;
    max-width: 100%;
  }

  // The query container the bubble menu is sized against, stretched to the
  // editor's box. `container-type: inline-size` brings inline size
  // containment with it, which zeroes the element's contribution to the
  // intrinsic width of everything above it; out of flow, it has no such
  // contribution to lose, so the editor keeps its natural width and the site
  // around it lays out as if this were not here. Nothing is drawn in it, so
  // it lets clicks through to the text underneath; the menu itself takes
  // them back
  .apos-rich-text-editor__menus {
    container-type: inline-size;
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .bubble-menu {
    // Takes back what the overlay gave up. Set here rather than on the
    // overlay's children: tippy builds the element in between, so it carries
    // no scope attribute for a scoped selector to match
    pointer-events: auto;
    box-sizing: border-box;
    width: fit-content;
    max-width: calc(var(--apos-rich-text-menus-width, 100cqw) - 16px);
  }

  // Attached outside of what scrolls the editor, a menu whose text was
  // scrolled out of view leaves with it, its open popovers included
  [data-reference-hidden] .apos-is-detached {
    opacity: 0;
    pointer-events: none;
  }

  .apos-rich-text-toolbar.editor-menu-bubble {
    z-index: $z-index-manager-toolbar;
    position: absolute;
    transform: translate3d(-50%, -50%, 0);
  }

  :deep(.apos-rich-text-toolbar) {
    max-width: 100%;
    box-sizing: border-box;

    & > .apos-context-menu__pane {
      max-width: 100%;
      box-sizing: border-box;
      padding: 8px;
      border: 1px solid var(--a-primary-transparent-25);
      background-color: var(--a-background-primary);
      border-radius: var(--a-border-radius-large);
    }

    .apos-is-active .apos-button--rich-text::after,
    .apos-button--rich-text:hover::after,
    .apos-button--rich-text:active::after,
    .apos-button--rich-text:focus::after {
      opacity: 1;
      transform: scale(1.15) translateY(0);
    }

    .apos-is-active .apos-button--rich-text::after {
      background-color: var(--a-primary-transparent-10);
    }

    .apos-is-active .apos-button--rich-text:hover::after {
      background-color: var(--a-primary-transparent-15);
    }

    .apos-button--rich-text {
      position: relative;
      height: 24px;
      padding: 0 8px;
      border: none;
      border-radius: var(--a-border-radius);
      background-color: transparent;
      color: var(--a-base-1);

      &.apos-button--icon-only {
        width: 24px;
        padding: 0;
      }

      &:hover {
        background-color: transparent;
      }

      &:hover::after {
        background-color: var(--a-base-9);
      }

      &:active {
        background-color: transparent;
      }

      &:active .apos-button__icon {
        transform: scale(0.8);
      }

      &:active::after, &:focus::after {
        background-color: var(--a-primary-transparent-25);
      }

      &::after {
        content: '';
        z-index: $z-index-button-background;
        position: absolute;
        top: 0;
        left: 0;
        display: block;
        width: 100%;
        height: 100%;
        background-color: transparent;
        transition:
          opacity 500ms var(--a-transition-timing-bounce),
          transform 500ms var(--a-transition-timing-bounce),
          background-color 500ms ease;
        opacity: 0;
        transform: scale(0.3) translateY(-4px);
      }
    }

    .apos-button--rich-text .apos-button__content {
      z-index: $z-index-button-foreground;
      position: relative;
    }

    .apos-is-active {
      background-color: transparent;
    }
  }

  .apos-rich-text-toolbar.editor-menu-bar {
    display: inline-block;
    margin-bottom: 10px;
  }

  .apos-rich-text-toolbar__inner {
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    justify-content: flex-start;
    max-width: 100%;
    height: auto;
    gap: 6px;

    > * {
      flex: 0 0 auto;
    }
  }

/* stylelint-disable-next-line selector-class-pattern */
  .apos-rich-text-editor__editor :deep(.ProseMirror) {
    @include apos-transition();
  }

/* stylelint-disable-next-line selector-class-pattern */
  .apos-rich-text-editor__editor :deep(.ProseMirror:focus) {
    outline: none;
  }

  .apos-rich-text-editor:not(.apos-rich-text-editor--inline) {
  /* stylelint-disable-next-line selector-class-pattern */
    .apos-rich-text-editor__editor :deep(.ProseMirror),
    .apos-rich-text-editor__version {
      padding: 10px 0;
    }
  }

  // The marks of a document version. Long words wrap as in the editor
  .apos-rich-text-editor__version {
    @include apos-version-change-marks;

    & {
      overflow-wrap: break-word;
    }
  }

  // The hint that an empty editor is waiting to be typed in. It is Apostrophe's
  // own UI, but it hangs off a paragraph of the document being edited, so
  // everything the site styles that paragraph with reaches it: in a widget or a
  // field edited in place there is no modal in between, and the page's own type
  // is what a pseudo element inherits. Every inherited property that would
  // change how the hint reads is therefore stated outright rather than left to
  // whatever the site has to say about `p`
  /* stylelint-disable-next-line selector-class-pattern, selector-no-qualifying-type */
  .apos-rich-text-editor__editor :deep(.ProseMirror:focus p.apos-is-empty::after) {
    display: block;
    margin: 5px 0 10px;
    padding-top: 5px;
    border-top: 1px solid var(--a-primary-transparent-50);
    color: var(--a-primary-transparent-50);
    font-family: var(--a-family-default);
    font-size: var(--a-type-smaller);
    font-style: normal;
    font-variant: normal;
    font-weight: 600;
    line-height: var(--a-line-tall);
    text-align: start;
    text-indent: 0;
    text-transform: uppercase;
    text-decoration: none;
    letter-spacing: 0.5px;
    word-spacing: normal;
    white-space: normal;
    content: attr(data-placeholder);
    pointer-events: none;
  }

  .apos-rich-text-editor__editor {
    @include apos-transition();

    & {
      position: relative;
      border-radius: var(--a-border-radius);
      background-color: transparent;
    }
  }

  // The slash and the query typed after it, while the insert menu may still
  // turn them into a choice. Shaded from the text's own color, so it reads
  // on whatever background the site gives the text
  .apos-rich-text-editor__editor :deep(.apos-rich-text-insert-query) {
    border-radius: 3px;
    background-color: color-mix(in srgb, currentcolor 12%, transparent);
    box-shadow: 0 0 0 2px color-mix(in srgb, currentcolor 12%, transparent);
  }

  // Menus that follow the selection glide after it. The insert menu does
  // not: it is typed into, and any glide reads as jitter
  .apos-rich-text-editor__editor :deep([data-tippy-root]:not(:has(.apos-rich-text-insert-menu))) {
    transition: transform 400ms var(--a-transition-timing-bounce) 100ms;
  }

  .apos-rich-text-editor__editor :deep(
    .tippy-box[data-animation='fade'][data-state='hidden']
  ) {
    opacity: 0;
    transform: scale(0.9);
  }

  .apos-rich-text-editor__editor.apos-is-visually-empty {
    background-color: var(--a-primary-transparent-10);
    min-height: 50px;
  }

  // Still big enough to click into and to show the empty label, but the page
  // is not a modal: it should not sprout a 50px block wherever a field
  // happens to be empty
  .apos-rich-text-editor--inline .apos-rich-text-editor__editor.apos-is-visually-empty {
    min-height: 2em;
  }

  // The label of an editor with nothing in it, which sits in the page next to
  // the hint above and has the same reason to spell out what it inherits
  .apos-rich-text-editor__editor_after {
    @include type-small;

    & {
      position: absolute;
      inset: 0;
      display: block;
      width: 200px;
      height: 10px;
      margin: auto;
      color: var(--a-primary-transparent-50);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      font-style: normal;
      font-variant: normal;
      font-weight: 700;
      text-indent: 0;
      text-transform: uppercase;
      text-decoration: none;
      letter-spacing: 1px;
      word-spacing: normal;
      text-align: center;
    }

    &.apos-is-visually-empty {
      opacity: 1;
      visibility: visible;
    }
  }

  :deep(.apos-rich-text-toolbar__inner > .apos-rich-text-editor__control) {
    /* Addresses a Safari-only situation where it inherits the
      `::-webkit-scrollbar-button` 2px margin. */
    margin: 0;
  }

  // So editors can find anchors again
  .apos-rich-text-editor__editor :deep(span[id]) {
    text-decoration: underline dotted;
  }

  // So editors can find table cells while editing tables

  .apos-rich-text-editor__editor :deep(table) {
    min-width: 100%;
    min-height: 200px;
  }

  // So editors can identify the cells that would take part
  // in a merge operation
  /* stylelint-disable-next-line selector-class-pattern */
  .apos-rich-text-editor__editor :deep(.selectedCell) {
    // Should be visible on any background, light mode or dark mode
    backdrop-filter: invert(0.1);
  }
/* stylelint-disable-next-line selector-no-qualifying-type, selector-class-pattern */
  .apos-rich-text-editor__editor :deep(figure.ProseMirror-selectednode) {
    opacity: 0.5;
  }

  [data-placeholder] {
    display: none;
  }

  .apos-rich-text-insert-menu {
    cursor: pointer;
    user-select: none;
    min-width: 350px;
    border-radius: var(--a-border-radius);
    box-shadow: var(--a-box-shadow);
    background-color: var(--a-background-primary);
    border: 1px solid var(--a-base-8);
    color: var(--a-base-1);
    font-family: var(--a-family-default);
    font-size: var(--a-type-base);
    // The menu renders inside the site's own markup, so it would otherwise
    // inherit the alignment of whatever the rich text sits in
    text-align: start;
  }

  .apos-rich-text-insert-menu-wrapper {
    display: flex;
    flex-direction: column;
    list-style: none;
    margin: 0;
    padding: 0;
    // With the area's widgets offered too, the list can outgrow the window.
    // Small enough to fit above or below the line in most windows
    max-height: min(400px, 40vh);
    overflow-y: auto;
  }

  .apos-rich-text-insert-menu-heading {
    padding: 12px 16px;
    border-bottom: 1px solid var(--a-base-7);
    color: var(--a-base-2);
    font-size: var(--a-type-label);
    background-color: var(--a-base-9);
    font-weight: 500;
    letter-spacing: 0.25px;
  }

  // Inline, the space between blocks is the site's business, not ours
  /* stylelint-disable-next-line selector-class-pattern */
  .apos-rich-text-editor:not(.apos-rich-text-editor--inline) :deep(.ProseMirror),
  .apos-rich-text-editor:not(.apos-rich-text-editor--inline) .apos-rich-text-editor__version {
    > :deep(* + *) {
      margin-top: 0.75em;
    }
  }

  :deep(.ProseMirror-gapcursor) { /* stylelint-disable-line selector-class-pattern */
    position: relative;
    display: block;
    height: 20px;

    &::after {
      width: 1px;
      height: 20px;
      border-top: 0 none;
      border-left: 1px solid #000;
    }
  }
</style>
