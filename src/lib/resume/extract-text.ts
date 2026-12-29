/** Runs in the browser, so the file itself is never uploaded. */
import { LIMITS } from '../limits';

export class FileError extends Error {}

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 15;

async function fromPdf(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
  const task = pdfjs.getDocument({ data });
  try {
    const doc = await task.promise;
    let text = '';
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGES); i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      text += content.items.map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : '') : '')).join('') + '\n';
    }
    return text;
  } catch (e) {
    throw new FileError(
      (e as Error).name === 'PasswordException'
        ? 'That PDF has a password. Save a copy without one and try again.'
        : 'That PDF couldn’t be opened.',
    );
  } finally {
    await task.destroy();
  }
}

async function fromDocx(data: ArrayBuffer): Promise<string> {
  const mammoth = await import('mammoth');
  try {
    return (await mammoth.extractRawText({ arrayBuffer: data })).value;
  } catch {
    throw new FileError('That Word file couldn’t be opened.');
  }
}

export async function extractText(file: File): Promise<{ text: string; cut: boolean }> {
  if (file.size > MAX_BYTES) throw new FileError('That file is over 10 MB. Try a smaller one.');
  const extension = file.name.split('.').pop()?.toLowerCase();
  let text: string;
  if (extension === 'pdf') text = await fromPdf(await file.arrayBuffer());
  else if (extension === 'docx') text = await fromDocx(await file.arrayBuffer());
  else if (extension === 'txt' || extension === 'md') text = await file.text();
  else throw new FileError('Use a PDF, a Word (.docx) or a text file.');

  if (text.replace(/\s/g, '').length < LIMITS.resumeMinChars)
    throw new FileError('There’s no readable text in that file. It may be a scan, so try a version saved from Word or Google Docs.');
  return { text: text.slice(0, LIMITS.resumeChars), cut: text.length > LIMITS.resumeChars };
}
