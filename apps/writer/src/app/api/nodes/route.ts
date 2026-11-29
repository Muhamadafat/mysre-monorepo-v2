import { NextRequest, NextResponse } from "next/server";
import { prisma, getServerSession, upsertGraphNode, arcadeCommand } from "@sre-monorepo/lib/server";
import { canAccessWriterSession } from "@/lib/writerSessionAccess";

/**
 * Concept-map nodes (the project's "Referensi Pustaka", also the AI
 * writer's grounding context) for a writer project.
 *
 * `projectId` is either a WriterSession id or a BrainstormingSession id.
 * Nodes always come from the PROJECT OWNER's articles, and access is
 * granted to the owner AND to invited collaborators — previously every
 * lookup was filtered by the requesting user's id, so a collaborator got an
 * empty list (no references, and the AI refused to write for lack of
 * context). The user is taken from the server-side session; the old
 * client-supplied `sessionId` (user id) query param is ignored, since
 * trusting it let anyone read anyone's nodes by editing the URL.
 */
export async function GET(req: NextRequest) {
  try {
    const authSession = await getServerSession();
    const user = authSession?.user;
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const projectId = new URL(req.url).searchParams.get("projectId");
    if (!projectId) {
      return NextResponse.json({ error: "Missing projectId" }, { status: 400 });
    }

    let ownerId: string | null = null;
    let brainstormingSessionId: string | null = null;

    const writerSession = await prisma.writerSession.findUnique({
      where: { id: projectId },
      select: { id: true, userId: true, brainstormingSessionId: true },
    });

    if (writerSession) {
      if (!(await canAccessWriterSession(writerSession.id, user.id))) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      ownerId = writerSession.userId;
      brainstormingSessionId = writerSession.brainstormingSessionId;
    } else {
      const brainstormingSession = await prisma.brainstormingSession.findUnique({
        where: { id: projectId },
        select: { id: true, userId: true },
      });
      if (!brainstormingSession) {
        return NextResponse.json([]);
      }
      // The owner, or a collaborator on one of the owner's writer sessions
      // built from this brainstorming session.
      const allowed =
        brainstormingSession.userId === user.id ||
        (await prisma.writerSession.count({
          where: {
            brainstormingSessionId: brainstormingSession.id,
            collaborators: { some: { userId: user.id } },
          },
        })) > 0;
      if (!allowed) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      ownerId = brainstormingSession.userId;
      brainstormingSessionId = brainstormingSession.id;
    }

    if (!brainstormingSessionId || !ownerId) {
      return NextResponse.json([]);
    }

    await addBasicNodesForBareArticles(brainstormingSessionId);

    const nodes = await prisma.node.findMany({
      where: {
        // Every article in the project's brainstorming session, whoever
        // uploaded it — collaborators can add references from the writer's
        // "+" (see /api/references/upload), not only the owner.
        article: {
          sessionId: brainstormingSessionId, // Article.sessionId = brainstormingSessionId
        },
      },
      include: {
        article: {
          select: {
            id: true,
            title: true,
            author: true,
            year: true,
            doi: true,
            filePath: true,
            abstract: true,
            keywords: true,
            userId: true,
            sessionId: true,
            session: { select: { id: true, title: true } },
          },
        },
      },
    });

    return NextResponse.json(nodes);
  } catch (error: any) {
    console.error("Error fetching nodes: ", error);
    return NextResponse.json(
      { error: "Failed to fetch nodes", details: error.message },
      { status: 500 }
    );
  }
}

/**
 * Articles of the session that have no node at all — uploads whose AI
 * analysis failed before brain created a basic node for them (e.g. PDFs
 * whose text had NUL characters, 2026-11-25) — get a basic "article" node,
 * so they show in "Referensi Pustaka" and can be re-analysed with
 * "Analisis AI". Never fails the request.
 */
async function addBasicNodesForBareArticles(sessionId: string) {
  try {
    const bare = await prisma.article.findMany({
      // Older than 3 minutes: a fresh upload may still be in its AI analysis,
      // which creates the node itself.
      where: { sessionId, nodes: { none: {} }, createdAt: { lt: new Date(Date.now() - 3 * 60_000) } },
      select: { id: true, title: true, abstract: true, filePath: true },
      take: 50,
    });
    for (const article of bare) {
      const title = article.title || "Artikel";
      const node = await prisma.node.create({
        data: {
          label: title.length > 80 ? `${title.slice(0, 77)}...` : title,
          title,
          type: "article",
          content: article.abstract || title,
          att_background: article.abstract || null,
          att_url: article.filePath || null,
          articleId: article.id,
        },
      });
      await upsertGraphNode(node); // ArcadeDB mirror; never throws
      await removeDuplicateBasicNodes(article.id);
    }
  } catch (err) {
    console.error("[nodes] adding basic nodes for bare articles failed:", err);
  }
}

/**
 * Two requests at the same moment (two collaborators opening the project)
 * can both add a basic node for the same article. Keeps one node per
 * article: the AI-analysed one if there is one, else the oldest id; extra
 * basic nodes (no AI goal/method) are removed. Same rule in brain's
 * lib/articleAnalysis.ts.
 */
async function removeDuplicateBasicNodes(articleId: string) {
  const nodes = await prisma.node.findMany({
    where: { articleId },
    select: { id: true, att_goal: true, att_method: true },
    orderBy: { id: "asc" },
  });
  if (nodes.length <= 1) return;
  const keep = nodes.find((n) => n.att_goal || n.att_method) ?? nodes[0];
  const extra = nodes.filter((n) => n.id !== keep.id && !n.att_goal && !n.att_method).map((n) => n.id);
  if (!extra.length) return;
  await prisma.node.deleteMany({ where: { id: { in: extra } } });
  for (const id of extra) {
    try {
      await arcadeCommand("DELETE FROM Node WHERE id = :id", { id });
    } catch (err) {
      console.error("[nodes] removing duplicate node from ArcadeDB failed:", err);
    }
  }
}
