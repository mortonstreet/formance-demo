import { canEdit, viewOnly } from "@/lib/server/access";
import { connection } from "next/server";
import { createTenant, listTenants } from "@/lib/server/tenant";
import { getStore } from "@/lib/server/store";

export async function GET() {
  await connection();
  return Response.json({ tenants: await listTenants(), store: getStore().kind });
}

export async function POST(req: Request) {
  if (!(await canEdit())) return viewOnly();
  const body = await req.json();
  if (!body?.name?.trim()) return Response.json({ error: "name required" }, { status: 400 });
  const id = await createTenant({
    name: String(body.name).trim().slice(0, 60),
    segment: String(body.segment ?? ""),
    playbookId: body.playbookId,
    payroll: String(body.payroll ?? "rippling"),
    accounting: String(body.accounting ?? "quickbooks"),
    customers: Array.isArray(body.customers) ? body.customers.map(String).slice(0, 20) : [],
    employers: Array.isArray(body.employers) ? body.employers.map(String).slice(0, 10) : [],
  });
  return Response.json({ id });
}
