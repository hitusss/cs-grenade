import type { VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import type { toggleVariants } from "@/components/ui/toggle";

import { cva } from "class-variance-authority";
import { Array, Option } from "effect";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

const solidGroup = "w-fit! overflow-hidden rounded-md bg-secondary shadow-sm";

const solidItem =
  "rounded-none! text-neutral-100 hover:bg-white/10 hover:text-neutral-100 data-pressed:bg-primary data-pressed:text-primary-foreground dark:data-pressed:text-neutral-100";

const segmentedControlVariants = cva("", {
  variants: {
    appearance: {
      icons: solidGroup,
      labels: solidGroup,
      outline: "",
    },
  },
});

const segmentedControlItemVariants = cva("", {
  variants: {
    appearance: {
      icons: [solidItem, "size-10 px-0!"],
      labels: [solidItem, "h-8 px-3"],
      outline: "data-pressed:bg-primary data-pressed:text-primary-foreground",
    },
  },
});

type Appearance = NonNullable<VariantProps<typeof segmentedControlVariants>["appearance"]>;

const toggleLooks = {
  icons: { variant: "default", size: "default" },
  labels: { variant: "default", size: "default" },
  outline: { variant: "outline", size: "sm" },
} as const satisfies globalThis.Record<Appearance, VariantProps<typeof toggleVariants>>;

export function SegmentedControl<A extends string>({
  id,
  label,
  options,
  disabledOptions = [],
  value,
  onChange,
  labels,
  render = (option) => labels[option],
  appearance,
  className,
}: {
  id?: string;
  label: string;
  options: ReadonlyArray<A>;
  disabledOptions?: ReadonlyArray<A>;
  value: A;
  onChange: (value: A) => void;
  labels: globalThis.Record<A, string>;
  render?: (option: A) => ReactNode;
  appearance: Appearance;
  className?: string;
}) {
  const look = toggleLooks[appearance];
  const pickedOption = (pressed: ReadonlyArray<string>) =>
    Array.findFirst(
      options,
      (option) => Array.contains(pressed, option) && !Array.contains(disabledOptions, option),
    );

  return (
    <ToggleGroup
      id={id}
      aria-label={label}
      variant={look.variant}
      size={look.size}
      spacing={0}
      value={[value]}
      onValueChange={(pressed: ReadonlyArray<string>) => {
        const next = pickedOption(pressed);
        if (Option.isSome(next)) {
          onChange(next.value);
        }
      }}
      className={cn(segmentedControlVariants({ appearance }), className)}
    >
      {Array.map(options, (option) => (
        <ToggleGroupItem
          key={option}
          value={option}
          disabled={Array.contains(disabledOptions, option)}
          aria-label={labels[option]}
          title={labels[option]}
          className={segmentedControlItemVariants({ appearance })}
        >
          {render(option)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
