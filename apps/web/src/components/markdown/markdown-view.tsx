import { ClickableLinkPlugin } from "@lexical/react/LexicalClickableLinkPlugin";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";

import { cn } from "@/lib/utils";
import { markdownConfig } from "./markdown-config";
import { MentionLinks, type Mentions } from "./mentions";

export function MarkdownView({
  markdown,
  className,
  mentions,
}: {
  markdown: string;
  className?: string;
  mentions?: Mentions;
}) {
  return (
    <LexicalComposer
      key={markdown}
      initialConfig={markdownConfig({ namespace: "MarkdownView", markdown, editable: false })}
    >
      <div>
        <RichTextPlugin
          contentEditable={<ContentEditable className={cn("outline-none", className)} />}
          ErrorBoundary={LexicalErrorBoundary}
        />
      </div>
      {mentions && <MentionLinks mentions={mentions} />}
      <ClickableLinkPlugin newTab />
    </LexicalComposer>
  );
}
