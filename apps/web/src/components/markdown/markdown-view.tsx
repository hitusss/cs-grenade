import type { Mentions } from "./mentions";

import { ClickableLinkPlugin } from "@lexical/react/LexicalClickableLinkPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { LexicalExtensionComposer } from "@lexical/react/LexicalExtensionComposer";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { useMemo } from "react";

import { cn } from "@/lib/utils";
import { markdownExtension } from "./markdown-config";
import { MentionLinks } from "./mentions";

export function MarkdownView({
  markdown,
  className,
  mentions,
}: {
  markdown: string;
  className?: string;
  mentions?: Mentions;
}) {
  const extension = useMemo(
    () => markdownExtension({ namespace: "MarkdownView", markdown, editable: false }),
    [markdown],
  );

  return (
    <LexicalExtensionComposer key={markdown} extension={extension} contentEditable={null}>
      <div>
        <RichTextPlugin
          contentEditable={<ContentEditable className={cn("outline-none", className)} />}
          ErrorBoundary={LexicalErrorBoundary}
        />
      </div>
      {mentions && <MentionLinks mentions={mentions} />}
      <ClickableLinkPlugin newTab />
    </LexicalExtensionComposer>
  );
}
