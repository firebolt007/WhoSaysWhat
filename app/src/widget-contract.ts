import type { Line } from "./types";

// Reserved integration seam for the NEXT iteration. No website navigation or
// collection mutation is currently driven by the floating companion.
export interface WidgetContext {
  collectionId: string;
  lineId: string | null;
  characterId: string;
  appearance: {
    modelId: string;
    stateId: string | null;
    motionId: string | null;
  } | null;
  mode: "text" | "stage";
}
export type WidgetRequest =
  | { type: "open-line"; collectionId: string; lineId: string }
  | { type: "next-line" }
  | { type: "open-collection"; collectionId: string };
export interface WebsiteWidgetBridge {
  updateContext(context: WidgetContext): void;
  speak(line: Pick<Line, "id" | "ja" | "zh">): void;
  onRequest(listener: (request: WidgetRequest) => void): () => void;
  dispose(): void;
}
