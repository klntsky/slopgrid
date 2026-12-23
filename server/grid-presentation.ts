import { ownsGrid, publicationError } from "./grid-policy.js";
import { hasCompletedOutput, type Grid, type Identity, type Cell } from "./domain.js";
import type { Store, Session } from "./store.js";
import type { GenerationSnapshot } from "./generation-api.js";
import { gridDisplay, type GridDisplay } from "../shared/grid-display.js";

export type GridView = Omit<GenerationSnapshot, "owner" | "ownerUserId" | "author" | "cells" | "spentUsd"> & {
  author: Identity | null;
  canEdit: boolean;
  canConfigure: boolean;
  canPublish: boolean;
  spentUsd: number | undefined;
  display: GridDisplay;
  cells: (Pick<Cell, "id" | "row" | "column" | "model" | "effort" | "prompt" | "status"> & {
    outputReady: boolean;
    judge: Cell["judge"];
    generationId: string;
    error: Cell["error"];
    errorCode: Cell["errorCode"];
    retrying: Cell["retrying"];
    mediaType: Cell["mediaType"];
    usage: Cell["usage"];
    estimatedUsage: Cell["estimatedUsage"];
    thinking: Cell["thinking"];
    thinkingURL: string | undefined;
    draft: Cell["draft"];
    previewURL: string | undefined;
    outputURL: string | undefined;
  })[];
};
export type GridPresenter = (grid: GenerationSnapshot, viewer: Session) => GridView;

export function presentIdentity(user?: Identity): Identity | null {
  return user
    ? {
        provider: user.provider,
        username: user.username,
        profileURL: user.profileURL,
      }
    : null;
}
export function gridAuthor(grid: Grid, store: Store): Identity | null {
  return grid.published
    ? (grid.author ?? null)
    : presentIdentity(
        grid.ownerUserId ? store.user(grid.ownerUserId) : undefined,
      );
}
export function createGridPresenter(store: Store, origin: URL) {
  const snapshot: GridPresenter = (g, s) => {
    const { owner: _owner, ownerUserId: _ownerUserId, spentUsd, ...grid } = g;
    const canEdit = ownsGrid(g, s);
    const input = store.references.input(g.input);
    return {
      ...grid,
      input,
      author: gridAuthor(g, store),
      canEdit,
      canConfigure: canEdit || g.published,
      display: gridDisplay(input),
      canPublish: canEdit && !publicationError(g, "public"),
      spentUsd: canEdit ? spentUsd : undefined,
      cells: g.cells.map((c) => ({
        id: c.id,
        row: c.row,
        column: c.column,
        model: c.model,
        effort: c.effort,
        prompt: c.prompt,
        status: c.status,
        outputReady: hasCompletedOutput(c),
        judge: c.judge,
        generationId: c.generationId!,
        error: c.error,
        errorCode: c.errorCode,
        ...(g.published &&
          c.status === "pending" &&
          !hasCompletedOutput(c) && {
            status: "error" as const,
            error: "Not generated",
            errorCode: undefined,
          }),
        retrying: c.retrying,
        mediaType: c.mediaType,
        usage: c.usage,
        estimatedUsage: c.status === "running" ? c.estimatedUsage : undefined,
        thinking: c.thinking,
        thinkingURL: c.thinkingId
          ? `/outputs/${c.id}/thinking/${c.thinkingId}`
          : undefined,
        draft:
          g.input.format === "html"
            ? undefined
            : g.input.format === "chat-template"
              ? store.references.draft(c.draft)
              : c.draft,
        previewURL:
          g.input.format === "html" && c.status === "running" && c.preview
            ? `${origin.origin}/outputs/${c.id}/website?path=${encodeURIComponent(`__preview/${c.preview.attempt}/index.html`)}&revision=${c.preview.revision}`
            : undefined,
        outputURL: hasCompletedOutput(c)
          ? g.input.format === "html"
            ? `${origin.origin}/outputs/${c.id}/website`
            : `${origin.origin}/outputs/${c.id}`
          : undefined,
      })),
    };
  };
  return snapshot;
}
