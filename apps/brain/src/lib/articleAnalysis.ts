import { prisma, upsertGraphNode, createGraphEdge, arcadeCommand } from "@sre-monorepo/lib/server";

/**
 * AI analysis of an uploaded PDF article, shared by POST /api/upload and
 * POST /api/articles/[id]/reanalyze:
 *   1. mcp-sre `process_pdf` (text extraction → vector DB → gpt-4o summary),
 *   2. the article's concept-map node (created, or updated when one exists —
 *      e.g. the basic node left by a failed earlier attempt),
 *   3. mcp-sre `generate_edges_from_all_nodes` + Edge rows for the session,
 *   4. TokenUsage.
 * Throws when step 1 fails; edge generation is best-effort.
 */

type Progress = (stage: string, progress: number, message: string) => void;

interface ArticleForAnalysis {
  id: string;
  title: string;
}

interface GeneratedArticleNode {
  label: string;
  type: string;
  title: string | null;
  content: string;
  att_goal: string | null;
  att_method: string | null;
  att_background: string | null;
  att_future: string | null;
  att_gaps: string | null;
  att_url: string | null;
}

interface EdgeDataFromAI {
  from: string;
  to: string;
  relation: string;
  label: string;
}

const NODE_FIELDS = {
  id: true,
  label: true,
  title: true,
  att_goal: true,
  att_method: true,
  att_background: true,
  att_future: true,
  att_gaps: true,
  att_url: true,
  articleId: true,
} as const;

/** Text payload of an MCP tools/call response ({result:{content:[{type:"text",text}]}}). */
function mcpText(body: any): string | undefined {
  const content = body?.result?.content;
  if (Array.isArray(content) && content[0]?.type === "text" && typeof content[0].text === "string") return content[0].text;
  if (typeof body?.result === "string") return body.result;
  if (body?.result !== undefined) return JSON.stringify(body.result);
  return undefined;
}

async function callMcp(name: string, args: Record<string, unknown>, id: number) {
  const pyUrl = (process.env.PY_URL || "").replace(/\/$/, "");
  if (!pyUrl) throw new Error("PY_URL (mcp-sre) belum diatur.");
  return fetch(`${pyUrl}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "tools/call", params: { name, arguments: args }, id }),
  });
}

/** Short, user-facing reason for a failed analysis (shown in the writer). */
export function analysisFailureReason(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (/empty or text extraction failed|text extraction error/i.test(msg)) {
    return "teks PDF tidak bisa dibaca (kemungkinan PDF hasil scan/gambar)";
  }
  if (/Failed to download PDF/i.test(msg)) return "server AI tidak bisa mengunduh PDF-nya";
  if (/fetch failed|ECONNREFUSED|PY_URL/i.test(msg)) return "server AI (mcp-sre) tidak bisa dihubungi";
  return "analisis AI gagal";
}

/** Basic node for an article the AI could not analyse, so it still shows in the reference list. */
export async function createBasicArticleNode(article: ArticleForAnalysis & { abstract?: string | null }, pdfUrl: string) {
  const existing = await prisma.node.findFirst({ where: { articleId: article.id }, select: { id: true } });
  if (existing) return null;
  const title = article.title || "Artikel";
  const node = await prisma.node.create({
    data: {
      label: title.length > 80 ? `${title.slice(0, 77)}...` : title,
      title,
      type: "article",
      content: article.abstract || title,
      att_background: article.abstract || null,
      att_url: pdfUrl || null,
      articleId: article.id,
    },
  });
  await upsertGraphNode(node); // ArcadeDB mirror; never throws
  await removeDuplicateBasicNodes(article.id);
  return node;
}

/**
 * Keeps one node per article: the AI-analysed one if there is one, else the
 * oldest id. Extra basic nodes (no AI goal/method) — e.g. one the writer's
 * /api/nodes added while this analysis ran — are removed. Never throws.
 */
async function removeDuplicateBasicNodes(articleId: string) {
  try {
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
        console.error("[articleAnalysis] removing duplicate node from ArcadeDB failed:", err);
      }
    }
  } catch (err) {
    console.error("[articleAnalysis] removing duplicate basic nodes failed:", err);
  }
}

export async function analyzeArticle(opts: {
  article: ArticleForAnalysis;
  pdfUrl: string;
  sessionId: string | null;
  userId: string;
  progress?: Progress;
}) {
  const { article, pdfUrl, sessionId, userId } = opts;
  const progress: Progress = opts.progress ?? (() => {});

  // 1. PDF → text → vector DB → summary node data.
  const mcpResponse = await callMcp(
    "process_pdf",
    {
      pdf_url: pdfUrl,
      session_id: sessionId ?? "",
      node_id: article.id,
      metadata: { title: article.title, article_id: article.id },
    },
    1
  );
  progress("generating_nodes", 60, "Memproses hasil analisis AI...");
  if (!mcpResponse.ok) {
    const errorBody = await mcpResponse.text();
    console.error("[articleAnalysis] process_pdf failed:", mcpResponse.status, errorBody);
    throw new Error(`Python server failed for node generation/vector DB: ${mcpResponse.status} ${errorBody}`);
  }
  const mcpBody = await mcpResponse.json();
  if (mcpBody?.error) throw new Error(`process_pdf: ${mcpBody.error.message || JSON.stringify(mcpBody.error)}`);
  const raw = mcpText(mcpBody);
  if (!raw) throw new Error("Python returned an unexpected result structure.");
  const parsed = JSON.parse(raw);
  const generated: GeneratedArticleNode | null = parsed?.generated_article_node || null;
  if (!generated) throw new Error("Python did not return article node data.");
  const tokenUsage = parsed?.token_usage || null;

  // 2. The article's node: update the basic one if there is one, else create.
  progress("generating_nodes", 70, "Membuat node artikel...");
  const nodeData = {
    label: generated.label,
    title: article.title,
    type: generated.type || "article",
    content: generated.content,
    att_url: generated.att_url || pdfUrl,
    att_goal: generated.att_goal,
    att_method: generated.att_method,
    att_background: generated.att_background,
    att_future: generated.att_future,
    att_gaps: generated.att_gaps,
  };
  const existing = await prisma.node.findFirst({ where: { articleId: article.id }, select: { id: true } });
  const parentNode = existing
    ? await prisma.node.update({ where: { id: existing.id }, data: nodeData })
    : await prisma.node.create({ data: { ...nodeData, articleId: article.id } });
  await upsertGraphNode(parentNode); // ArcadeDB mirror; never throws
  await removeDuplicateBasicNodes(article.id);

  // 3. Edges to the other articles of the session (best-effort).
  const createdEdges: any[] = [];
  let edgeTokenUsage: any = null;
  if (sessionId) {
    progress("generating_edges", 80, "Menganalisis hubungan dengan dokumen lain...");
    const nodes = await prisma.node.findMany({
      where: { article: { sessionId } },
      select: NODE_FIELDS,
    });
    if (!nodes.some((n) => n.id === parentNode.id)) {
      nodes.push({
        id: parentNode.id,
        label: parentNode.label,
        title: parentNode.title,
        att_goal: parentNode.att_goal,
        att_method: parentNode.att_method,
        att_background: parentNode.att_background,
        att_future: parentNode.att_future,
        att_gaps: parentNode.att_gaps,
        att_url: parentNode.att_url,
        articleId: parentNode.articleId,
      });
    }

    if (nodes.length > 1) {
      let generatedEdges: EdgeDataFromAI[] = [];
      try {
        const edgeResponse = await callMcp("generate_edges_from_all_nodes", { all_nodes_data: nodes }, 2);
        if (!edgeResponse.ok) {
          console.error("[articleAnalysis] edge generation failed:", edgeResponse.status, await edgeResponse.text());
        } else {
          const rawEdges = mcpText(await edgeResponse.json());
          if (rawEdges) {
            let result = JSON.parse(rawEdges);
            if (result?.edges && typeof result.edges === "object" && result.edges.edges) result = result.edges;
            if (Array.isArray(result?.edges)) {
              generatedEdges = result.edges;
              edgeTokenUsage = result.token_usage || null;
            } else if (Array.isArray(result)) {
              generatedEdges = result;
            }
          }
        }
      } catch (err) {
        console.error("[articleAnalysis] error parsing edge response:", err);
      }

      if (generatedEdges.length) progress("generating_edges", 90, "Menyimpan koneksi antar dokumen...");
      for (const edgeData of generatedEdges) {
        const from = nodes.find((n) => n.id === edgeData.from);
        const to = nodes.find((n) => n.id === edgeData.to);
        if (!from || !to) {
          console.warn(`[articleAnalysis] skipping edge with unknown node: ${edgeData.from} -> ${edgeData.to}`);
          continue;
        }
        try {
          const edge = await prisma.edge.create({
            data: {
              fromId: from.id,
              toId: to.id,
              label: edgeData.label || "related_to",
              relation: edgeData.relation || "related_to",
              color: "gray",
              articleId: article.id,
            },
          });
          createdEdges.push(edge);
          await createGraphEdge(edge); // ArcadeDB mirror; never throws
        } catch (error: any) {
          if (error.code !== "P2002") console.error(`[articleAnalysis] error saving edge: ${error.message}`);
        }
      }
    }
  }

  // 4. Token usage (node + edge generation).
  const sum = (key: string) => (tokenUsage?.[key] || 0) + (edgeTokenUsage?.[key] || 0);
  try {
    await prisma.tokenUsage.create({
      data: {
        userId,
        sessionId: sessionId || null,
        tokensUsed: sum("total_tokens"),
        inputTokens: sum("input_tokens"),
        outputTokens: sum("output_tokens"),
        model: "gpt-4o",
        purpose: "upload-analysis",
        metadata: {
          articleId: article.id,
          articleTitle: article.title,
          breakdown: { node_generation: tokenUsage, edge_generation: edgeTokenUsage },
        },
      },
    });
  } catch (err) {
    console.error("[articleAnalysis] saving token usage failed:", err);
  }

  return { parentNode, edges: createdEdges };
}
