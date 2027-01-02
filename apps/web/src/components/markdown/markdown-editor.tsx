import type { EditorState, TextFormatType } from "lexical";
import type { LucideIcon } from "lucide-react";
import type { Mentions } from "./mentions";

import {
  $isListNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  ListNode,
  REMOVE_LIST_COMMAND,
} from "@lexical/list";
import { $convertToMarkdownString } from "@lexical/markdown";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { LexicalExtensionComposer } from "@lexical/react/LexicalExtensionComposer";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { $getNearestNodeOfType } from "@lexical/utils";
import { Array, Option, pipe } from "effect";
import { $getSelection, $isRangeSelection, FORMAT_TEXT_COMMAND } from "lexical";
import { BoldIcon, ItalicIcon, ListIcon, ListOrderedIcon, StrikethroughIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import { markdownExtension, markdownTransformers } from "./markdown-config";
import { MentionLinks, MentionPicker } from "./mentions";

export function MarkdownEditor({
  mentions,
  id,
  label,
  defaultValue,
  placeholder,
  invalid = false,
  onChange,
  onBlur,
  className,
}: {
  mentions?: Mentions;
  id?: string;
  label: string;
  defaultValue: string;
  placeholder: string;
  invalid?: boolean;
  onChange: (markdown: string) => void;
  onBlur?: () => void;
  className?: string;
}) {
  const [extension] = useState(() =>
    markdownExtension({ namespace: "MarkdownEditor", markdown: defaultValue, editable: true }),
  );

  return (
    <LexicalExtensionComposer extension={extension} contentEditable={null}>
      <div
        className={cn(
          "flex flex-col overflow-hidden rounded-md border border-input bg-input/20 transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30 dark:bg-input/30",
          invalid && "border-destructive ring-2 ring-destructive/20",
          className,
        )}
      >
        <Toolbar />
        <div className="relative min-h-28 text-sm">
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                id={id}
                aria-label={label}
                aria-invalid={invalid}
                aria-placeholder={placeholder}
                placeholder={
                  <p className="pointer-events-none absolute top-2 left-3 text-muted-foreground">
                    {placeholder}
                  </p>
                }
                className="min-h-28 px-3 py-2 outline-none"
                onBlur={onBlur}
              />
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
        </div>
      </div>
      {mentions && (
        <>
          <MentionLinks mentions={mentions} />
          <MentionPicker mentions={mentions} />
        </>
      )}
      <HistoryPlugin />
      <ListPlugin />
      <LinkPlugin />
      <MarkdownShortcutPlugin transformers={markdownTransformers} />
      <OnChangePlugin
        ignoreSelectionChange
        onChange={(state: EditorState) =>
          state.read(() => onChange($convertToMarkdownString(markdownTransformers)))
        }
      />
    </LexicalExtensionComposer>
  );
}

const textFormats: ReadonlyArray<{ format: TextFormatType; label: string; icon: LucideIcon }> = [
  { format: "bold", label: "Bold", icon: BoldIcon },
  { format: "italic", label: "Italic", icon: ItalicIcon },
  { format: "strikethrough", label: "Strikethrough", icon: StrikethroughIcon },
];

type ListType = "bullet" | "number";

interface SelectionFormat {
  readonly formats: ReadonlySet<TextFormatType>;
  readonly list: Option.Option<ListType>;
}

const isListType = (type: string): type is ListType => type === "bullet" || type === "number";

function useSelectionFormat() {
  const [editor] = useLexicalComposerContext();
  const [state, setState] = useState<SelectionFormat>({
    formats: new globalThis.Set(),
    list: Option.none(),
  });

  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) =>
        editorState.read(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) {
            return;
          }

          const formats = new globalThis.Set(
            pipe(
              textFormats,
              Array.map(({ format }) => format),
              Array.filter((format) => selection.hasFormat(format)),
            ),
          );
          const list = $getNearestNodeOfType(selection.anchor.getNode(), ListNode);

          setState({
            formats,
            list: $isListNode(list)
              ? Option.liftPredicate(list.getListType(), isListType)
              : Option.none(),
          });
        }),
      ),
    [editor],
  );

  return state;
}

function Toolbar() {
  const [editor] = useLexicalComposerContext();
  const { formats, list } = useSelectionFormat();

  const toggleList = (type: ListType) => {
    const insert = type === "bullet" ? INSERT_UNORDERED_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND;

    return editor.dispatchCommand(
      Option.contains(list, type) ? REMOVE_LIST_COMMAND : insert,
      undefined,
    );
  };

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex gap-0.5 border-b border-input bg-muted/40 p-1"
    >
      {Array.map(textFormats, ({ format, label, icon: Icon }) => (
        <Toggle
          key={format}
          size="sm"
          aria-label={label}
          title={label}
          pressed={formats.has(format)}
          onPressedChange={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, format)}
        >
          <Icon />
        </Toggle>
      ))}
      <Toggle
        size="sm"
        aria-label="Bulleted list"
        title="Bulleted list"
        pressed={Option.contains(list, "bullet")}
        onPressedChange={() => toggleList("bullet")}
      >
        <ListIcon />
      </Toggle>
      <Toggle
        size="sm"
        aria-label="Numbered list"
        title="Numbered list"
        pressed={Option.contains(list, "number")}
        onPressedChange={() => toggleList("number")}
      >
        <ListOrderedIcon />
      </Toggle>
    </div>
  );
}
