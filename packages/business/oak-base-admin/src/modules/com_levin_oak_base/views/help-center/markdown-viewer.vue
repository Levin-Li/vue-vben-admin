<script setup lang="ts">
import { onMounted } from 'vue';
import { MdPreview } from 'md-editor-v3';
import 'md-editor-v3/lib/preview.css';
import DOMPurify from 'dompurify';
import { helpHeadingId } from '../../help-markdown';
defineProps<{ content: string }>();
const emit = defineEmits<{ ready: [] }>();
onMounted(() => emit('ready'));
const headingId = ({ text }: { text: string }) => helpHeadingId(text);
function sanitize(html: string) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'a',
      'p',
      'br',
      'hr',
      'ul',
      'ol',
      'li',
      'strong',
      'b',
      'em',
      'i',
      'del',
      'pre',
      'code',
      'blockquote',
      'table',
      'thead',
      'tbody',
      'tr',
      'td',
      'th',
      'div',
      'span',
      'sup',
      'sub',
    ],
    ALLOWED_ATTR: ['href', 'title', 'id', 'start', 'class'],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:https:\/\/|#|\?doc=[\w-]+(?:#|$))/i,
  });
}
</script>
<template>
  <MdPreview
    :model-value="content"
    :sanitize="sanitize"
    :md-heading-id="headingId"
    no-mermaid
    no-katex
    no-highlight
  />
</template>
