import { ClickableLinkPlugin } from "@lexical/react/LexicalClickableLinkPlugin";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";

import { cn } from "@/lib/utils";
import { markdownConfig } from "./markdown-config";

export function MarkdownView({ markdown, className }: { markdown: string; className?: string }) {
  return (
    <LexicalComposer key={markdown} initialConfig={markdownConfig("MarkdownView", markdown, false)}>
      <div>
        <RichTextPlugin
          contentEditable={<ContentEditable className={cn("outline-none", className)} />}
          ErrorBoundary={LexicalErrorBoundary}
        />
      </div>
      <ClickableLinkPlugin newTab />
    </LexicalComposer>
  );
}
