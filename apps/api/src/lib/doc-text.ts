import { inflateRawSync } from "node:zlib";
import { pdfText } from "./email-digest.js";

const MAX = 4 * 1024 * 1024;

/** Reads one entry from a ZIP archive (enough for .docx) using the central directory. */
export function zipEntry(zip: Buffer, name: string): Buffer | null {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0 || eocd + 22 > zip.length) return null;
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < count && p + 46 <= zip.length; i++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) return null;
    const method = zip.readUInt16LE(p + 10), compressed = zip.readUInt32LE(p + 20), size = zip.readUInt32LE(p + 24);
    const nameLen = zip.readUInt16LE(p + 28), extraLen = zip.readUInt16LE(p + 30), commentLen = zip.readUInt16LE(p + 32), local = zip.readUInt32LE(p + 42);
    const entryName = zip.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    if (entryName === name) {
      if (size > MAX * 4 || local + 30 > zip.length) return null;
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + compressed);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX * 4 });
      return null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

export function docxText(bytes: Buffer): string | null {
  const xml = zipEntry(bytes, "word/document.xml")?.toString("utf8");
  if (!xml) return null;
  return xml
    .replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>|<\/w:p>/g, "\n").replace(/<w:tc>/g, "\t")
    .replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function htmlText(html: string) {
  return html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d)>/gi, "\n").replace(/<\/t[dh]>/gi, "\t")
    .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export type AttachmentText = { name: string; text: string | null; note: string | null };

/** Text of an attachment for extraction. Images and scanned PDFs return a note for manual review (no OCR engine is bundled). */
export async function attachmentText(name: string, contentType: string, bytes: Buffer): Promise<AttachmentText> {
  if (bytes.length > MAX) return { name, text: null, note: "Attachment larger than 4 MB; review manually." };
  const lower = name.toLowerCase();
  try {
    if (lower.endsWith(".pdf") || contentType === "application/pdf") {
      const text = await pdfText(bytes);
      return text ? { name, text, note: null } : { name, text: null, note: "Scanned PDF with no readable text; review manually." };
    }
    if (lower.endsWith(".docx") || contentType.includes("wordprocessingml")) {
      const text = docxText(bytes);
      return text ? { name, text, note: null } : { name, text: null, note: "Word document could not be read; review manually." };
    }
    if (/\.(?:txt|csv)$/.test(lower) || contentType.startsWith("text/plain") || contentType === "text/csv") return { name, text: bytes.toString("utf8"), note: null };
    if (/\.html?$/.test(lower) || contentType === "text/html") return { name, text: htmlText(bytes.toString("utf8")), note: null };
    if (/\.(?:jpe?g|png|heic|gif|tiff?|webp)$/.test(lower) || contentType.startsWith("image/")) return { name, text: null, note: "Image attachment (photo or scan) kept for review; text is not read automatically." };
    if (lower.endsWith(".doc")) return { name, text: null, note: "Older Word format (.doc) is not read automatically; review manually." };
  } catch {
    return { name, text: null, note: "Attachment could not be read; review manually." };
  }
  return { name, text: null, note: null };
}

/** Splits an mbox file into individual RFC 822 messages. */
export function splitMbox(bytes: Buffer): Buffer[] {
  const text = bytes.toString("binary");
  const parts = text.split(/^From [^\r\n]*\r?\n/m).filter((p) => p.trim().length > 0);
  return parts.map((p) => Buffer.from(p.replace(/^>(>*From )/gm, "$1"), "binary"));
}
