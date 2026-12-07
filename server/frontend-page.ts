import type { Request, Response } from "express";
import { gridPageNumber } from "../shared/grid-page.js";
import { gridPath, isGridSlug } from "../shared/grid-slug.js";
import { canViewGrid } from "./grid-policy.js";
import type { SessionReader } from "./session.js";
import type { Store } from "./store.js";

export type FrontendPage =
  | { status: 200; canonicalPath: string }
  | { status: 404 };

export type FrontendPageReader = (req: Request, res: Response) => FrontendPage;

export function createFrontendPage(
  store: Store,
  session: SessionReader,
): FrontendPageReader {
  return (req) => {
    if (req.path === "/") {
      const page = gridPageNumber(req.query.publicPage);
      return {
        status: 200,
        canonicalPath: page > 1 ? `/?publicPage=${page}` : "/",
      };
    }
    const slug = req.path.slice(1);
    if (!req.path.startsWith("/grid/") && !isGridSlug(slug))
      return { status: 200, canonicalPath: req.path };
    const id = req.path.startsWith("/grid/")
      ? req.path.slice("/grid/".length)
      : store.gridIdBySlug(slug);
    const grid = id ? store.get(id) : undefined;
    if (
      !grid ||
      !canViewGrid(grid, grid.published ? undefined : session.read(req))
    )
      return { status: 404 };
    return { status: 200, canonicalPath: gridPath(grid) };
  };
}
