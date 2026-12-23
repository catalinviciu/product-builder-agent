import { updateActivity } from "@/app/lib/story-backbone";
import { editStoredSolution, readBody, storyMapFailure } from "@/app/lib/story-map-routes";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; activityId: string }> }) {
  try {
    const { id, activityId } = await params;
    const patch = await readBody(req, ["name", "description"]);
    return editStoredSolution(id, (solution) => updateActivity(solution, activityId, patch));
  } catch (err) {
    return storyMapFailure(err);
  }
}
