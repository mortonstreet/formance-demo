import { canEdit, viewOnly } from "@/lib/server/access";
import type { JournalLine } from "@/lib/accounting";
import { createJournalEntry, session } from "@/lib/server/quickbooks";

export async function POST(req: Request) {
  if (!(await canEdit())) return viewOnly();
  const s = await session().catch(() => null);
  if (!s) return Response.json({ error: "QuickBooks is not connected" }, { status: 401 });
  const body = (await req.json()) as { docNumber: string; privateNote: string; lines: JournalLine[] };
  const debits = body.lines.reduce((a, l) => a + l.debit, 0);
  const credits = body.lines.reduce((a, l) => a + l.credit, 0);
  if (!body.lines?.length || debits !== credits) return Response.json({ error: "Journal is not balanced" }, { status: 400 });
  try {
    return Response.json(await createJournalEntry(s, body));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
