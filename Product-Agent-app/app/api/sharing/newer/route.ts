import { checkNewer } from "@/app/lib/sharing/actions";
import { answerSharing } from "@/app/lib/sharing/route-reply";

export async function POST(request: Request) {
  return answerSharing(request, (body) => checkNewer(body.productLineId, body.hasClashes === true));
}
