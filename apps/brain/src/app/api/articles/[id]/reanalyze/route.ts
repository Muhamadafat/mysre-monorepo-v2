import { NextResponse } from "next/server";
import { prisma, getServerSession } from "@sre-monorepo/lib/server";
import { analyzeArticle, analysisFailureReason } from "@/lib/articleAnalysis";

/**
 * POST /api/articles/:id/reanalyze — runs the AI analysis of an uploaded PDF
 * article again (e.g. after it failed during upload, when only a basic node
 * was created). Updates the article's node and adds edges.
 *
 * Allowed for the uploader, the owner of the article's brainstorming
 * session, or the owner/collaborator of a writer project built on it.
 */

export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  const user = (await getServerSession())?.user;
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = String(user.id);
  const { id } = await params;

  const article = await prisma.article.findUnique({
    where: { id },
    select: { id: true, title: true, filePath: true, userId: true, sessionId: true, session: { select: { userId: true } } },
  });
  if (!article) return NextResponse.json({ error: "Artikel tidak ditemukan." }, { status: 404 });

  const allowed =
    article.userId === userId ||
    article.session?.userId === userId ||
    (!!article.sessionId &&
      (await prisma.writerSession.count({
        where: {
          brainstormingSessionId: article.sessionId,
          OR: [{ userId }, { collaborators: { some: { userId } } }],
        },
      })) > 0);
  if (!allowed) return NextResponse.json({ error: "Anda bukan pemilik atau kolaborator proyek ini, jadi tidak bisa mengubah Referensi Pustaka. Minta pemilik proyek mengundang Anda sebagai kolaborator." }, { status: 403 });

  if (!/\.pdf($|\?)/i.test(article.filePath)) {
    return NextResponse.json({ error: "Artikel ini tidak punya PDF untuk dianalisis." }, { status: 400 });
  }

  try {
    const { parentNode, edges } = await analyzeArticle({
      article,
      pdfUrl: article.filePath,
      sessionId: article.sessionId,
      userId,
    });
    return NextResponse.json({ article: { id: article.id, title: article.title }, parentNode, edges });
  } catch (err) {
    console.error("[articles/reanalyze] analysis failed:", err);
    const reason = analysisFailureReason(err);
    return NextResponse.json({ error: `Analisis AI gagal: ${reason}.`, reason }, { status: 502 });
  }
}
