import { $createLinkNode, LinkNode } from "@lexical/link";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  LexicalTypeaheadMenuPlugin,
  MenuOption,
  type TriggerFn,
} from "@lexical/react/LexicalTypeaheadMenuPlugin";
import { $createTextNode, $nodesOfType, type EditorState } from "lexical";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

export interface Mention {
  id: string;
  name: string;
  detail: string;
}

export interface Mentions {
  options: readonly Mention[];
  onChange: (ids: string[]) => void;
  onOpen: (id: string) => void;
}

const prefix = "#grenade-lineup-";
const urlOf = (id: string) =>
  prefix + encodeURIComponent(id).replaceAll("(", "%28").replaceAll(")", "%29");

export function MentionLinks({ mentions }: { mentions: Mentions }) {
  const [editor] = useLexicalComposerContext();
  const { onChange, onOpen, options } = mentions;
  useEffect(() => {
    const ids = new Map(options.map((option) => [urlOf(option.id), option.id]));
    const report = (state: EditorState) =>
      state.read(() => {
        const found = new Set<string>();
        for (const link of $nodesOfType(LinkNode)) {
          const id = ids.get(link.getURL());
          if (id !== undefined) found.add(id);
        }
        onChange([...found]);
      });
    report(editor.getEditorState());
    return editor.registerUpdateListener(({ editorState, dirtyElements }) => {
      if (dirtyElements.size) report(editorState);
    });
  }, [editor, options, onChange]);
  useEffect(() => {
    const open = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const href = event.target.closest("a")?.getAttribute("href");
      if (!href?.startsWith(prefix)) return;
      event.preventDefault();
      event.stopPropagation();
      const option = options.find((item) => urlOf(item.id) === href);
      if (option) onOpen(option.id);
    };
    return editor.registerRootListener((root, previous) => {
      previous?.removeEventListener("click", open, true);
      root?.addEventListener("click", open, true);
    });
  }, [editor, onOpen, options]);
  return null;
}

const trigger: TriggerFn = (text) => {
  const match = /(?:^|\s)(@[^@\n]{0,100})$/.exec(text)?.[1];
  return match
    ? {
        leadOffset: text.length - match.length,
        matchingString: match.slice(1),
        replaceableString: match,
      }
    : null;
};

class Choice extends MenuOption {
  readonly mention: Mention;
  constructor(mention: Mention) {
    super(mention.id);
    this.mention = mention;
  }
}

export function MentionPicker({ options }: { options: readonly Mention[] }) {
  const [query, setQuery] = useState<string | null>(null);
  const choices = useMemo(
    () =>
      query === null
        ? []
        : options
            .filter((item) =>
              `${item.name} ${item.detail}`.toLowerCase().includes(query.toLowerCase()),
            )
            .map((item) => new Choice(item)),
    [options, query],
  );
  return (
    <LexicalTypeaheadMenuPlugin
      triggerFn={trigger}
      options={choices}
      onQueryChange={setQuery}
      anchorClassName="z-[1100]"
      onSelectOption={({ mention }, node, close) => {
        if (node) {
          const link = $createLinkNode(urlOf(mention.id)).append(
            $createTextNode(`@${mention.name}`),
          );
          node.replace(link);
          const space = $createTextNode(" ");
          link.insertAfter(space);
          space.selectEnd();
        }
        close();
      }}
      menuRenderFn={(anchor, { selectedIndex, setHighlightedIndex, selectOptionAndCleanUp }) =>
        anchor.current && choices.length
          ? createPortal(
              <div className="max-h-60 w-64 overflow-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-lg">
                {choices.map((choice, index) => (
                  <button
                    key={choice.key}
                    type="button"
                    ref={(el) => choice.setRefElement(el)}
                    className="flex w-full flex-col rounded px-2 py-1 text-left aria-selected:bg-accent"
                    role="option"
                    aria-selected={selectedIndex === index}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    onClick={() => selectOptionAndCleanUp(choice)}
                  >
                    {choice.mention.name}
                    <span className="text-xs text-muted-foreground">{choice.mention.detail}</span>
                  </button>
                ))}
              </div>,
              anchor.current,
            )
          : null
      }
    />
  );
}
