import { moveActivity, resolveBackbone, StoryMapError } from "@/app/lib/story-backbone";
import { editStoredSolution, readBody, storyMapFailure } from "@/app/lib/story-map-routes";

export async function POST(req: Request, { params }: { params: Promise<{ id: string; activityId: string }> }) {
  try {
    const { id, activityId } = await params;
    const { toIndex } = await readBody(req, [], ["toIndex"]);
    if (typeof toIndex !== "number") throw new StoryMapError("toIndex is required");
    return editStoredSolution(id, (solution) => {
      moveActivity(solution, activityId, toIndex);
      return { activities: resolveBackbone(solution) };
    });
  } catch (err) {
    return storyMapFailure(err);
  }
}
