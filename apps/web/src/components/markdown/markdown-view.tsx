import { ClickableLinkPlugin } from "@lexical/react/LexicalClickableLinkPlugin";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";

import { cn } from "@/lib/utils";
import { markdownConfig } from "./markdown-config";

/** Shows Markdown written in a `MarkdownEditor`, the way it looked there. */
export function MarkdownView({ markdown, className }: { markdown: string; className?: string }) {
  return (
    // Keyed, since the editor reads its content only when it's created.
    <LexicalComposer key={markdown} initialConfig={markdownConfig("MarkdownView", markdown, false)}>
      <RichTextPlugin
        contentEditable={<ContentEditable className={cn("outline-none", className)} />}
        ErrorBoundary={LexicalErrorBoundary}
      />
      <ClickableLinkPlugin newTab />
    </LexicalComposer>
  );
}
