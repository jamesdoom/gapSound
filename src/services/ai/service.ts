import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { aiPolicy, aiRunState, aiUsage } from "../../db/schema";
import {
  aiEvidenceInput,
  aiOutputSchema,
  aiPolicyInput,
  type AiPolicy,
  type AiResult,
  type StructuredAiResult,
  type AiEvidence,
} from "../../lib/ai/contracts";
import {
  aiMessages,
  AI_PROMPT_VERSION,
  AI_DIAGNOSTIC_EVIDENCE,
} from "../../lib/ai/prompts";
import {
  configuredAiProvider,
  mockAiProvider,
  AiTransientError,
  type AiProvider,
} from "./provider";
type Writer = Pick<typeof db, "select" | "update" | "insert">;
export class AiServiceError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
const unavailable = (): Exclude<AiResult, { status: "ok" }> => ({
  status: "unavailable",
  message:
    "AI assistance is disabled. No live provider is configured or approved. Local research and deterministic briefings remain available.",
});
async function policyFrom(database: Pick<typeof db, "select">) {
  const [row] = await database
    .select()
    .from(aiPolicy)
    .where(eq(aiPolicy.id, "local"));
  if (!row)
    throw new AiServiceError(
      "AI limits unavailable. Run npm run db:migrate and retry.",
      503,
    );
  const { id, updatedAt, ...policy } = row;
  void id;
  void updatedAt;
  return aiPolicyInput.parse(policy);
}
async function recoverReservation(database: Writer, now: Date) {
  const [state] = await database
    .select()
    .from(aiRunState)
    .where(eq(aiRunState.id, "local"));
  if (!state)
    throw new AiServiceError(
      "AI coordination unavailable. Run npm run db:migrate and retry.",
      503,
    );
  if (
    state.owner &&
    (!state.expiresAt || Date.parse(state.expiresAt) <= now.getTime())
  ) {
    if (!state.day)
      throw new AiServiceError(
        "AI usage state is invalid. Preserve the database and retry after review.",
        503,
      );
    const recovered = await database
      .update(aiUsage)
      .set({
        chargedTokens: sql`${aiUsage.chargedTokens}+${state.reservedTokens}`,
        reservedTokens: sql`${aiUsage.reservedTokens}-${state.reservedTokens}`,
        failed: sql`${aiUsage.failed}+1`,
      })
      .where(
        and(
          eq(aiUsage.day, state.day),
          sql`${aiUsage.reservedTokens}>=${state.reservedTokens}`,
        ),
      )
      .returning({ day: aiUsage.day });
    if (!recovered.length)
      throw new AiServiceError(
        "AI reservation could not be reconciled. Preserve the database for review.",
        503,
      );
    await database
      .update(aiRunState)
      .set({ owner: null, expiresAt: null, day: null, reservedTokens: 0 })
      .where(eq(aiRunState.id, "local"));
    return { ...state, owner: null };
  }
  return state;
}
export async function readAiStatus(database: typeof db = db, now = new Date()) {
  return database.transaction(async (tx) => {
    const policy = await policyFrom(tx),
      day = now.toISOString().slice(0, 10);
    const [usage] = await tx.select().from(aiUsage).where(eq(aiUsage.day, day));
    const [state] = await tx
      .select()
      .from(aiRunState)
      .where(eq(aiRunState.id, "local"));
    return {
      mode: "disabled" as const,
      liveProvider: null,
      liveModel: null,
      liveRequests: 0,
      liveCostUsd: 0,
      policy,
      day,
      usage: usage ?? {
        day,
        requests: 0,
        attempts: 0,
        chargedTokens: 0,
        reservedTokens: 0,
        inputTokens: 0,
        outputTokens: 0,
        succeeded: 0,
        failed: 0,
      },
      diagnosticRunning:
        !!state?.owner &&
        !!state.expiresAt &&
        Date.parse(state.expiresAt) > now.getTime(),
      interruptedReservation:
        !!state?.owner &&
        (!state.expiresAt || Date.parse(state.expiresAt) <= now.getTime()),
      reservationExpiresAt: state?.owner ? state.expiresAt : null,
    };
  });
}
export async function saveAiPolicy(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = aiPolicyInput.parse(input);
  if (value.revision === 2147483647)
    throw new AiServiceError(
      "AI limits revision cap reached. Preserve the current policy.",
    );
  return database.transaction(async (tx) => {
    const state = await recoverReservation(tx, now);
    if (state.owner)
      throw new AiServiceError(
        "Wait for the current local diagnostic to finish before changing limits.",
      );
    const updated = await tx
      .update(aiPolicy)
      .set({
        ...value,
        revision: value.revision + 1,
        updatedAt: now.toISOString(),
      })
      .where(
        and(eq(aiPolicy.id, "local"), eq(aiPolicy.revision, value.revision)),
      )
      .returning({ id: aiPolicy.id });
    if (!updated.length)
      throw new AiServiceError(
        "AI limits changed in another view. Your draft is preserved; reload the latest limits before saving.",
      );
    return { ok: true };
  });
}
function bounded<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort);
      reject(new Error("AI request interrupted"));
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    // Attach handlers even if a non-cooperative adapter resolves/rejects after cancellation.
    Promise.resolve()
      .then(() => {
        if (signal.aborted) throw new Error("AI request interrupted");
        return work();
      })
      .then(
        (value) => {
          signal.removeEventListener("abort", abort);
          resolve(value);
        },
        (error) => {
          signal.removeEventListener("abort", abort);
          reject(error);
        },
      );
  });
}
async function retryDelay(signal: AbortSignal) {
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(new Error("AI request interrupted"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, 100);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}
export async function executeStructuredAi<T>(
  input: unknown,
  contract: {
    version: string;
    messages: (input: AiEvidence) => ReturnType<typeof aiMessages>;
    validate: (raw: unknown, input: AiEvidence) => T | Promise<T>;
  },
  options: {
    database?: typeof db;
    provider?: AiProvider | null;
    signal?: AbortSignal;
    clock?: () => Date;
  } = {},
): Promise<StructuredAiResult<T>> {
  const provider =
    options.provider === undefined ? configuredAiProvider() : options.provider;
  // Hard gate: this release contains no executable live adapter, even with injected flags/keys.
  if (!provider || provider.kind !== "mock" || provider.id !== "local-mock")
    return unavailable();
  if (options.signal?.aborted)
    return {
      status: "cancelled",
      message: "AI request cancelled before execution.",
    };
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(provider.model))
    return {
      status: "error",
      message: "AI provider configuration is invalid.",
    };
  const parsed = aiEvidenceInput.safeParse(input);
  if (
    !parsed.success ||
    Buffer.byteLength(JSON.stringify(parsed.data), "utf8") > 12000
  )
    return {
      status: "error",
      message: "AI evidence exceeds the supported input bounds.",
    };
  const database = options.database ?? db,
    clock = options.clock ?? (() => new Date()),
    messages = contract.messages(parsed.data),
    owner = crypto.randomUUID();
  let inputTokens: number;
  try {
    inputTokens = provider.countInputTokens(messages);
  } catch {
    return { status: "error", message: "AI input accounting is unavailable." };
  }
  if (!Number.isSafeInteger(inputTokens) || inputTokens < 1)
    return { status: "error", message: "AI input accounting is invalid." };
  let policy: AiPolicy,
    day: string,
    reservation: number,
    attemptCeiling: number;
  try {
    const claim = await database.transaction(async (tx) => {
      const now = clock(),
        current = await recoverReservation(tx, now),
        policy = await policyFrom(tx),
        day = now.toISOString().slice(0, 10);
      if (current.owner)
        return {
          error: new AiServiceError(
            "A local AI diagnostic is already running.",
            429,
          ),
        };
      if (inputTokens > policy.maxInputTokens)
        return {
          error: new AiServiceError(
            "Input exceeds the per-request token limit.",
            429,
          ),
        };
      const attemptCeiling = inputTokens + policy.maxOutputTokens,
        reservation = attemptCeiling * policy.maxAttempts;
      const [usage] = await tx
        .select()
        .from(aiUsage)
        .where(eq(aiUsage.day, day));
      if (
        (usage?.requests ?? 0) >= policy.dailyRequests ||
        (usage?.chargedTokens ?? 0) +
          (usage?.reservedTokens ?? 0) +
          reservation >
          policy.dailyTokens
      )
        return {
          error: new AiServiceError(
            "Daily AI request or token budget reached. Increase limits deliberately or wait for the next UTC day.",
            429,
          ),
        };
      if (!usage) {
        const [count] = await tx
          .select({ total: sql<number>`count(*)` })
          .from(aiUsage);
        if (count.total >= 3660)
          return {
            error: new AiServiceError(
              "AI usage-history limit reached. Preserve the database and review retention before continuing.",
              429,
            ),
          };
      }
      await tx
        .insert(aiUsage)
        .values({ day, requests: 1, reservedTokens: reservation })
        .onConflictDoUpdate({
          target: aiUsage.day,
          set: {
            requests: sql`${aiUsage.requests}+1`,
            reservedTokens: sql`${aiUsage.reservedTokens}+${reservation}`,
          },
        });
      await tx
        .update(aiRunState)
        .set({
          owner,
          day,
          reservedTokens: reservation,
          expiresAt: new Date(
            now.getTime() + policy.timeoutMs + 5000,
          ).toISOString(),
        })
        .where(eq(aiRunState.id, "local"));
      return { policy, day, reservation, attemptCeiling };
    });
    if ("error" in claim) throw claim.error;
    ({ policy, day, reservation, attemptCeiling } = claim);
  } catch (error) {
    return error instanceof AiServiceError
      ? {
          status: error.status === 429 ? "limited" : "unavailable",
          message: error.message,
        }
      : {
          status: "error",
          message:
            "AI usage reservation unavailable. Stored research was preserved.",
        };
  }
  const controller = new AbortController(),
    forward = () => controller.abort("cancelled");
  options.signal?.addEventListener("abort", forward, { once: true });
  if (options.signal?.aborted) forward();
  const timer = setTimeout(() => controller.abort("timeout"), policy.timeoutMs);
  let attempts = 0,
    charged = 0,
    knownInput = 0,
    knownOutput = 0,
    result: StructuredAiResult<T> = {
      status: "error",
      message: "AI request failed. No analysis was saved.",
    };
  try {
    for (let index = 0; index < policy.maxAttempts; index++) {
      if (controller.signal.aborted) break;
      attempts++;
      let accounted = false;
      try {
        const response = await bounded(
          () =>
            provider.generate({
              messages,
              maxOutputTokens: policy.maxOutputTokens,
              signal: controller.signal,
            }),
          controller.signal,
        );
        if (
          !Number.isSafeInteger(response.inputTokens) ||
          response.inputTokens < 0 ||
          response.inputTokens > inputTokens ||
          !Number.isSafeInteger(response.outputTokens) ||
          response.outputTokens < 0 ||
          response.outputTokens > policy.maxOutputTokens
        )
          throw new Error("Invalid usage");
        charged += response.inputTokens + response.outputTokens;
        knownInput += response.inputTokens;
        knownOutput += response.outputTokens;
        accounted = true;
        if (
          typeof response.text !== "string" ||
          Buffer.byteLength(response.text, "utf8") > 32768
        )
          throw new Error("Invalid output size");
        const output = await bounded(
          () =>
            Promise.resolve(
              contract.validate(JSON.parse(response.text), parsed.data),
            ),
          controller.signal,
        );
        result = {
          status: "ok",
          provider: "local-mock",
          model: provider.model,
          promptVersion: contract.version,
          simulated: true,
          output,
        };
        break;
      } catch (error) {
        if (!accounted) charged += attemptCeiling;
        if (controller.signal.aborted) break;
        if (
          error instanceof AiTransientError &&
          index + 1 < policy.maxAttempts
        ) {
          await retryDelay(controller.signal);
          continue;
        }
        result = {
          status: accounted ? "invalid_output" : "error",
          message: accounted
            ? "AI output failed validation and was discarded. Source research was preserved."
            : "AI provider unavailable or its response was invalid. Source research was preserved.",
        };
        break;
      }
    }
  } catch {
    /* Abort during bounded retry delay is handled below. */
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", forward);
  }
  if (controller.signal.aborted)
    result = {
      status: controller.signal.reason === "timeout" ? "timeout" : "cancelled",
      message:
        controller.signal.reason === "timeout"
          ? "AI request timed out. No analysis was saved."
          : "AI request cancelled. No analysis was saved.",
    };
  try {
    await database.transaction(async (tx) => {
      const [state] = await tx
        .select()
        .from(aiRunState)
        .where(eq(aiRunState.id, "local"));
      if (
        state?.owner !== owner ||
        !state.expiresAt ||
        Date.parse(state.expiresAt) <= clock().getTime()
      )
        throw new AiServiceError(
          "AI execution ownership expired. Output was discarded; its usage reservation remains protected.",
        );
      const settled = await tx
        .update(aiUsage)
        .set({
          reservedTokens: sql`${aiUsage.reservedTokens}-${reservation}`,
          chargedTokens: sql`${aiUsage.chargedTokens}+${charged}`,
          inputTokens: sql`${aiUsage.inputTokens}+${knownInput}`,
          outputTokens: sql`${aiUsage.outputTokens}+${knownOutput}`,
          attempts: sql`${aiUsage.attempts}+${attempts}`,
          succeeded: sql`${aiUsage.succeeded}+${result.status === "ok" ? 1 : 0}`,
          failed: sql`${aiUsage.failed}+${result.status === "ok" ? 0 : 1}`,
        })
        .where(
          and(
            eq(aiUsage.day, day),
            sql`${aiUsage.reservedTokens}>=${reservation}`,
          ),
        )
        .returning({ day: aiUsage.day });
      if (!settled.length)
        throw new AiServiceError(
          "AI usage settlement unavailable. Reservation retained for review.",
          503,
        );
      await tx
        .update(aiRunState)
        .set({ owner: null, expiresAt: null, day: null, reservedTokens: 0 })
        .where(and(eq(aiRunState.id, "local"), eq(aiRunState.owner, owner)));
    });
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof AiServiceError
          ? error.message
          : "AI usage settlement unavailable. Output discarded; reservation retained for recovery.",
    };
  }
  return result;
}
export function executeAi(
  input: unknown,
  options: Parameters<typeof executeStructuredAi>[2] = {},
): Promise<AiResult> {
  return executeStructuredAi(
    input,
    {
      version: AI_PROMPT_VERSION,
      messages: aiMessages,
      validate(raw, input) {
        const output = aiOutputSchema.parse(raw);
        if (
          output.reportedFacts.some(
            (fact) => !input.evidence.some((e) => e.id === fact.evidenceId),
          )
        )
          throw new Error("Unsupported evidence reference");
        return output;
      },
    },
    options,
  );
}
export async function runAiSelfTest(
  database: typeof db = db,
  signal?: AbortSignal,
) {
  return executeAi(AI_DIAGNOSTIC_EVIDENCE, {
    database,
    provider: mockAiProvider,
    signal,
  });
}
