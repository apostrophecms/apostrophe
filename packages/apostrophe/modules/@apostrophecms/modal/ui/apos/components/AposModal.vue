<template>
  <transition
    :name="transitionType"
    :duration="250"
    @enter="onEnter"
    @leave="onLeave"
  >
    <section
      v-show="modal.active"
      ref="modalEl"
      :class="classes"
      role="dialog"
      :aria-modal="modal.overlay === 'none' ? null : 'true'"
      :aria-labelledby="titleLabel ? null : props.modalData.id"
      :aria-label="titleLabel"
      data-apos-modal
      :data-apos-graph-key="props.graphKey || undefined"
      :data-apos-stacking="modal.stacking || undefined"
      :data-apos-ignore-unfocus="isWindowModal ? 'true' : undefined"
      tabindex="0"
      @focus.capture="captureFocus"
      @keydown.tab="onKeydownTab"
      @keyup.esc="onKeyup"
    >
      <transition :name="transitionType">
        <div
          v-if="modal.showModal && (modal.overlay !== 'none')"
          :class="[
            'apos-modal__overlay',
            { [`apos-modal__overlay--${modal.overlay}`]: modal.overlay }
          ]"
          @click="emit('esc')"
        />
      </transition>
      <transition
        :name="transitionType"
        @after-leave="$emit('inactive')"
      >
        <div
          v-if="modal.showModal"
          ref="modalInnerEl"
          class="apos-modal__inner"
          :class="[
            innerClasses,
            {
              'apos-window--resizing': isWindowModal && windowResizing,
              'apos-window--dragging': isWindowModal && windowDragging
            }
          ]"
          :style="isWindowModal ? windowStyle : {}"
          data-apos-modal-inner
          @mousedown="startDragging"
        >
          <div
            v-if="props.announcement !== null"
            class="apos-sr-only"
            aria-live="polite"
            aria-atomic="true"
            data-apos-test="modal-announcement"
          >
            {{ props.announcement }}
          </div>
          <template v-if="modal.busy">
            <div class="apos-modal__busy">
              <p class="apos-modal__busy-text">
                {{ modal.busyTitle }}
              </p>
              <AposSpinner
                :weight="'heavy'"
                class="apos-busy__spinner"
              />
            </div>
          </template>
          <div
            v-show="!renderingElements && !modal.busy"
            class="apos-modal__content"
            data-apos-test="modal-content"
          >
            <header
              v-if="!modal.disableHeader"
              class="apos-modal__header"
              role="none"
            >
              <div class="apos-modal__header__main">
                <div
                  v-if="hasSlot('secondaryControls')"
                  class="apos-modal__controls--secondary"
                >
                  <slot name="secondaryControls" />
                </div>
                <h2
                  :id="props.modalData.id"
                  class="apos-modal__heading"
                >
                  <span
                    v-if="modal.a11yTitle"
                    class="apos-sr-only"
                  >
                    {{ $t(modal.a11yTitle) }}
                  </span>
                  {{ $t(modalTitle) }}
                </h2>
                <div
                  v-if="hasBeenLocalized ||
                    hasSlot('primaryControls') ||
                    hasSlot('localeDisplay')"
                  class="apos-modal__controls--header"
                >
                  <div
                    v-if="hasSlot('localeDisplay')"
                    class="apos-modal__locale"
                  >
                    <slot name="localeDisplay" />
                  </div>
                  <AposLocale
                    v-else-if="hasBeenLocalized && !isCrossLocale"
                    class="apos-modal__locale"
                    :locale="currentLocale"
                    data-apos-test="modal-locale"
                  />
                  <div
                    v-if="hasSlot('primaryControls')"
                    class="apos-modal__controls--primary"
                  >
                    <slot name="primaryControls" />
                  </div>
                </div>
              </div>
            </header>
            <div
              v-if="hasSlot('breadcrumbs')"
              class="apos-modal__breadcrumbs"
            >
              <slot
                class="apos-modal__breadcrumbs"
                name="breadcrumbs"
              />
            </div>
            <div
              class="apos-modal__main"
              :class="gridModifier"
            >
              <slot name="leftRail" />
              <slot name="main" />
              <slot name="rightRail" />
            </div>
            <footer
              v-if="hasSlot('footer')"
              class="apos-modal__footer"
              role="none"
            >
              <div class="apos-modal__footer__inner">
                <slot name="footer" />
              </div>
            </footer>
          </div>
          <slot
            v-if="isWindowModal"
            name="windowChrome"
            :resize-sides="resizeSides"
            :start-resizing="startResizing"
          />
        </div>
      </transition>
    </section>
  </transition>
</template>

<script setup>
// NOTE:
// To get the desired transition effect, modal props have two properties,
// `active` and `showModal`, which control their visibility. Basically,
// `active` starts the transition process for the overlay and the body of the
// modal, which enter at different speeds. `showModal` is what actually
// displays the modal.
// So as the modal exits, they should change in reverse. `showModal` becomes
// `false`, then `active` is set to `false` once the modal has finished its
// transition.

import {
  ref, onMounted, onUnmounted, computed, watch, nextTick, useSlots, useTemplateRef, inject
} from 'vue';
import { useAposFocus, focusableSelector } from 'Modules/@apostrophecms/modal/composables/AposFocus';
import { useModalStore } from 'Modules/@apostrophecms/ui/stores/modal';
import { useDraggableWindow } from 'Modules/@apostrophecms/ui/composables/useDraggableWindow.js';

const {
  cycleElementsToFocus,
  cycleAcrossGroups,
  getStackedFocusGroups,
  focusElement,
  focusLastModalFocusedElement,
  storeFocusedElement,
  findPriorityElementOrFirst
} = useAposFocus();

const props = defineProps({
  modal: {
    type: Object,
    required: true
  },
  modalTitle: {
    type: [ String, Object ],
    default: ''
  },
  modalData: {
    type: Object,
    required: true
  },
  graphKey: {
    type: String,
    default: null
  },
  // What the modal is and shows, for the screen (see `useScreen`): its
  // `kind` (`editor`, `manager` and so on; a project modal names its own),
  // `docId` and `docType` of the document it works on, and as they apply
  // `widgetId`, `field`, `itemId`, `selection` (checked rows) and `filters`.
  // Only the modal knows them, so it reports them here
  screen: {
    type: Object,
    default: null
  },
  // What code outside the modal may write into it through, such as an
  // editor's handle for values from outside (see `AposEditorMixin`). Kept on
  // the modal's stack entry, found there by the screen it reports
  outside: {
    type: Object,
    default: null
  },
  // Read to screen readers when it changes; `null` for no live region
  announcement: {
    type: String,
    default: null
  }
});

const store = useModalStore();

const slots = useSlots();
const emit = defineEmits([ 'inactive', 'esc', 'show-modal', 'no-modal', 'ready' ]);
const modalEl = useTemplateRef('modalEl');
const modalInnerEl = useTemplateRef('modalInnerEl');
const findPriorityFocusElementRetryMax = ref(3);
const currentPriorityFocusElementRetry = ref(0);
const renderingElements = ref(true);
const currentLocale = computed(() => store.activeModal?.locale || apos.i18n.locale);
const isCrossLocale = computed(() => store.activeModal?.crossLocale || false);
const nonDraggableElements = [
  '.apos-input-wrapper',
  '.apos-field--inline-array-field',
  '.apos-field--inline-array-table-with-remove-button-field',
  '.apos-field--inline-array-table-field',
  '.apos-input-color__sample-picker',
  '.apos-input-array-inline-table'
];

const resizeSides = [
  {
    edge: 'top',
    direction: 'n'
  },
  {
    edge: 'right',
    direction: 'e'
  },
  {
    edge: 'bottom',
    direction: 's'
  },
  {
    edge: 'left',
    direction: 'w'
  }
];

const isWindowModal = computed(() => {
  return props.modal.type === 'window';
});

const DEFAULT_WINDOW_SIZE = {
  width: 380,
  height: 500
};

const size = ref(
  props.modal.initialSize || {
    width: DEFAULT_WINDOW_SIZE.width,
    height: DEFAULT_WINDOW_SIZE.height
  }
);

const getDefaultPosition = (origin = 'right') => {
  if (props.modal.initialPosition) {
    return props.modal.initialPosition;
  }
  const adminBarHeight = window.apos?.adminBar?.height || 0;
  const windowSize = window.innerWidth;
  const spacing = 30;
  const left = origin === 'left' ? spacing : windowSize - size.value.width - spacing;
  const top = adminBarHeight + spacing;

  return {
    left,
    top
  };
};

const {
  style: windowStyle,
  dragging: windowDragging,
  resizing: windowResizing,
  startDragging: composableStartDragging,
  startResizing,
  setPosition: setWindowPosition,
  constrainPosition,
  widen,
  cleanup: cleanupDraggable
} = useDraggableWindow({
  size,
  storageKey: props.modal.storageKey || null,
  // A window without an overlay sits beside the page, which stays in view
  blurPage: computed(() => props.modal.overlay !== 'none'),
  avoidWindowsOnTop: computed(() => props.modal.stacking !== 'top'),
  getDefaultPosition: () => getDefaultPosition(props.modal.origin),
  minWidth: props.modal.minWidth || 300,
  maxWidth: props.modal.maxWidth || 800,
  minHeight: props.modal.minHeight || 300,
  maxHeight: props.modal.maxHeight || null
});

// A modal without an overlay leaves the page usable, and a window with
// `stacking: 'top'` stays above every modal: the store tells them apart
watch(() => props.modal.overlay, overlay => {
  store.updateModalData(props.modalData.id, { overlay });
}, { immediate: true });
watch(() => props.modal.stacking, stacking => {
  store.updateModalData(props.modalData.id, { stacking });
}, { immediate: true });
// Every report is a new object: only a change of value rewrites the stack
let reportedScreen;
watch(() => props.screen, screen => {
  const json = JSON.stringify(screen ?? null);
  if (json !== reportedScreen) {
    reportedScreen = json;
    store.updateModalData(props.modalData.id, { screen: screen ?? null });
  }
}, {
  immediate: true,
  deep: true
});
// A modal whose handle belongs to a part of it, such as the media manager's
// image editor, gets it once that part is there
watch(() => props.outside, outside => {
  if (outside) {
    store.updateModalData(props.modalData.id, { outside });
  }
}, { immediate: true });

// Wrap handler to only work for window modals and primary mouse button. A
// window whose `dragFrom` is `header` drags from its header only, so that
// the text of its body can be selected
const startDragging = (e) => {
  if (e.button !== 0) {
    return;
  }
  if ((props.modal.dragFrom === 'header') && !e.target.closest('.apos-modal__header')) {
    return;
  }
  const nonDraggable = nonDraggableElements.some(
    sel => e.target.closest(sel)
  );

  if (isWindowModal.value && !nonDraggable) {
    composableStartDragging(e);
  }
};

const transitionType = computed(() => {
  if (props.modal.type !== 'slide') {
    return 'fade';
  }

  if (props.modal.origin === 'left') {
    return 'slide-right';
  }

  return 'slide-left';
});

// A window above every modal never takes focus from the modal under it,
// unless it asks to, as a viewer over everything does
const shouldTrapFocus = computed(() => {
  if (props.modal.stacking === 'top') {
    return props.modal.trapFocus === true;
  }
  return props.modal.trapFocus || props.modal.trapFocus === undefined;
});

watch(shouldTrapFocus, trapsFocus => {
  store.updateModalData(props.modalData.id, { trapsFocus });
}, { immediate: true });

const triggerFocusRefresh = computed(() => {
  return props.modal.triggerFocusRefresh;
});

const $t = inject('i18n');

// A modal without a header has no heading to be named by: its title, when
// it has one, names it
const titleLabel = computed(() => ((props.modal.disableHeader && props.modalTitle)
  ? $t(props.modalTitle)
  : null));

const hasBeenLocalized = computed(() => {
  return Object.keys(apos.i18n.locales).length > 1;
});

function hasSlot(slotName) {
  return Boolean(slots[slotName]);
}

const classes = computed(() => {
  const directionClass = store.getAdminChromeDirectionClass();
  const classes = [ 'apos-modal' ];
  classes.push(`apos-modal--${props.modal.type}`);
  if (props.modal.type === 'slide') {
    if (props.modal.origin) {
      classes.push(`apos-modal--origin-${props.modal.origin}`);
    } else {
      classes.push('apos-modal--origin-right');
    }
    classes.push('apos-modal--full-height');
  }
  if (props.modal.stacking) {
    classes.push(`apos-modal--stacking-${props.modal.stacking}`);
  }
  if (props.modal.busy) {
    classes.push('apos-modal--busy');
  }
  if (directionClass) {
    classes.push(directionClass);
  }

  return classes;
});

const innerClasses = computed(() => {
  const classes = [];
  if (props.modal.width) {
    classes.push(`apos-modal__inner--${props.modal.width}`);
  };

  if (props.modal.type === 'window') {
    classes.push('apos-window');
    if (props.modal.dragFrom === 'header') {
      classes.push('apos-window--drag-header');
    }
  };

  return classes;
});

const gridModifier = computed(() => {
  const hasLeftRail = hasSlot('leftRail');
  const hasRightRail = hasSlot('rightRail');

  if (hasLeftRail && hasRightRail) {
    return 'apos-modal__main--with-rails';
  }
  if (hasLeftRail && !hasRightRail) {
    return 'apos-modal__main--with-left-rail';
  }
  if (!hasLeftRail && hasRightRail) {
    return 'apos-modal__main--with-right-rail';
  }
  return false;
});

watch(triggerFocusRefresh, (newVal) => {
  if (shouldTrapFocus.value) {
    nextTick(trapFocus);
  }
});

onMounted(async () => {
  await nextTick();
  if (shouldTrapFocus.value) {
    await trapFocus();
  } else {
    renderingElements.value = false;
  }
  store.updateModalData(props.modalData.id, { modalEl: modalEl.value });

  if (isWindowModal.value && modalInnerEl.value) {
    await nextTick();
    // Use initialSize if provided, otherwise measure from DOM
    if (props.modal.initialSize) {
      size.value = {
        width: props.modal.initialSize.width || DEFAULT_WINDOW_SIZE.width,
        height: props.modal.initialSize.height || DEFAULT_WINDOW_SIZE.height
      };
    } else {
      const rect = modalInnerEl.value.getBoundingClientRect();
      size.value = {
        width: rect.width || DEFAULT_WINDOW_SIZE.width,
        height: rect.height || DEFAULT_WINDOW_SIZE.height
      };
    }
    setWindowPosition();
    window.addEventListener('resize', handleResize);
  }
});

// Watch for modal show/hide to update position
watch(() => props.modal.showModal, async (showModal) => {
  if (isWindowModal.value && showModal && modalInnerEl.value) {
    await nextTick();
    // Use initialSize if provided, otherwise measure from DOM
    if (props.modal.initialSize) {
      size.value = {
        width: props.modal.initialSize.width || DEFAULT_WINDOW_SIZE.width,
        height: props.modal.initialSize.height || DEFAULT_WINDOW_SIZE.height
      };
    } else {
      const rect = modalInnerEl.value.getBoundingClientRect();
      size.value = {
        width: rect.width || DEFAULT_WINDOW_SIZE.width,
        height: rect.height || DEFAULT_WINDOW_SIZE.height
      };
    }
    setWindowPosition();
  }
});

// Watch for switch to window modal (e.g. dock → window) and compute position
watch(isWindowModal, async (isWindow) => {
  if (isWindow && modalInnerEl.value) {
    await nextTick();
    // Use initialSize if provided, otherwise measure from DOM
    if (props.modal.initialSize) {
      size.value = {
        width: props.modal.initialSize.width || DEFAULT_WINDOW_SIZE.width,
        height: props.modal.initialSize.height || DEFAULT_WINDOW_SIZE.height
      };
    } else {
      const rect = modalInnerEl.value.getBoundingClientRect();
      size.value = {
        width: rect.width || DEFAULT_WINDOW_SIZE.width,
        height: rect.height || DEFAULT_WINDOW_SIZE.height
      };
    }
    setWindowPosition();
  }
});

// Watch for changes to initialSize (e.g. when switching to window mode)
watch(() => props.modal.initialSize, (newSize) => {
  if (isWindowModal.value && newSize) {
    size.value = {
      width: newSize.width || DEFAULT_WINDOW_SIZE.width,
      height: newSize.height || DEFAULT_WINDOW_SIZE.height
    };
    setWindowPosition();
  }
}, { deep: true });

function handleResize() {
  if (isWindowModal.value) {
    constrainPosition();
  }
}

onUnmounted(() => {
  cleanupDraggable();
  if (isWindowModal.value) {
    window.removeEventListener('resize', handleResize);
  }
});

// Handle Tab on keydown — before the browser moves focus.
// Handling Tab on keyup is too late: the browser has already moved focus,
// so the cycling logic sees the wrong activeElement.
//
// We also recompute the focusable list here on every Tab, scoped to
// modalEl, instead of relying on the snapshot taken at trapFocus() time.
function onKeydownTab(event) {
  if (!shouldTrapFocus.value) {
    return;
  }
  if (!store.isOnTop(modalEl.value)) {
    return;
  }
  if (event.target?.nodeName?.toLowerCase() === 'textarea') {
    return;
  }
  // Windows above every modal and window triggers join the cycle
  const groups = getStackedFocusGroups(modalEl.value);
  if (groups) {
    cycleAcrossGroups(event, groups);
    return;
  }
  // Skip visually hidden elements when cycling — but only here, not in
  // trapFocus. Initial focus runs while `renderingElements` is still true,
  // which puts the content under display:none and makes every candidate's
  // offsetParent null.
  const elements = getFocusableElements(modalEl.value)
    .filter(el => el.offsetParent !== null && !el.closest('[inert]'));
  // Keep the store snapshot consistent for other consumers.
  store.updateModalData(props.modalData.id, { elementsToFocus: elements });
  cycleElementsToFocus(event, elements);
}

function onKeyup(event) {
  if (!store.isOnTop(modalEl.value)) {
    return;
  }

  if (event.key === 'Escape') {
    // Don't confuse escape key handlers in other modal layers etc.
    event.stopPropagation();

    close();
  }
}

async function onEnter() {
  // For window modals, calculate position before showing so the modal
  // appears in the correct place (avoids flash from 0,0).
  if (isWindowModal.value) {
    setWindowPosition();
  }
  emit('show-modal');

  await nextTick();
  emit('ready');
}

function onLeave() {
  store.remove(props.modalData.id);
  focusLastModalFocusedElement();
  emit('no-modal');
}

function captureFocus(e) {
  storeFocusedElement(e);
  store.updateModalData(props.modalData.id, { focusedElement: e.target });
}

function getFocusableElements(rootEl) {
  if (!rootEl) {
    return [];
  }
  return [ ...rootEl.querySelectorAll(focusableSelector) ];
}

async function trapFocus() {
  if (modalEl?.value) {
    const elementsToFocus = getFocusableElements(modalEl.value);

    store.updateModalData(props.modalData.id, { elementsToFocus });

    const firstElementToFocus = findPriorityElementOrFirst(elementsToFocus);
    const foundPriorityElement = firstElementToFocus?.hasAttribute('data-apos-focus-priority');

    // Components render at various times and can't be counted on to be available on
    // modal's mount. Update the trap focus list until a data-apos-focus-priority element
    // is found or the retry limit is reached
    if (
      !foundPriorityElement &&
      findPriorityFocusElementRetryMax.value > currentPriorityFocusElementRetry.value
    ) {
      await new Promise(resolve => setTimeout(resolve, 50));
      currentPriorityFocusElementRetry.value++;
      await trapFocus();
      return;
    }
    renderingElements.value = false;
    await nextTick();
    focusElement(props.modalData.focusedElement, firstElementToFocus);
  }
}

function close() {
  if (store.isOnTop(modalEl.value)) {
    emit('esc');
  }
}

// A window modal grows to `width` when it is narrower, for content that
// needs the room
function widenWindow(width) {
  if (isWindowModal.value) {
    widen(width);
  }
}

defineExpose({
  widen: widenWindow
});
</script>

<style lang="scss" scoped>
  // NOTE: Transition timings below are set to match the wrapper transition
  // timing in the template to coordinate the inner and overlay animations.
  .apos-modal__inner {
    z-index: $z-index-modal;
    position: fixed;
    inset: $spacing-base $spacing-base $spacing-base $spacing-base;
    display: flex;
    overflow: hidden;
    flex-direction: column;
    height: calc(100vh - $spacing-base * 2);
    border-radius: var(--a-border-radius);
    background-color: var(--a-background-primary);
    border: 1px solid var(--a-base-9);
    color: var(--a-text-primary);

    @include media-up(lap) {
      inset: $spacing-double $spacing-double $spacing-double $spacing-double;
      height: calc(100vh - #{$spacing-double * 2});
    }

    .apos-modal--slide & {
      position: fixed;
      top: 0;
      bottom: 0;
      width: 100%;
      height: 100vh;
      transition: transform 200ms ease;
      transform: translateX(0);
      border-radius: 0;

      @include media-up(hands-wide) {
        max-width: 540px;
      }
    }

    .apos-modal--origin-right & {
      inset-inline: auto 0;
    }

    .apos-modal--origin-left & {
      inset-inline: 0 auto;
    }

    &.apos-modal__inner--two-thirds {
      @include media-up(hands-wide) {
        max-width: 66%;
      }
    }

    &.apos-modal__inner--half {
      @include media-up(hands-wide) {
        max-width: 50%;
      }
    }

    &.apos-modal__inner--full {
      @include media-up(hands-wide) {
        max-width: 100%;
      }
    }

    &.slide-left-enter-from,
    &.slide-left-leave-to {
      transform: translateX(100%);
    }

    &.slide-right-enter-from,
    &.slide-right-leave-to {
      transform: translateX(-100%);
    }

    .apos-modal--overlay & {
      transform: scale(1);
      transition: opacity 200ms ease, transform 200ms ease;
    }

    &.fade-enter-from,
    &.fade-leave-to {
      opacity: 0;
      transform: scale(0.95);
    }
  }

  // A slide modal comes from its own side, so in an RTL admin UI, where the
  // side of the `right` origin is the start side, it mirrors
  :global(.apos-rtl .apos-modal__inner.slide-left-enter-from),
  :global(.apos-rtl .apos-modal__inner.slide-left-leave-to) {
    transform: translateX(-100%);
  }

  :global(.apos-rtl .apos-modal__inner.slide-right-enter-from),
  :global(.apos-rtl .apos-modal__inner.slide-right-leave-to) {
    transform: translateX(100%);
  }

  .apos-modal--stacking-top .apos-modal__inner,
  .apos-modal--stacking-top .apos-modal__overlay {
    z-index: $z-index-window-top;
  }

  .apos-modal--window {
    // Default dimensions are set via inline styles from DEFAULT_WINDOW_SIZE constant
    .apos-modal__inner {
      border-radius: 10px;
    }

    .apos-modal__inner.apos-window--resizing {
      outline: 2px solid var(--a-base-5);
      outline-offset: -2px;
    }

    .apos-window--drag-header .apos-modal__header {
      cursor: grab;
      user-select: none;
    }

    .apos-modal__header__main {
      padding: 2.5px 10px 0;
      border-top: 1px solid var(--a-base-9);
    }

    .apos-modal__heading {
      font-size: var(--a-type-label);
    }

    .apos-modal__controls--secondary {
      margin-inline-end: 10px;
    }

    :deep(.apos-modal__body) {
      padding: 15px 12.5px;
    }

    :deep(.apos-modal__footer__inner) {
      padding: 10px 10px 12.5px;
    }
  }

  .apos-modal--full-height .apos-modal__inner {
    height: 100%;
  }

  .apos-modal__content {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .apos-modal__main {
    display: grid;
    flex-grow: 1;
    overflow-y: auto;
    transition: grid-template-columns 200ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  .apos-modal__overlay {
    z-index: $z-index-modal;
    position: fixed;
    inset: 0;
    background-color: var(--a-overlay-modal);

    &--transparent {
      background-color: transparent;
    }

    &.slide-left-enter-from,
    &.slide-left-leave-to,
    &.slide-right-enter-from,
    &.slide-right-leave-to,
    &.fade-enter-from,
    &.fade-leave-to {
      opacity: 0;
    }
  }

  .apos-modal__footer {
    z-index: $z-index-base;
    position: relative;

    &::before {
      content: '';
      z-index: $z-index-base;
      position: absolute;
      top: 0;
      inset-inline-start: 0;
      display: block;
      width: 100%;
      height: 0;
      box-shadow: var(--a-box-shadow);
    }
  }

  .apos-modal__footer__inner,
  .apos-modal__header__main {
    display: flex;
    align-items: center;
    padding: $spacing-double;
    line-height: var(--a-line-base);
  }

  .apos-modal__header__main {
    border-bottom: 1px solid var(--a-base-9);
  }

  .apos-modal__footer__inner {
    z-index: $z-index-default;
    position: relative;
    justify-content: space-between;
    padding: 20px;
    background-color: var(--a-white);
  }

  .apos-modal__controls--header,
  .apos-modal__controls--primary,
  .apos-modal__controls--secondary {
    display: flex;
    align-items: center;
  }

  .apos-modal__controls--header {
    flex-grow: 1;
    justify-content: flex-end;
  }

  :deep(.apos-modal__controls--primary) {
    & > .apos-button__wrapper,
    & > .apos-context-menu {
      margin-inline: 7.5px;
    }
  }

  .apos-modal__locale {
    margin-inline-end: $spacing-double;
  }

  .apos-modal__heading {
    @include type-title;

    & {
      margin: 0;
    }
  }

  .apos-modal__controls--secondary {
    margin-inline-end: 20px;
  }

  .apos-modal__main--with-rails {
    grid-template-columns: 15% 1fr minmax(200px, 10%);

    @include media-up(lap) {
      grid-template-columns: 15% 1fr minmax(250px, $modal-rail-right-w);
    }

    &:has(> .apos-modal__rail--collapsed) {
      grid-template-columns: $modal-rail-collapsed-w 1fr minmax(200px, 10%);

      @include media-up(lap) {
        grid-template-columns: $modal-rail-collapsed-w 1fr minmax(250px, $modal-rail-right-w);
      }
    }
  }

  .apos-modal__main--with-left-rail {
    grid-template-columns: 22% 78%;

    &:has(> .apos-modal__rail--collapsed) {
      grid-template-columns: $modal-rail-collapsed-w 1fr;
    }
  }

  .apos-modal__main--with-right-rail {
    grid-template-columns: 78% $modal-rail-right-w;
  }

  .apos-modal--busy .apos-modal__inner {
    $height: 190px;

    top: 50%;
    bottom: -50%;
    display: flex;
    align-items: center;
    justify-content: center;
    height: $height;
    text-align: center;
    transform: translateY(math.div($height, 2) * -1);
  }

  .apos-modal__busy-text {
    margin-bottom: $spacing-triple;
    font-size: var(--a-type-heading);
  }
</style>
