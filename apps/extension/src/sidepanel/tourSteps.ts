import type { Perspective } from "@breadcrumb/gdocs";

/** One stop on the tour: the part of the panel it points at (its data-tour name), a title and a short text. */
export interface TourStep {
  target: string;
  title: string;
  body: string;
}

/**
 * The first-run tours. Short, plain sentences (Simplified Technical English style). A step whose part of the panel
 * isn't on screen (no questions, say) is skipped.
 */
export const TOUR: Record<Perspective, TourStep[]> = {
  writer: [
    {
      target: "summary",
      title: "Your writing, summed up",
      body: "Breadcrumb reads the edit history of this Doc. It tells you when you wrote, how much, and where the text came from.",
    },
    {
      target: "questions",
      title: "Questions a reviewer might ask",
      body: "These point at places that a reviewer may ask about. Click one to see the passage in the Doc. Add a comment to explain it.",
    },
    {
      target: "sources",
      title: "Where the text came from",
      body: "The bar shows how much of the text you typed and how much arrived in one edit. The bars under it show the same for each paragraph. Click a bar to see that paragraph.",
    },
    {
      target: "view-as",
      title: "See what a reviewer sees",
      body: "Switch to Reviewer to preview the view that an instructor with edit access gets.",
    },
    {
      target: "invite",
      title: "Invite a reviewer",
      body: "This opens the Share box of the Doc. Give your reviewer Editor access, so that they can see this history in Breadcrumb.",
    },
    {
      target: "export",
      title: "Export a report",
      body: "Save the whole analysis as a PDF, to keep or to share.",
    },
    {
      target: "privacy",
      title: "Your data stays here",
      body: "Breadcrumb reads the history from Google with your account. It sends no data to other servers.",
    },
  ],
  reviewer: [
    {
      target: "summary",
      title: "How this Doc was written",
      body: "Breadcrumb reads the edit history of this Doc. It tells you when the writer worked, how much, and where the text came from.",
    },
    {
      target: "badge",
      title: "Straight from Google Docs",
      body: "This history comes from Google's servers, not from the writer's computer.",
    },
    {
      target: "questions",
      title: "Questions to ask the writer",
      body: "Each one marks a place where the edit history shows what happened, but not why. Only the writer knows the answer. Click one to see the passage in the Doc.",
    },
    {
      target: "sources",
      title: "Where the text came from",
      body: "The bar shows how much of the text the writer typed and how much arrived in one edit. The bars under it show the same for each paragraph. Click a bar to see that paragraph.",
    },
    {
      target: "export",
      title: "Export a report",
      body: "Save the whole analysis as a PDF for your records.",
    },
    {
      target: "view-as",
      title: "Wrong view?",
      body: "Breadcrumb guesses your role from who wrote the text. If the guess is wrong, switch here.",
    },
  ],
};
