/** One stop on the tour: the part of the panel it points at (its data-tour name), a title and a short text. */
export interface TourStep {
  target: string;
  title: string;
  body: string;
}

/**
 * The first-run tour, the same for writers and reviewers. Short, plain sentences (Simplified Technical English
 * style). A step whose part of the panel isn't on screen (no questions, say) is skipped.
 */
export const TOUR: TourStep[] = [
  {
    target: "summary",
    title: "How this Doc was written",
    body: "Breadcrumb reads the edit history of this Doc. It tells you when the text was written, in how many sittings, and how it got into the Doc.",
  },
  {
    target: "questions",
    title: "Questions for the writer",
    body: "Places where the edit history shows what happened but not why, such as a long paste. Click one to see the passage in the Doc. If you wrote this, add a comment to explain it.",
  },
  {
    target: "sources",
    title: "Where the text came from",
    body: "The bar shows how much of the text was typed and how much appeared all at once, for example from a paste. The bars under it show the same for each part of the Doc. Click a bar to see that part.",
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
];
