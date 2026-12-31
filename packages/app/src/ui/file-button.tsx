import type { ComponentProps, ReactNode } from "react";
import { cn } from "cn";
import { type Button, buttonVariants } from "./button.tsx";

interface Props extends Pick<
  ComponentProps<typeof Button>,
  "variant" | "size" | "title" | "className"
> {
  accept: string;
  onFile: (file: File) => void;
  children: ReactNode;
}

/** A button that asks for a file. */
export function FileButton({ accept, title, onFile, children, className, ...look }: Props) {
  return (
    <label
      title={title}
      className={cn(buttonVariants(look), "cursor-pointer focus-within:ring-[3px]", className)}
    >
      {children}
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={({ target }) => {
          if (target.files?.[0]) onFile(target.files[0]);
          target.value = "";
        }}
      />
    </label>
  );
}
