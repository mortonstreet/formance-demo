import { HttpError, readTenant } from "@/lib/server/tenant";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = new URL(req.url).searchParams.get("v");
  try {
    return Response.json(await readTenant(id, v ? Number(v) : undefined));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: e instanceof HttpError ? e.status : 500 });
  }
}
