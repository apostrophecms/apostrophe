<template>
  <div class="apos-copy-url">
    <input
      :id="id"
      ref="input"
      class="apos-copy-url__input"
      type="text"
      readonly
      :value="url"
      data-apos-test="copyUrlInput"
      @focus="$event.target.select()"
    >
    <a
      href=""
      class="apos-copy-url__link"
      data-apos-test="copyUrlLink"
      @click.prevent="copy"
    >
      <LinkVariant
        class="apos-copy-url__icon"
        :title="$t(label)"
        :size="16"
      />
      &nbsp;{{ $t(copied ? 'apostrophe:copied' : label) }}
    </a>
  </div>
</template>

<script>
import LinkVariant from '@apostrophecms/vue-material-design-icons/LinkVariant.vue';

// How long the link says "Copied", in milliseconds
const COPIED_FOR = 2000;

// A read-only URL with a link that copies it to the clipboard
export default {
  name: 'AposCopyUrl',
  components: {
    LinkVariant
  },
  props: {
    url: {
      type: String,
      required: true
    },
    // For a label elsewhere that names the URL
    id: {
      type: String,
      default: null
    },
    label: {
      type: String,
      default: 'apostrophe:copy'
    }
  },
  data() {
    return {
      copied: false
    };
  },
  unmounted() {
    clearTimeout(this.copiedTimer);
  },
  methods: {
    async copy() {
      try {
        await navigator.clipboard.writeText(this.url);
      } catch (e) {
        // No clipboard access (an http:// site, say): select the URL so the
        // user can copy it themselves
        this.$refs.input.select();
        return;
      }
      this.copied = true;
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => {
        this.copied = false;
      }, COPIED_FOR);
    }
  }
};
</script>

<style lang="scss" scoped>
.apos-copy-url__input {
  @include type-base;

  & {
    box-sizing: border-box;
    width: 100%;
    padding: 5px;
    border: 1px solid var(--a-base-8);
    border-radius: var(--a-border-radius);
    background-color: var(--a-base-9);
  }
}

.apos-copy-url__icon {
  height: 16px;
}

.apos-copy-url__link {
  @include type-base;

  & {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    margin-top: $spacing-double;
    color: var(--a-primary);
    text-decoration: none;
    font-weight: var(--a-weight-bold);
  }
}
</style>
