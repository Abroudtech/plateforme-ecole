import { getOptionalContext } from "@/lib/auth/context";
import { unreadForMenu } from "@/lib/data/messages";

export const dynamic = "force-dynamic";

/** Nombre de conversations non lues, relu par le menu à chaque changement de page. */
export async function GET() {
  const ctx = await getOptionalContext();
  if (!ctx?.school) return Response.json({ error: "auth" }, { status: 401 });
  const count = await unreadForMenu({ ...ctx, school: ctx.school });
  return Response.json({ count }, { headers: { "Cache-Control": "no-store" } });
}
