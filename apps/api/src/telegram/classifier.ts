import {
  createFallbackIntakeOutput,
  type IntakeOutput
} from "@nuqora/shared";

import {
  type IntakeClassifier,
  type IntakeClassifierInput
} from "./types.js";

export class FallbackIntakeClassifier implements IntakeClassifier {
  async classify(input: IntakeClassifierInput): Promise<IntakeOutput> {
    return createFallbackIntakeOutput({
      language: input.language,
      clarifyingQuestion:
        "Classifier is not configured yet. Please confirm this item manually."
    });
  }
}
