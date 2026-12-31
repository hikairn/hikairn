import { onPhone } from "../data/phone.ts";
import { buttonVariants } from "../ui/button.tsx";
import { INPUT } from "../ui/input.tsx";

/** Clerk puts shadows and shines on its buttons and its fields, and grays its texts. */
const flat = "text-foreground shadow-none";

/** Gives the window to sign in the look of the app, from the same components and in both themes. */
export const look = {
  // For the classes under it to win over those of Clerk.
  cssLayerName: "components",
  variables: {
    colorPrimary: "var(--primary)",
    colorPrimaryForeground: "var(--primary-foreground)",
    colorBackground: "var(--background)",
    colorForeground: "var(--foreground)",
    colorMuted: "var(--muted)",
    colorMutedForeground: "var(--muted-foreground)",
    colorInput: "var(--background)",
    colorInputForeground: "var(--foreground)",
    colorNeutral: "var(--foreground)",
    colorModalBackdrop: "rgb(0 0 0 / 0.4)",
    borderRadius: "var(--radius)",
    fontFamily: "inherit",
    fontSize: {
      xs: "var(--text-xs)",
      sm: "var(--text-xs)",
      md: "var(--text-sm)",
      lg: "var(--text-base)",
      xl: "var(--text-xl)",
    },
  },
  elements: {
    modalContent: "m-auto py-edge",
    cardBox: "floating border-0",
    card: "rounded-none border-0 shadow-none",
    headerTitle: "font-semibold",
    footer: "bg-none bg-background",
    footerActionLink: buttonVariants({ variant: "link" }),
    formButtonPrimary: `${buttonVariants()} shadow-none after:hidden`,
    formButtonReset: buttonVariants({ variant: "ghost" }),
    formFieldInput: `${INPUT} ${flat}`,
    formFieldInputGroup: "border-0 shadow-none",
    socialButtonsBlockButton: `${buttonVariants({ variant: "outline" })} ${flat}`,
    // Google refuses to open in a page that an app shows.
    ...(onPhone && { socialButtons: "hidden", dividerRow: "hidden" }),
  },
};
