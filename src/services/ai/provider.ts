import type { aiMessages } from "../../lib/ai/prompts";
export type AiMessages = ReturnType<typeof aiMessages>;
export interface AiProvider {
  readonly kind: "mock" | "live";
  readonly id: string;
  readonly model: string;
  // A future live adapter must supply a reviewed tokenizer or conservative bound.
  countInputTokens(messages: AiMessages): number;
  generate(request: {
    messages: AiMessages;
    maxOutputTokens: number;
    signal: AbortSignal;
  }): Promise<{ text: string; inputTokens: number; outputTokens: number }>;
}
export class AiTransientError extends Error {}
export function configuredAiProvider(): AiProvider | null {
  // No environment variable, key or browser setting can enable live traffic in GS-205.
  return null;
}
export const mockAiProvider: AiProvider = {
  kind: "mock",
  id: "local-mock",
  model: "synthetic-v1",
  countInputTokens: (messages) =>
    Buffer.byteLength(JSON.stringify(messages), "utf8"),
  async generate({ messages, signal }) {
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        reject(new Error("cancelled"));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", abort);
        resolve();
      }, 250);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
    });
    const text = JSON.stringify({
      version: 1,
      summary: "Synthetic diagnostic only. No AI model was contacted.",
      reportedFacts: [
        {
          evidenceId: "synthetic_1",
          statement: "The fixed fixture reports missing evidence.",
        },
      ],
      inferences: [],
      unverifiedClaims: ["The fictional report is unverified."],
      missingInformation: [
        "Exposure and exploitation evidence are not supplied.",
      ],
    });
    return {
      text,
      inputTokens: this.countInputTokens(messages),
      outputTokens: Buffer.byteLength(text, "utf8"),
    };
  },
};
