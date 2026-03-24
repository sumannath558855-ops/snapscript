const fs = require("fs");
const path = require("path");
const express = require("express");
const multer = require("multer");
const cors = require("cors");
const dotenv = require("dotenv");
const Tesseract = require("tesseract.js");
const pdfParse = require("pdf-parse");
const PDFDocument = require("pdfkit");
const { Packer, Document, Paragraph, TextRun } = require("docx");
const {
  getFontSuggestions,
  detectVisualStyle,
  estimateLayoutStyle
} = require("./utils/fontMatcher");

dotenv.config();

process.on("uncaughtException", (error) => {
  console.error("Uncaught exception", error);
});

process.on("unhandledRejection", (error) => {
  console.error("Unhandled rejection", error);
});

const app = express();
const PORT = process.env.PORT || 3000;
const uploadDir = path.join(__dirname, "..", "uploads");

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use("/uploads", express.static(uploadDir));
app.use(express.static(path.join(__dirname, "..", "frontend")));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = `${Date.now()}-${file.originalname.replace(/\s+/g, "-")}`;
    cb(null, safeName);
  }
});

const upload = multer({
  storage,
  fileFilter: (_req, file, cb) => {
    const allowedMimeTypes = [
      "image/jpeg",
      "image/png",
      "application/pdf"
    ];
    const allowedExtensions = [".jpg", ".jpeg", ".png", ".pdf"];
    const ext = path.extname(file.originalname || "").toLowerCase();

    if (allowedMimeTypes.includes(file.mimetype) || allowedExtensions.includes(ext)) {
      cb(null, true);
      return;
    }

    cb(new Error("Unsupported file type. Please upload JPG, PNG, or PDF."));
  },
  limits: {
    fileSize: 20 * 1024 * 1024
  }
});

const languageMap = {
  eng: "eng",
  english: "eng",
  spa: "spa",
  spanish: "spa",
  fra: "fra",
  french: "fra",
  deu: "deu",
  german: "deu",
  hin: "hin",
  hindi: "hin",
  ita: "ita",
  italian: "ita",
  por: "por",
  portuguese: "por"
};

function normalizeLanguage(language = "eng") {
  return languageMap[String(language).toLowerCase()] || "eng";
}

function ensureRewardCompleted(req, res, next) {
  const token = req.headers["x-reward-token"];
  if (token !== "reward-completed") {
    return res.status(403).json({
      error: "Rewarded ad must be completed before download."
    });
  }
  next();
}

function buildParagraphs(text, style = {}) {
  const lineSpacingTwips = Math.max(1, Number(style.lineSpacing) || 1.5) * 240;
  const fontSizeHalfPoints = Math.max(8, Number(style.fontSize) || 18) * 2;
  const alignment = ["left", "center", "right", "justify"].includes(style.alignment)
    ? style.alignment
    : "left";

  return String(text)
    .split("\n")
    .map((line) =>
      new Paragraph({
        alignment,
        spacing: {
          line: Math.round(lineSpacingTwips)
        },
        children: [
          new TextRun({
            text: line || " ",
            font: style.fontFamily || "Arial",
            size: Math.round(fontSizeHalfPoints)
          })
        ]
      })
    );
}

app.post("/api/ocr", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded." });
    }

    const language = normalizeLanguage(req.body.language);
    // PDFs get a direct text-extraction pass first. Images go straight through OCR.
    let words = [];
    let lines = [];
    let text = "";
    let confidence = 0;
    let pageCount = 1;

    if (req.file.mimetype === "application/pdf") {
      const buffer = fs.readFileSync(req.file.path);
      const parsed = await pdfParse(buffer);
      text = parsed.text || "";
      pageCount = parsed.numpages || 1;
      confidence = text.trim() ? 92 : 0;
    }

    if (!text.trim()) {
      const workerOptions = {
        logger: (info) => {
          if (process.env.NODE_ENV !== "production" && info.status) {
            console.log(`[OCR] ${info.status} ${Math.round((info.progress || 0) * 100)}%`);
          }
        }
      };

      try {
        const result = await Tesseract.recognize(req.file.path, language, workerOptions);
        words = result.data.words || [];
        lines = result.data.lines || [];
        text = result.data.text || "";
        confidence = result.data.confidence || 0;
      } catch (ocrError) {
        console.error("OCR worker failed", ocrError);
        return res.status(422).json({
          error:
            "This file could not be read for OCR. Try a clearer JPG, PNG, or a text-based PDF."
        });
      }
    }

    const previewUrl = `/uploads/${path.basename(req.file.path)}`;

    const visualStyle = detectVisualStyle({
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      text,
      words,
      confidence
    });

    const layout = estimateLayoutStyle({
      text,
      lines,
      words
    });

    const fontSuggestions = await getFontSuggestions({
      category: visualStyle.category,
      handwritten: visualStyle.handwritten
    });

    res.json({
      fileName: req.file.originalname,
      storedFileName: path.basename(req.file.path),
      previewUrl,
      text,
      confidence,
      language,
      wordCount: words.length,
      pageCount,
      style: {
        fontFamily: fontSuggestions[0]?.family || "Inter",
        fontCategory: visualStyle.category,
        isHandwritten: visualStyle.handwritten,
        fontSize: layout.fontSize,
        lineSpacing: layout.lineSpacing,
        alignment: layout.alignment
      },
      fontSuggestions
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "OCR failed. Try a clearer image or a smaller file."
    });
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  if (error instanceof multer.MulterError) {
    return res.status(400).json({ error: error.message });
  }

  if (error.message) {
    return res.status(400).json({ error: error.message });
  }

  return res.status(500).json({ error: "Unexpected server error." });
});

app.get("/api/fonts", async (req, res) => {
  try {
    const category = req.query.category || "sans-serif";
    const handwritten = req.query.handwritten === "true";
    const fontSuggestions = await getFontSuggestions({ category, handwritten });
    res.json({ fonts: fontSuggestions });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Unable to load font suggestions." });
  }
});

app.post("/api/export/txt", ensureRewardCompleted, (req, res) => {
  const { text = "" } = req.body;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="snapscript.txt"');
  res.send(text);
});

app.post("/api/export/pdf", ensureRewardCompleted, (req, res) => {
  try {
    const { text = "", style = {} } = req.body;
    const doc = new PDFDocument({ margin: 48, size: "A4" });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'attachment; filename="snapscript.pdf"');
    doc.pipe(res);

    const fontSize = Math.max(8, Number(style.fontSize) || 18);
    const lineGap = Math.max(0, ((Number(style.lineSpacing) || 1.5) - 1) * fontSize);

    doc.font("Helvetica");
    doc.fontSize(fontSize);
    doc.text(String(text), {
      align: style.alignment || "left",
      lineGap
    });
    doc.end();
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "PDF export failed." });
  }
});

app.post("/api/export/docx", ensureRewardCompleted, async (req, res) => {
  try {
    const { text = "", style = {} } = req.body;
    const doc = new Document({
      sections: [
        {
          properties: {},
          children: buildParagraphs(text, style)
        }
      ]
    });

    const buffer = await Packer.toBuffer(doc);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    res.setHeader("Content-Disposition", 'attachment; filename="snapscript.docx"');
    res.send(buffer);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Word export failed." });
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, app: "SnapScript" });
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "frontend", "index.html"));
});

app.listen(PORT, () => {
  console.log(`SnapScript running on http://localhost:${PORT}`);
});
