// Safe, unified file parser for .txt, .pdf, and .docx files.
// Fixes original main.js bugs:
//   - Properly configures pdf.js workerSrc
//   - Checks if CDN libraries loaded (graceful offline error)
//   - Handles corrupted/encrypted PDFs and DOCX files via try/catch
//   - Detects unsupported extensions and empty/scanned PDF text

window.FileParser = (function () {
  const PDF_WORKER_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

  function ensurePdfWorker() {
    if (typeof pdfjsLib !== "undefined" && pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
    }
  }

  async function extractText(file) {
    if (!file) {
      throw new Error("No file selected.");
    }
    if (file.size > MAX_FILE_BYTES) {
      throw new Error("File is too large (max 10 MB).");
    }

    const parts = file.name.split(".");
    const ext = parts.length > 1 ? parts.pop().toLowerCase() : "";
    let text = "";

    if (ext === "txt" || ext === "md") {
      text = await file.text();
    } else if (ext === "pdf") {
      if (typeof pdfjsLib === "undefined") {
        throw new Error("PDF reader library failed to load. Check your internet connection or upload a .txt file.");
      }
      ensurePdfWorker();
      try {
        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
        const pageTexts = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          const lines = [];
          let lastY = null;
          content.items.forEach((item) => {
            const str = item.str || "";
            if (!str.trim()) return;
            const y = item.transform ? Math.round(item.transform[5]) : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
              lines.push("\n" + str);
            } else {
              lines.push(str);
            }
            lastY = y;
          });
          pageTexts.push(lines.join(" ").replace(/ \n /g, "\n"));
        }
        text = pageTexts.join("\n\n");
      } catch (err) {
        throw new Error(`Could not read PDF file (${err?.message || "possibly corrupted or password-protected"}).`);
      }
    } else if (ext === "docx") {
      if (typeof mammoth === "undefined") {
        throw new Error("DOCX reader library failed to load. Check your internet connection or upload a .txt file.");
      }
      try {
        const arrayBuffer = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer });
        text = result.value || "";
      } catch (err) {
        throw new Error(`Could not read DOCX file (${err?.message || "invalid document"}).`);
      }
    } else if (ext === "doc") {
      throw new Error("Legacy .doc binary format is not supported in the browser. Please save as .docx, .pdf, or .txt and re-upload.");
    } else {
      throw new Error(`Unsupported file type ".${ext || "unknown"}". Please upload a .txt, .pdf, or .docx file.`);
    }

    const cleaned = text.replace(/\r\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
    if (!cleaned) {
      throw new Error(
        ext === "pdf"
          ? "No readable text found in this PDF. It may be a scanned image PDF. Export a text-based PDF or upload a .txt/.docx file."
          : "The uploaded file appears to be empty."
      );
    }

    return {
      text: cleaned,
      filename: file.name,
      extension: ext,
      wordCount: (cleaned.match(/\b[\w'-]+\b/g) || []).length
    };
  }

  return { extractText };
})();
