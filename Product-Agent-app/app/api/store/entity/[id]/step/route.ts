import { addStep, type AddStepInput } from "@/app/lib/story-backbone";
import { editStoredSolution, readBody, storyMapFailure } from "@/app/lib/story-map-routes";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readBody(req, ["activity", "name", "status", "description", "persona"], ["toIndex"]);
    const input = { activity: "", name: "", ...body } as AddStepInput;
    return editStoredSolution(id, (solution) => addStep(solution, input));
  } catch (err) {
    return storyMapFailure(err);
  }
}
