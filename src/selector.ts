/**
 * Probability-based selector decision.
 *
 * The reference selector reads the session model's one-token log-probabilities.
 * pi exposes probabilities only through decision models, so this maps a `choice`
 * answer over the eligible labels into a commit or an abstention. A label that
 * was not offered, or a confidence below the threshold, abstains and returns
 * control to the model.
 */
export type SelectorPath = "classifier" | "token";

export interface ClassifierAnswer {
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

/** Below this confidence the classifier abstains instead of committing. */
export const SELECTOR_MIN_CONFIDENCE = 0.5;

export type SelectorDecision =
  | { label: string; path: "classifier" }
  | { label: "?"; path: "classifier"; reason: "not_eligible" | "low_confidence" };

export function decideFromClassifier(answer: ClassifierAnswer, labels: string[], minConfidence: number): SelectorDecision {
  if (!labels.includes(answer.choice)) return { label: "?", path: "classifier", reason: "not_eligible" };
  if (!(answer.confidence >= minConfidence)) return { label: "?", path: "classifier", reason: "low_confidence" };
  return { label: answer.choice, path: "classifier" };
}
