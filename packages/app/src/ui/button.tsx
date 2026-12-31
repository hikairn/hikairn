import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type { ComponentProps } from "react";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium transition-all focus-ring focus-visible:border-ring [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline: "border bg-background hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline",
        floating: "floating hover:bg-accent aria-pressed:bg-selected data-[state=open]:bg-selected",
      },
      size: { default: "min-h-10 px-4 py-2 leading-snug has-[>svg]:px-3", icon: "size-10", small: "h-8 px-2.5 whitespace-nowrap pointer-coarse:h-10", large: "min-h-12 px-4 leading-snug", row: "w-full justify-start px-2 py-2 text-left" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({ className, variant, size, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

/** A button that only shows an icon, and says what it does to those who point at it or cannot see it. */
export const IconButton = ({ label, ...props }: ComponentProps<typeof Button> & { label: string }) =>
  <Button variant="ghost" size="icon" aria-label={label} title={label} {...props} />;
