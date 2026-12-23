import type { Cell, GridInput } from "./domain.js";
import { estimateCell, recommendWorkers } from "./cost-estimates.js";
import type { OperationContext } from "./grid-operations.js";
import type { Store } from "./store.js";
import type { Provider } from "./provider.js";

export async function inferenceCapacity(
  provider: Provider,
  key: string,
  supplied: boolean,
  format: GridInput["format"] = "svg",
) {
  const balanceUsd = supplied
    ? await provider.manualCredits(key)
    : await provider.balanceUsd(key);
  return {
    balanceUsd,
    parallelWorkers:
      balanceUsd === null
        ? 1
        : Math.max(
            1,
            Math.floor((balanceUsd * 100) / (format === "image" ? 40 : 300)),
          ),
  };
}

export class OperationError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly balanceUsd?: number,
  ) {
    super(message);
  }
}

export function createInferenceGuard(store: Store, provider: Provider) {
  async function allowInference(
    context: OperationContext,
    parallelWorkers: number | undefined,
    format: GridInput["format"],
    cells: readonly Cell[] = [],
    continueWithLowBalance = false,
  ) {
    const { session: s, credential } = context;
    if (!credential)
      throw new OperationError(401, "Connect OpenRouter before generating.", "AUTH_REQUIRED");
    let capacity: Awaited<ReturnType<typeof inferenceCapacity>>;
    try {
      capacity = await inferenceCapacity(
        provider,
        credential.key,
        credential.supplied,
        format,
      );
    } catch {
      throw new OperationError(502, "Could not check your OpenRouter balance. Try again.");
    }
    const { balanceUsd } = capacity;
    if (
      balanceUsd !== null &&
      format === "image" &&
      balanceUsd < 3 &&
      !continueWithLowBalance
    ) {
      throw new OperationError(
        409,
        "Your OpenRouter balance is below $3. Top up or continue with the selected parallelism.",
        "LOW_BALANCE",
        balanceUsd,
      );
    }
    let automatic = capacity.parallelWorkers;
    if (
      parallelWorkers === undefined &&
      (format !== "image" || cells.some((cell) => cell.judge))
    ) {
      const models = format === "image" ? [] : await provider.models();
      const now = new Date();
      const costs: number[] = [];
      const sources = new Set<string>();
      for (const cell of cells) {
        const sourceId = cell.generationId;
        if (!sourceId)
          throw new Error("Inference admission requires a generation task.");
        if (sources.has(sourceId)) continue;
        sources.add(sourceId);
        if (cell.artifactId) continue;
        costs.push(
          format === "image"
            ? 3
            : estimateCell(
                models.find((model) => model.id === cell.model),
                cell,
                format,
                now,
              ).costUsd,
        );
      }
      for (const cell of cells)
        if (cell.judge && cell.judge.status !== "complete") costs.push(3);
      automatic = recommendWorkers(balanceUsd, costs);
    }
    // Re-read the session so a concurrent OAuth or disconnect request is preserved.
    const current = store.session(s.id);
    if (
      !current ||
      (!credential.supplied && (!current.key || current.key !== credential.key))
    ) {
      throw new OperationError(401, "Reconnect OpenRouter before generating.", "AUTH_REQUIRED");
    }
    current.inferenceConcurrency = parallelWorkers ?? automatic;
    store.saveSession(current);
    return true;
  }
  return allowInference;
}
