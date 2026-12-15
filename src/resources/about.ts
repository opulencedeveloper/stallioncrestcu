import { DemoRouting } from "@/types/shared";

// The routing number and its label come from config.demo (SAFE-004), passed
// in by the page, so the number is typed in one place only.
export const aboutContent = ({ routingNumber, routingLabel }: DemoRouting) => ({
  title: "About this demo",
  intro:
    "Stallion Crest Credit Union is a student portfolio project. It behaves like a US credit union's online banking, but it is a demo: no real money, no real bank connections and no real customers.",
  sections: [
    {
      title: "What is simulated",
      items: [
        "Every account, balance and transaction is simulated. Money only moves through a double-entry ledger inside the app.",
        "Payments to other banks never leave the system. They move through realistic states (pending, processing, posted, returned) and stop there.",
        `The routing number ${routingNumber} is a fixed demo number that no real bank can have. It is always labeled ${routingLabel}.`,
        "Cards show a masked demo number only. No usable card number is ever created.",
      ],
    },
    {
      title: "Your information",
      items: [
        "Enter fake details only. There is no Social Security number field: each member gets a generated Demo ID instead.",
        "Phone numbers must be fictional (555-0100 to 555-0199).",
        "No email is ever sent to a real address. Codes and notices appear in the demo inbox, which shows only the messages for sign-ups started in your browser.",
      ],
    },
    {
      title: "What is not here",
      items: [
        "No deposit insurance of any kind, and no regulator logos, seals or claims.",
        "No real customers, no real funds and no connection to any payment network.",
        "Search engines are asked not to index any page.",
      ],
    },
  ],
  stackTitle: "How it is built",
  stack:
    "Next.js (App Router) and MUI for the interface, MongoDB with a double-entry ledger for the data, and Playwright walkthroughs that test every phase on a phone and a desktop.",
  back: "Back to the home page",
});
