<template>
  <div
    class="apos-assistant-image-ask"
    role="group"
    :aria-label="$t('aposAssistant:assistantNewImage')"
    data-apos-test="assistant-image-ask"
  >
    <button
      v-if="candidate"
      type="button"
      class="apos-assistant-image-ask__view"
      :aria-label="$t('aposAssistant:assistantViewImageLarger')"
      :title="$t('aposAssistant:assistantViewImageLarger')"
      data-apos-test="assistant-image-ask-candidate"
      @click="zoom"
    >
      <img
        class="apos-assistant-image-ask__image"
        :style="imageStyle"
        :src="getFileUrl(chatId, candidate._id, 'preview')"
        alt=""
        decoding="async"
      >
    </button>
    <p
      v-if="replaces"
      class="apos-assistant-image-ask__replaces"
      data-apos-test="assistant-image-ask-replaces"
    >
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M19,19H5V5H19M19,3H5A2,2 0 0,0 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5A2,2 0 0,0 19,3M13.96,12.29L11.21,15.83L9.25,13.47L6.5,17H17.5L13.96,12.29Z" />
      </svg>
      <span>{{ $t('aposAssistant:assistantReplacesInMedia', { title: replaces.title }) }}</span>
    </p>
    <div class="apos-assistant-image-ask__actions">
      <button
        type="button"
        class="apos-assistant-image-ask__button apos-assistant-image-ask__button--accept"
        :disabled="sending || !candidate"
        data-apos-test="assistant-image-ask-use"
        @click="answer({ action: 'use', candidate: candidate._id })"
      >
        {{ $t('aposAssistant:assistantAccept') }}
      </button>
      <button
        type="button"
        class="apos-assistant-image-ask__button"
        :disabled="sending"
        data-apos-test="assistant-image-ask-cancel"
        @click="answer({ action: 'cancel' })"
      >
        {{ $t('apostrophe:cancel') }}
      </button>
    </div>
    <p
      class="apos-assistant-image-ask__hint"
      data-apos-test="assistant-image-ask-hint"
    >
      {{ $t('aposAssistant:assistantRefineHint') }}
    </p>
  </div>
</template>

<script setup>
import {
  computed, inject, onBeforeUnmount, onMounted
} from 'vue';
import { useAssistantStore } from '../stores/assistant.js';
import { getFileUrl } from '../lib/attachments.js';

// A generated image, at the end of the thread: Accept saves it to Media,
// Cancel ends the ask, and while it shows it holds the composer, whose
// text refines it (`takeComposer` in the store). Nothing reaches Media
// before Accept
const props = defineProps({
  chatId: {
    type: String,
    required: true
  },
  // The stored ask: `{ callId, payload: { candidates, replaces } }`
  ask: {
    type: Object,
    required: true
  }
});

const $t = inject('i18n');
const store = useAssistantStore();
const candidate = computed(() => props.ask.payload.candidates?.[0] || null);
const replaces = computed(() => props.ask.payload.replaces || null);
const sending = computed(() => store.isPending(props.chatId, 'answer') ||
  store.isPending(props.chatId, 'stop'));
// At most half the chat window tall, its size known before it loads, so
// the thread scrolls to its end once
const imageStyle = computed(() => {
  const { width, height } = candidate.value || {};
  if (!width || !height) {
    return null;
  }
  return {
    aspectRatio: `${width} / ${height}`,
    width: `min(100%, calc(50cqh * ${width / height}))`
  };
});

// The composer says how to change the image, and sends it as Refine
onMounted(() => store.takeComposer(props.chatId, {
  callId: props.ask.callId,
  label: 'aposAssistant:assistantRefineLabel',
  placeholder: 'aposAssistant:assistantRefinePlaceholder',
  sendLabel: 'aposAssistant:assistantRefine',
  submit: notes => store.answer(props.chatId, props.ask.callId, {
    action: 'refine',
    notes,
    candidate: candidate.value._id
  })
}));
onBeforeUnmount(() => store.releaseComposer(props.chatId, props.ask.callId));

function zoom() {
  apos.modal.execute('AposAssistantLightbox', {
    src: getFileUrl(props.chatId, candidate.value._id, 'preview'),
    alt: $t('aposAssistant:assistantNewImage')
  });
}

// Accept or Cancel: notes typed and not sent go with the image
function answer(value) {
  if (!sending.value) {
    store.dropAskDraft(props.ask.callId);
    store.answer(props.chatId, props.ask.callId, value);
  }
}
</script>

<style lang="scss" scoped>
  .apos-assistant-image-ask {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .apos-assistant-image-ask__view {
    @include apos-button-reset();

    & {
      display: block;
      width: 100%;
      cursor: zoom-in;
    }

    &:focus-visible {
      outline: none;
    }

    &:focus-visible .apos-assistant-image-ask__image {
      outline: 1px solid var(--a-primary);
      outline-offset: 2px;
    }
  }

  .apos-assistant-image-ask__image {
    display: block;
    max-width: 100%;
    max-height: 50cqh;
    border-radius: var(--a-border-radius-large);
    background-color: var(--a-base-9);
  }

  .apos-assistant-image-ask__replaces {
    @include type-small;

    & {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      color: var(--a-base-2);
      line-height: var(--a-line-base);
    }

    svg {
      flex-shrink: 0;
      width: 14px;
      height: 14px;
    }
  }

  .apos-assistant-image-ask__actions {
    display: flex;
    gap: 6px;
  }

  .apos-assistant-image-ask__button {
    @include apos-button-reset();
    @include type-base;

    & {
      box-sizing: border-box;
      flex: 1 1 0;
      padding: 6px 10px;
      border: 1px solid var(--a-base-7);
      color: var(--a-text-primary);
      text-align: center;
      transition: background-color 200ms, border-color 200ms;
      line-height: var(--a-line-tall);
      border-radius: var(--a-border-radius);
      background-color: var(--a-base-10);
    }

    &:hover:not(:disabled) {
      border-color: var(--a-base-5);
      background-color: var(--a-base-9);
    }

    &:focus-visible {
      outline: 1px solid var(--a-primary);
      outline-offset: 2px;
    }

    &:disabled {
      opacity: 0.6;
      cursor: default;
    }
  }

  .apos-assistant-image-ask__button--accept {
    & {
      border-color: var(--a-primary);
      color: var(--a-white);
      background-color: var(--a-primary);
    }

    &:hover:not(:disabled) {
      border-color: var(--a-primary-dark-10);
      background-color: var(--a-primary-dark-10);
    }
  }

  .apos-assistant-image-ask__hint {
    @include type-small;

    & {
      margin: 0;
      color: var(--a-base-2);
      line-height: var(--a-line-base);
    }
  }
</style>
