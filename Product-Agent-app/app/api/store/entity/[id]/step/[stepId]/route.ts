import { deleteStep, updateStep } from "@/app/lib/story-backbone";
import { editStoredSolution, readBody, storyMapFailure } from "@/app/lib/story-map-routes";

type Params = { params: Promise<{ id: string; stepId: string }> };

export async function PATCH(req: Request, { params }: Params) {
  try {
    const { id, stepId } = await params;
    const patch = await readBody(req, ["name", "activity", "status", "description"]);
    return editStoredSolution(id, (solution) => updateStep(solution, stepId, patch));
  } catch (err) {
    return storyMapFailure(err);
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id, stepId } = await params;
  return editStoredSolution(id, (solution) => {
    deleteStep(solution, stepId);
    return { deleted: stepId };
  });
}
