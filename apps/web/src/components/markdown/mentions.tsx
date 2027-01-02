import type { TriggerFn } from "@lexical/react/LexicalTypeaheadMenuPlugin";
import type { EditorState } from "lexical";

import { $createLinkNode, LinkNode } from "@lexical/link";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { LexicalTypeaheadMenuPlugin, MenuOption } from "@lexical/react/LexicalTypeaheadMenuPlugin";
import { Array, Option, pipe } from "effect";
import { $createTextNode, $nodesOfType } from "lexical";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { matchesMention } from "./mention-search";

export interface Mention {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
}

export interface Mentions {
  readonly links: { prefix: string; urlOf: (id: string) => string };
  readonly options: ReadonlyArray<Mention>;
  readonly onChange: (ids: string[]) => void;
  readonly onOpen: (id: string) => void;
}

export function MentionLinks({ mentions }: { mentions: Mentions }) {
  const [editor] = useLexicalComposerContext();
  const {
    onChange,
    onOpen,
    options,
    links: { prefix, urlOf },
  } = mentions;
  useEffect(() => {
    const ids = new globalThis.Map(
      Array.map(options, (option) => [urlOf(option.id), option.id] as const),
    );
    const report = (state: EditorState) =>
      state.read(() => {
        const found = pipe(
          $nodesOfType(LinkNode),
          Array.map((link) => Option.fromNullishOr(ids.get(link.getURL()))),
          Array.getSomes,
          Array.dedupe,
        );

        onChange(found);
      });

    report(editor.getEditorState());

    return editor.registerUpdateListener(({ editorState, dirtyElements }) => {
      if (dirtyElements.size) {
        report(editorState);
      }
    });
  }, [editor, options, onChange, urlOf]);
  useEffect(() => {
    const open = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) {
        return;
      }

      const href = event.target.closest("a")?.getAttribute("href");
      if (!href?.startsWith(prefix)) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const mention = Array.findFirst(options, (item) => urlOf(item.id) === href);
      if (Option.isSome(mention)) {
        onOpen(mention.value.id);
      }
    };

    return editor.registerRootListener((root, previous) => {
      previous?.removeEventListener("click", open, true);
      root?.addEventListener("click", open, true);
    });
  }, [editor, onOpen, options, prefix, urlOf]);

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

export function MentionPicker({ mentions }: { mentions: Mentions }) {
  const {
    options,
    links: { urlOf },
  } = mentions;
  const [query, setQuery] = useState(Option.none<string>());
  const choices = useMemo(
    () =>
      Option.match(query, {
        onNone: () => [],
        onSome: (query) =>
          pipe(
            options,
            Array.filter((mention) => matchesMention(mention, query)),
            Array.map((item) => new Choice(item)),
          ),
      }),
    [options, query],
  );

  return (
    <LexicalTypeaheadMenuPlugin
      triggerFn={trigger}
      options={choices}
      onQueryChange={(next) => setQuery(Option.fromNullishOr(next))}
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
        anchor.current && Array.isArrayNonEmpty(choices)
          ? createPortal(
              <div className="max-h-60 w-64 overflow-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-lg">
                {Array.map(choices, (choice, index) => (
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
