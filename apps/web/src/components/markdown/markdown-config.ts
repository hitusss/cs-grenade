import type { InitialConfigType } from "@lexical/react/LexicalComposer";

import { LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import {
  $convertFromMarkdownString,
  BOLD_ITALIC_STAR,
  BOLD_STAR,
  HEADING,
  INLINE_CODE,
  ITALIC_STAR,
  LINK,
  ORDERED_LIST,
  QUOTE,
  STRIKETHROUGH,
  UNORDERED_LIST,
  type Transformer,
} from "@lexical/markdown";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";

/**
 * The Markdown the editor reads and writes: headings, quotes, lists, links and text
 * styles. Anything else, such as raw HTML, stays plain text.
 */
export const markdownTransformers: Array<Transformer> = [
  HEADING,
  QUOTE,
  UNORDERED_LIST,
  ORDERED_LIST,
  BOLD_ITALIC_STAR,
  BOLD_STAR,
  ITALIC_STAR,
  STRIKETHROUGH,
  INLINE_CODE,
  LINK,
];

const theme = {
  paragraph: "mb-2 last:mb-0",
  heading: {
    h1: "mb-2 text-lg font-bold",
    h2: "mb-2 text-base font-bold",
    h3: "mb-1 font-semibold",
    h4: "mb-1 font-semibold",
    h5: "mb-1 font-semibold",
    h6: "mb-1 font-semibold",
  },
  quote: "mb-2 border-l-2 border-border pl-3 text-muted-foreground",
  list: {
    ul: "mb-2 list-disc pl-5 last:mb-0",
    ol: "mb-2 list-decimal pl-5 last:mb-0",
    nested: { listitem: "list-none" },
  },
  link: "text-primary underline underline-offset-2",
  text: {
    bold: "font-bold",
    italic: "italic",
    strikethrough: "line-through",
    code: "rounded bg-muted px-1 font-mono text-[0.9em]",
  },
};

export const markdownConfig = (
  namespace: string,
  markdown: string,
  editable: boolean,
): InitialConfigType => ({
  namespace,
  theme,
  editable,
  nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode],
  editorState: () => $convertFromMarkdownString(markdown, markdownTransformers),
  onError: (error) => {
    throw error;
  },
});
