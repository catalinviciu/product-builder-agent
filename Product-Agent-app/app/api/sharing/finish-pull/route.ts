import { finishPull } from "@/app/lib/sharing/actions";
import { answerSharing } from "@/app/lib/sharing/route-reply";

export async function POST(request: Request) {
  return answerSharing(request, (body) => finishPull(body.productLineId, body.blob, body.clashes, body.confirmed === true));
}
