import type { Assignment, RubricCriterion } from "@breadcrumb/protocol";

const levels = [
  { id: "beginning", label: "Beginning" },
  { id: "developing", label: "Developing" },
  { id: "proficient", label: "Proficient" },
  { id: "exemplary", label: "Exemplary" },
];

const rubric: RubricCriterion[] = [
  { id: "insight", name: "Insight", description: "Says something true and specific about how process shaped the result.", levels },
  { id: "detail", name: "Concrete detail", description: "Grounds the reflection in particular moments, objects and decisions.", levels },
  { id: "craft", name: "Craft and clarity", description: "Sentences are clear, varied and purposeful.", levels },
];

export const DEMO_ASSIGNMENT: Assignment = {
  format: "breadcrumb/assignment",
  version: 1,
  id: "showing-your-work",
  title: "Showing Your Work",
  prompt:
    "In 400 words or fewer, describe a moment when the way you worked on something changed what you made. Focus on the process, not only the result.",
  policyTier: "limited",
  rubric,
  createdAt: "2026-11-10T15:00:00.000Z",
};
