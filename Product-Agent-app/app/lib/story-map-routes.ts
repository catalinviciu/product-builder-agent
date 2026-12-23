/** Shared request handling for the story map routes under /api/store/entity/[id]. */
import { NextResponse } from "next/server";
import type { Entity } from "@/app/lib/schemas";
import { findEntity, withStoreMutex } from "@/app/lib/storeAccess";
import { StoryMapError, StoryMapNotFoundError } from "@/app/lib/story-backbone";

export function requireSolution(entity: Entity | undefined): Entity {
  if (!entity) throw new StoryMapNotFoundError("Entity not found");
  if (entity.level !== "solution") throw new StoryMapError("Only a solution has a story map.");
  return entity;
}

export function storyMapFailure(err: unknown) {
  const error = err instanceof Error ? err.message : String(err);
  const status = err instanceof StoryMapNotFoundError ? 404 : err instanceof StoryMapError ? 400 : 500;
  return NextResponse.json({ ok: false, error }, { status });
}

/** Reads the JSON body, checks that `strings` are strings and `integers` are positions when present. */
export async function readBody(req: Request, strings: string[], integers: string[] = []): Promise<Record<string, unknown>> {
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new StoryMapError("Invalid body");
  const fields = body as Record<string, unknown>;
  for (const key of strings) {
    if (fields[key] !== undefined && typeof fields[key] !== "string") throw new StoryMapError(`${key} must be a string`);
  }
  for (const key of integers) {
    const value = fields[key];
    if (value !== undefined && (typeof value !== "number" || !Number.isInteger(value) || value < 0)) {
      throw new StoryMapError(`${key} must be an integer >= 0`);
    }
  }
  return fields;
}

/** Applies one story-backbone edit to a stored solution and returns the edit's result. */
export async function editStoredSolution<T>(entityId: string, edit: (solution: Entity) => T) {
  try {
    const data = await withStoreMutex(async (store) => {
      const result = edit(requireSolution(findEntity(store, entityId)?.entity));
      return { store, result };
    });
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return storyMapFailure(err);
  }
}
