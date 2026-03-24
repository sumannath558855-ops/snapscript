const curatedFontSet = [
  { family: "Inter", category: "sans-serif", score: 95, source: "fallback" },
  { family: "Roboto", category: "sans-serif", score: 93, source: "fallback" },
  { family: "Open Sans", category: "sans-serif", score: 90, source: "fallback" },
  { family: "Lato", category: "sans-serif", score: 88, source: "fallback" },
  { family: "Montserrat", category: "sans-serif", score: 86, source: "fallback" },
  { family: "Merriweather", category: "serif", score: 91, source: "fallback" },
  { family: "Lora", category: "serif", score: 88, source: "fallback" },
  { family: "Playfair Display", category: "serif", score: 84, source: "fallback" },
  { family: "Source Code Pro", category: "monospace", score: 90, source: "fallback" },
  { family: "IBM Plex Mono", category: "monospace", score: 86, source: "fallback" },
  { family: "Caveat", category: "handwriting", score: 90, source: "fallback" },
  { family: "Patrick Hand", category: "handwriting", score: 88, source: "fallback" },
  { family: "Shadows Into Light", category: "handwriting", score: 83, source: "fallback" }
];

function average(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function detectVisualStyle({ originalName = "", mimeType = "", text = "", words = [], confidence = 0 }) {
  const lowerName = String(originalName).toLowerCase();
  const combined = `${lowerName} ${mimeType} ${text.slice(0, 240).toLowerCase()}`;
  const averageWordLength = average(words.map((word) => String(word.text || "").length));
  const handwritingHints = ["note", "hand", "journal", "written", "scan"];
  const monospaceHints = ["code", "invoice", "receipt", "table"];
  const serifHints = ["book", "article", "letter", "essay"];

  const handwritten =
    confidence < 70 ||
    handwritingHints.some((hint) => combined.includes(hint)) ||
    averageWordLength < 4.2;

  let category = "sans-serif";
  if (handwritten) {
    category = "handwriting";
  } else if (monospaceHints.some((hint) => combined.includes(hint))) {
    category = "monospace";
  } else if (serifHints.some((hint) => combined.includes(hint))) {
    category = "serif";
  }

  return { handwritten, category };
}

function estimateLayoutStyle({ text = "", lines = [], words = [] }) {
  const trimmedText = String(text).trim();
  const lineCount = lines.length || trimmedText.split("\n").filter(Boolean).length || 1;
  const averageWordsPerLine = lineCount ? words.length / lineCount : 8;

  let alignment = "left";
  if (lineCount > 0) {
    const centeredLines = lines.filter((line) => {
      const bbox = line.bbox || {};
      const width = (bbox.x1 || 0) - (bbox.x0 || 0);
      const left = bbox.x0 || 0;
      return width > 0 && left > 80;
    });
    if (centeredLines.length > lineCount * 0.6) {
      alignment = "center";
    }
  }

  const fontSize = averageWordsPerLine < 5 ? 22 : averageWordsPerLine < 9 ? 18 : 15;
  const lineSpacing = lineCount > 14 ? 1.35 : 1.55;

  return { fontSize, lineSpacing, alignment };
}

async function getFontSuggestions({ category = "sans-serif", handwritten = false }) {
  const apiKey = process.env.GOOGLE_FONTS_API_KEY;
  const desiredCategory = handwritten ? "handwriting" : category;

  if (!apiKey) {
    return curatedFontSet
      .filter((font) => font.category === desiredCategory)
      .concat(curatedFontSet.filter((font) => font.category === "sans-serif"))
      .slice(0, 6);
  }

  try {
    const response = await fetch(
      `https://www.googleapis.com/webfonts/v1/webfonts?sort=popularity&key=${apiKey}`
    );
    if (!response.ok) {
      throw new Error(`Google Fonts API error ${response.status}`);
    }

    const data = await response.json();
    const fonts = Array.isArray(data.items) ? data.items : [];

    const normalized = fonts
      .map((font, index) => {
        const googleCategory =
          font.category === "handwriting" ? "handwriting" : font.category || "sans-serif";
        const categoryMatch =
          desiredCategory === googleCategory ||
          (desiredCategory === "sans-serif" && googleCategory === "sans-serif");
        return {
          family: font.family,
          category: googleCategory,
          score: Math.max(60, 100 - index),
          source: "google",
          url: `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
            font.family
          ).replace(/%20/g, "+")}:wght@400;700&display=swap`,
          categoryMatch
        };
      })
      .filter((font) => font.categoryMatch)
      .slice(0, 6)
      .map(({ categoryMatch, ...font }) => font);

    return normalized.length
      ? normalized
      : curatedFontSet.filter((font) => font.category === desiredCategory).slice(0, 6);
  } catch (error) {
    console.error(error);
    return curatedFontSet
      .filter((font) => font.category === desiredCategory)
      .concat(curatedFontSet.filter((font) => font.category === "sans-serif"))
      .slice(0, 6);
  }
}

module.exports = {
  detectVisualStyle,
  estimateLayoutStyle,
  getFontSuggestions
};
