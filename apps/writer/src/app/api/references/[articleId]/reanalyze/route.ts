import { NextResponse } from "next/server";
import { getServerSession } from "@sre-monorepo/lib/server";

/**
 * POST /api/references/:articleId/reanalyze — "Analisis AI" on a PDF
 * reference whose AI analysis failed at upload time (only a basic node was
 * made). Hands it to brain's POST /api/articles/:id/reanalyze, which checks
 * access (same rule as the other /api/references routes) and updates the
 * node with the AI summary + edges.
 */

export const maxDuration = 300;

type Params = { params: Promise<{ articleId: string }> };

export async function POST(request: Request, { params }: Params) {
  const user = (await getServerSession())?.user;
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { articleId } = await params;

  const brainUrl = (process.env.BRAIN_INTERNAL_URL || process.env.NEXT_PUBLIC_BRAIN_APP_URL || "").replace(/\/$/, "");
  if (!brainUrl) return NextResponse.json({ error: "Alamat aplikasi brain (NEXT_PUBLIC_BRAIN_APP_URL) belum diatur." }, { status: 500 });

  let res: Response;
  try {
    // Brain authenticates with the same login cookie, so forward it as-is.
    res = await fetch(`${brainUrl}/api/articles/${encodeURIComponent(articleId)}/reanalyze`, {
      method: "POST",
      headers: { cookie: request.headers.get("cookie") ?? "" },
    });
  } catch (err) {
    console.error("[references/reanalyze] brain unreachable:", err);
    return NextResponse.json({ error: "Aplikasi brain tidak bisa dihubungi." }, { status: 502 });
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    return NextResponse.json({ error: body.error || `Analisis ulang gagal (${res.status}).` }, { status: res.status });
  }
  return NextResponse.json({
    article: body.article ?? null,
    edges: Array.isArray(body.edges) ? body.edges.length : 0,
  });
}
