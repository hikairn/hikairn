import { onPhone } from "../data/phone.ts";
import { buttonVariants } from "../ui/button.tsx";
import { INPUT } from "../ui/input.tsx";

/** Clerk puts shadows on its buttons and its fields, and grays its texts. */
const flat = "text-foreground shadow-none";
const outline = `${buttonVariants({ variant: "outline" })} ${flat}`;
const link = buttonVariants({ variant: "link" });
const small = buttonVariants({ variant: "ghost", size: "small" });
/** What asks something inside a page. */
const inset = "rounded-md border bg-background shadow-none";

/** Gives the windows of Clerk the look of the app, from the same components and in both themes. */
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
    modalContent: "m-auto h-auto py-edge",
    // The profile is the window with a scroll box. It grows with what it holds, from a height that
    // goes with its width.
    cardBox:
      "floating border-0 has-[.cl-scrollBox]:h-auto has-[.cl-scrollBox]:min-h-[min(30rem,100dvh-2*var(--spacing-edge))] has-[.cl-scrollBox]:max-h-[calc(100dvh-2*var(--spacing-edge))] has-[.cl-scrollBox]:max-w-[min(40rem,calc(100vw-2*var(--spacing-side)))]",
    headerTitle: "font-semibold",
    card: "rounded-none border-0 shadow-none",
    footer: "bg-none bg-background",
    popoverBox: "floating border-0",
    navbar: "border-r bg-none bg-background",
    navbarButton: "rounded-md font-medium text-foreground opacity-100 hover:bg-muted",
    navbarButton__active: "bg-selected",
    scrollBox: "rounded-none border-0 shadow-none",
    formButtonPrimary: `${buttonVariants()} shadow-none`,
    formButtonReset: buttonVariants({ variant: "ghost" }),
    socialButtonsBlockButton: outline,
    formFieldInput: `${INPUT} ${flat}`,
    formFieldInputGroup: "border-0 shadow-none",
    // Each title goes over what it names.
    profileSection: "flex-col-reverse gap-2",
    profileSectionHeader: "mt-0 w-full transform-none self-start p-0",
    profileSectionTitleText: "font-semibold",
    profileSectionPrimaryButton: small,
    avatarImageActionsUpload: outline,
    footerActionLink: link,
    actionCard: inset,
    // Google refuses to open in a page that an app shows.
    ...(onPhone && { socialButtons: "hidden", dividerRow: "hidden" }),
    // The app has its own way to leave, which also erases the hikes.
    profileSection__danger: "hidden",
  },
};
