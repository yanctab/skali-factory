// An action of more than one step in Gitea: which were done when one fails.

// what became of a step; the error is what Gitea said
export type StepResult = {
  step: string;
  status: "done" | "failed" | "not done";
  error?: string;
  // the story whose card the step moves
  story?: number;
};

type Step = Pick<StepResult, "step" | "story"> & { run: () => Promise<void> };

// one after the other; after a failure the rest are not done
export async function runSteps(steps: Step[]) {
  const results: StepResult[] = [];
  let failed = false;
  for (const { run, ...named } of steps) {
    if (failed) {
      results.push({ ...named, status: "not done" });
      continue;
    }
    try {
      await run();
      results.push({ ...named, status: "done" });
    } catch (error) {
      failed = true;
      results.push({ ...named, status: "failed", error: (error as Error).message });
    }
  }
  return results;
}
