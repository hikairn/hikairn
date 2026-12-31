import { onPhone } from "../data/phone.ts";
import { buttonVariants } from "../ui/button.tsx";
import { INPUT } from "../ui/input.tsx";

/** Clerk puts shadows on its buttons and its fields, and grays its texts. */
const flat = "text-foreground shadow-none";
const outline = `${buttonVariants({ variant: "outline" })} ${flat}`;
const link = buttonVariants({ variant: "link" });
const small = `${buttonVariants({ variant: "outline", size: "small" })} ${flat}`;
/** Clerk leaves room at the end for an arrow that shows under the pointer. */
const action = `${small} w-fit self-start [&_*]:text-sm [&>:last-child:not(:first-child)]:hidden`;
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
    // The profile is the window with a scroll box. Its pages scroll inside it, for it never to move.
    cardBox:
      "floating border-0 has-[.cl-scrollBox]:h-[min(34rem,100dvh-2*var(--spacing-edge))] has-[.cl-scrollBox]:max-w-[min(32rem,calc(100vw-2*var(--spacing-side)))] has-[.cl-scrollBox]:flex-col",
    headerTitle: "font-semibold",
    card: "rounded-none border-0 shadow-none",
    footer: "flex bg-none bg-background",
    popoverBox: "floating border-0",
    // Its pages are tabs over it on all screens, in the place of a column and of a menu on phones.
    navbar:
      "me-0 flex w-full max-w-none flex-none bg-none bg-background px-edge py-3 [&>div]:flex-none [&_:not(:has(.cl-navbarButtons),.cl-navbarButtons,.cl-navbarButtons_*)]:hidden",
    navbarButtons: "flex-row gap-1",
    navbarMobileMenuRow: "hidden",
    navbarButton: "rounded-md font-medium text-foreground opacity-100 hover:bg-muted",
    navbarButton__active: "bg-selected",
    scrollBox: "rounded-none border-0 shadow-none",
    pageScrollBox: "[scrollbar-gutter:auto]",
    profilePageContent: "px-edge pt-0 pb-edge",
    // The tab already says it.
    profilePage: "[&>.cl-header]:hidden",
    formButtonPrimary: `${buttonVariants()} shadow-none`,
    formButtonReset: buttonVariants({ variant: "ghost" }),
    socialButtonsBlockButton: outline,
    formFieldInput: `${INPUT} ${flat}`,
    formFieldInputGroup: "border-0 shadow-none",
    // Each title goes over what it names.
    profileSection: "flex-col-reverse gap-2",
    profileSectionHeader: "mt-0 w-full transform-none self-start p-0",
    profileSectionTitleText: "font-semibold",
    // All starts at the same place, and what does something is a button.
    profileSectionItem: "min-h-(--small) p-0",
    profileSectionPrimaryButton: action,
    menuButton__connectedAccounts: action,
    avatarImageActionsUpload: outline,
    footerActionLink: link,
    actionCard: inset,
    // Google refuses to open in a page that an app shows.
    ...(onPhone && { socialButtons: "hidden", dividerRow: "hidden" }),
    // The app has its own way to leave, which also erases the hikes.
    profileSection__danger: "hidden",
  },
};
