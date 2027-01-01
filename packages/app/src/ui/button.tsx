import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { type ComponentProps, useState } from "react";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium transition-all focus-ring disabled:pointer-events-none disabled:opacity-50 focus-visible:border-ring [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline:
          "border bg-background hover:bg-muted hover:text-foreground dark:bg-border/30 dark:hover:bg-border/50",
        secondary: "bg-muted text-foreground hover:bg-muted/80",
        ghost: "hover:bg-muted hover:text-foreground dark:hover:bg-muted/50",
        link: "link text-primary",
        floating: "floating hover:bg-muted aria-pressed:bg-selected aria-expanded:bg-selected",
      },
      size: {
        default: "min-h-10 px-4 py-2 leading-snug has-[>svg]:px-3",
        icon: "size-10",
        small: "h-(--small) px-2 whitespace-nowrap",
        large: "min-h-12 px-4 leading-snug",
        row: "w-full justify-start px-2 py-2 text-left focus-visible:ring-inset",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

/** A ring that opens around an icon alone. */
const RING =
  "relative after:absolute after:inset-0 after:animate-ring after:rounded-full after:border-2 after:border-current";

/**
 * Its icon bounces when it does something. When it opens something, which it then tells as
 * `aria-expanded`, this is answer enough.
 */
export function Button({
  className,
  variant,
  size,
  onClick,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  const [moving, setMoving] = useState(false);
  return (
    <button
      className={cn(
        buttonVariants({ variant, size, className }),
        moving && ["[&_svg]:animate-pop", size === "icon" && RING],
      )}
      onClick={(event) => {
        if (!event.currentTarget.hasAttribute("aria-expanded")) setMoving(true);
        onClick?.(event);
      }}
      onAnimationEnd={() => setMoving(false)}
      {...props}
    />
  );
}

/** A small button that stays pressed while what it names is chosen, for any number of them. */
export const Chip = (props: ComponentProps<typeof Button>) => (
  <Button
    variant="outline"
    size="small"
    className="text-foreground aria-pressed:bg-selected"
    {...props}
  />
);

/**
 * A button that only shows an icon, and says what it does to those who point at it or cannot see
 * it.
 */
export const IconButton = ({
  label,
  ...props
}: ComponentProps<typeof Button> & { label: string }) => (
  <Button variant="ghost" size="icon" aria-label={label} title={label} {...props} />
);
