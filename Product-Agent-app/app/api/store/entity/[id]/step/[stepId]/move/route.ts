import { moveStep, resolveBackbone, StoryMapError } from "@/app/lib/story-backbone";
import { editStoredSolution, readBody, storyMapFailure } from "@/app/lib/story-map-routes";

export async function POST(req: Request, { params }: { params: Promise<{ id: string; stepId: string }> }) {
  try {
    const { id, stepId } = await params;
    const { toIndex } = await readBody(req, [], ["toIndex"]);
    if (typeof toIndex !== "number") throw new StoryMapError("toIndex is required");
    return editStoredSolution(id, (solution) => {
      moveStep(solution, stepId, toIndex);
      return { activities: resolveBackbone(solution) };
    });
  } catch (err) {
    return storyMapFailure(err);
  }
}
