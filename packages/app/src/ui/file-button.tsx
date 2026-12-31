import type { ComponentProps, ReactNode } from "react";
import { type Button, buttonVariants } from "./button.tsx";

interface Props extends Pick<ComponentProps<typeof Button>, "variant" | "size" | "title"> {
  accept: string;
  onFile: (file: File) => void;
  children: ReactNode;
}

/** A button that asks for a file. */
export function FileButton({ accept, title, onFile, children, ...look }: Props) {
  return (
    <label
      title={title}
      className={buttonVariants({ ...look, className: "cursor-pointer focus-within:ring-[3px]" })}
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
