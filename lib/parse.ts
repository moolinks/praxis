import mammoth from 'mammoth';
import { extractText as pdfExtractText } from 'unpdf';

export interface ParsedDoc {
  title: string;
  text: string;
  chars: number;
}

/** Best-effort text extraction for the formats a learner is likely to paste in. */
export async function parseFile(file: File): Promise<ParsedDoc> {
  const name = (file.name || 'untitled').toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  let text = '';

  if (name.endsWith('.pdf')) {
    const result = await pdfExtractText(new Uint8Array(buffer), { mergePages: true });
    text = Array.isArray(result.text) ? result.text.join('\n\n') : result.text;
  } else if (name.endsWith('.docx')) {
    const result = await mammoth.extractRawText({ buffer });
    text = result.value;
  } else if (name.endsWith('.doc')) {
    throw new Error(`旧版 .doc 无法解析（${file.name}），请另存为 .docx 或 PDF 再上传`);
  } else if (/\.(txt|md|markdown|csv|json|py|ts|js|html?)$/.test(name)) {
    text = buffer.toString('utf8');
  } else {
    throw new Error(`不支持的文件类型：${file.name}（支持 PDF / DOCX / TXT / MD）`);
  }

  const clean = text.replace(/\r\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  if (clean.length < 40) {
    throw new Error(`${file.name} 里几乎没抽到文字（可能是扫描件或纯图片），换一份文本版试试`);
  }
  return { title: file.name, text: clean, chars: clean.length };
}
