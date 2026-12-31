interface Props {
  children: string;
  /** The widest texts that it can become. */
  widest: string[];
}

/**
 * A text that changes while something is chosen, and always takes the same room, so nothing moves
 * around it.
 */
export function Steady({ children, widest }: Props) {
  return (
    <span className="grid justify-items-end tabular-nums *:[grid-area:1/1]">
      {widest.map((text) => (
        <span key={text} aria-hidden className="invisible">
          {text}
        </span>
      ))}
      <span>{children}</span>
    </span>
  );
}
