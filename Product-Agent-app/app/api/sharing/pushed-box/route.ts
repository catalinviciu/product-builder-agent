import { changePushedBox } from "@/app/lib/sharing/actions";
import { answerSharing } from "@/app/lib/sharing/route-reply";

export async function POST(request: Request) {
  return answerSharing(request, (body) => changePushedBox(body.productLineId, body.seq, body.change));
}
