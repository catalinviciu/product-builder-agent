import { NextResponse } from "next/server";
import { findEntity, readStore } from "@/app/lib/storeAccess";
import { resolveBackbone, storiesOfStep } from "@/app/lib/story-backbone";
import { requireSolution, storyMapFailure } from "@/app/lib/story-map-routes";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const solution = requireSolution(findEntity(await readStore(), id)?.entity);
    const stories = solution.stories ?? [];
    const activities = resolveBackbone(solution).map((activity) => ({
      ...activity,
      steps: activity.steps.map((step) => ({
        ...step,
        stories: storiesOfStep(stories, activity.name, step.name).map((s) => ({
          id: s.id,
          title: s.title,
          persona: s.persona,
          iteration: s.iteration,
        })),
      })),
    }));
    return NextResponse.json({ ok: true, data: { activities } });
  } catch (err) {
    return storyMapFailure(err);
  }
}
