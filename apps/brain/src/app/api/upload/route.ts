// app/api/upload/route.ts
import { NextRequest, NextResponse } from "next/server";
import path from "path";
import Busboy from "busboy";
import { Readable } from "stream";
import { prisma, getServerSession } from "@sre-monorepo/lib/server";
import { sendProgress } from "@/lib/upload-progress-manager";
import { saveUploadedFile } from "@/lib/storage";
import { analyzeArticle, analysisFailureReason, createBasicArticleNode } from "@/lib/articleAnalysis";

export const dynamic = "force-dynamic";

export const config = {
  api: {
    bodyParser: false,
  }
}

/**
 * POST /api/upload (multipart: file, title, sessionId, uploadId, author?,
 * year?, abstract?, keywords?, doi?) — upload a PDF article.
 * Saves the file + Article, then runs the AI analysis (lib/articleAnalysis).
 * If the AI part fails (scanned PDF, mcp-sre down, …) the upload still
 * succeeds: the article gets a basic node so it shows in the reference
 * list, and the response says `degraded` with the reason. The analysis can
 * be retried with POST /api/articles/[id]/reanalyze.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  return new Promise((resolve) => {
    const busboy = Busboy({ headers: Object.fromEntries(req.headers) });
    let title = "Untitled";
    let sessionId = "";
    let uploadId = "";
    let fileBuffer: Buffer;
    let uploadFileName = "";
    let originalFileName = "";
    let author = "";
    let year = "";
    let abstract = "";
    let keywords = "";
    let doi = "";

    const chunks: Buffer[] = [];

    busboy.on("file", (fieldname, file, info) => {
      // busboy 1.x passes an info object { filename, encoding, mimeType } as the
      // third argument, not the bare filename string. Fall back defensively in
      // case a different version passes a string.
      const infoAny = info as unknown as
        | string
        | { filename?: string }
        | undefined;
      const rawFilename =
        typeof infoAny === "string"
          ? infoAny
          : typeof infoAny?.filename === "string"
            ? infoAny.filename
            : "";
      const safeFileName = rawFilename || "document.pdf";
      const safeOriginalName = safeFileName.replace(/[^\w.\-]/g, "_");

      const fileExtension = path.extname(safeOriginalName);
      const fileBaseName = path.basename(safeOriginalName, fileExtension);

      originalFileName = fileBaseName;
      uploadFileName = `${fileBaseName}-${Date.now()}${fileExtension}`;

      file.on("data", (data) => chunks.push(data));
      file.on("end", () => {
        fileBuffer = Buffer.concat(chunks);
      });
    });

    busboy.on("field", (fieldname, val) => {
      if (fieldname === "title") title = val;
      else if (fieldname === "sessionId") sessionId = val;
      else if (fieldname === "uploadId") uploadId = val;
      else if (fieldname === "author") author = val;
      else if (fieldname === "year") year = val;
      else if (fieldname === "abstract") abstract = val;
      else if (fieldname === "keywords") keywords = val;
      else if (fieldname === "doi") doi = val;
    });

    busboy.on("finish", async () => {
      if (!uploadId) {
        console.error("❌ No uploadId provided from frontend");
        return resolve(NextResponse.json({error: 'Missing uploadId'}, {status: 400}));
      }

      const progress = (stage: string, value: number, message: string) =>
        sendProgress(uploadId, { type: 'progress', stage, progress: value, message });

      progress('authenticating', 10, 'Memverifikasi pengguna...');

      const session = await getServerSession();
      const user = session?.user;

      if (!user) {
        sendProgress(uploadId, { type: 'error', stage: 'error', progress: 0, message: 'Unauthorized' });
        return resolve(NextResponse.json({error: 'Unauthorized'}, {status: 401}));
      }

      const userId = user.id;

      try {
        if (title === "Untitled" && originalFileName) title = originalFileName;
        if (!fileBuffer?.length) throw new Error("File kosong atau tidak terkirim.");

        progress('uploading_file', 20, 'Mengunggah file ke cloud storage...');

        let publicUrl = "";
        try {
          const saved = await saveUploadedFile(fileBuffer, uploadFileName);
          const baseUrl = process.env.NEXT_PUBLIC_BRAIN_APP_URL || "http://brain.lvh.me:3000";
          publicUrl = `${baseUrl}${saved.url}`;
        } catch (uploadError: any) {
          console.error("Upload gagal:", uploadError.message);
          throw new Error(`Upload failed: ${uploadError.message}`);
        }

        progress('saving_database', 30, 'Menyimpan informasi artikel ke database...');

        const article = await prisma.article.create({
          data: {
            title,
            filePath: publicUrl,
            userId: userId,
            sessionId: sessionId || null,
            author: author || null,
            year: year || null,
            abstract: abstract || null,
            keywords: keywords || null,
            doi: doi || null,
          },
        });

        progress('ai_processing', 40, 'AI sedang menganalisis konten PDF...');

        // Best-effort from here on: keep the article/file if the AI part fails.
        try {
          const { parentNode, edges } = await analyzeArticle({
            article,
            pdfUrl: publicUrl,
            sessionId: sessionId || null,
            userId,
            progress,
          });

          sendProgress(uploadId, {
            type: 'complete',
            stage: 'completed',
            progress: 100,
            message: 'Upload berhasil diselesaikan!',
            result: { article, parentNode, edges }
          });

          resolve(
            NextResponse.json({
              uploadId,
              message: "File uploaded, article node and edges generated and processed successfully",
              article,
              parentNode,
              childNodes: [],
              edges,
            })
          );
        } catch (aiErr) {
          console.error("AI processing failed; completing upload with a basic node:", aiErr);
          const reason = analysisFailureReason(aiErr);
          let parentNode: Awaited<ReturnType<typeof createBasicArticleNode>> = null;
          try {
            parentNode = await createBasicArticleNode(article, publicUrl);
          } catch (nodeErr) {
            console.error("Creating the basic article node failed:", nodeErr);
          }
          sendProgress(uploadId, {
            type: 'complete',
            stage: 'completed',
            progress: 100,
            message: `Artikel tersimpan, tapi ${reason}. Ringkasan AI & peta konsep belum dibuat.`,
            result: { article, parentNode, edges: [] }
          });
          resolve(
            NextResponse.json({
              uploadId,
              message: "File uploaded and article saved, but the AI analysis failed; only a basic node was created.",
              warning: aiErr instanceof Error ? aiErr.message : "AI analysis failed",
              reason,
              degraded: true,
              article,
              parentNode,
              childNodes: [],
              edges: [],
            })
          );
        }

      } catch (err) {
        sendProgress(uploadId, {
          type: 'error',
          stage: 'error',
          progress: 0,
          message: `Processing failed: ${err instanceof Error ? err.message : 'Unknown error'}`
        });

        console.error("Processing error:", err);
        resolve(
          NextResponse.json(
            {
              message: "Processing failed",
              error: err instanceof Error ? err.message : "Unknown error",
            },
            { status: 500 }
          )
        );
      }
    });

    if (!req.body) {
      return resolve(NextResponse.json({ message: "No file data" }, { status: 400 }));
    }

    // Convert Web ReadableStream to Node.js Readable stream
    const stream = Readable.fromWeb(req.body as any);
    stream.pipe(busboy);
  });
}
