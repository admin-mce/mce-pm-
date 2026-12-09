import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function waitForDocumentReady(doc: Document): Promise<void> {
  const imgs = Array.from(doc.images);
  const imagePromises = imgs.map(
    (img) =>
      new Promise<void>((resolve) => {
        if (img.complete) {
          resolve();
          return;
        }
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      })
  );

  const fontPromise = doc.fonts?.ready ?? Promise.resolve();
  await Promise.race([
    Promise.all([fontPromise, ...imagePromises]),
    new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
  ]);
  await new Promise<void>((resolve) => window.setTimeout(resolve, 120));
}

export async function renderA4HtmlToPdfFile(
  html: string,
  filename: string
): Promise<{ blob: Blob; file: File; filename: string }> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = '794px';
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  try {
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) {
      throw new Error('ไม่สามารถเตรียมหน้าเอกสารสำหรับสร้างไฟล์ PDF ได้');
    }

    iframeDoc.open();
    iframeDoc.write(html);
    iframeDoc.close();

    await waitForDocumentReady(iframeDoc);

    const sheetEl = iframeDoc.querySelector('.a4-sheet') as HTMLElement | null;
    if (!sheetEl) {
      throw new Error('ไม่พบเนื้อหาใบงานสำหรับสร้าง PDF');
    }

    const fullHeight = Math.max(sheetEl.scrollHeight + 20, 1123);
    iframe.style.height = `${fullHeight}px`;

    const canvas = await html2canvas(sheetEl, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      windowWidth: 794,
      windowHeight: fullHeight,
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.96);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidth = 210;
    const pageHeight = 297;
    const marginX = 5;
    const marginY = 5;
    const availW = pageWidth - marginX * 2;
    const availH = pageHeight - marginY * 2;

    const imgNaturalRatio = canvas.height / canvas.width;
    let renderW = availW;
    let renderH = renderW * imgNaturalRatio;

    if (renderH > availH) {
      renderH = availH;
      renderW = renderH / imgNaturalRatio;
    }

    const offsetX = (pageWidth - renderW) / 2;
    pdf.addImage(imgData, 'JPEG', offsetX, marginY, renderW, renderH, undefined, 'FAST');

    const blob = pdf.output('blob');
    const file = new File([blob], filename, { type: 'application/pdf' });
    return { blob, file, filename };
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

export async function downloadPdfFromA4Html(html: string, filename: string): Promise<string> {
  const { blob } = await renderA4HtmlToPdfFile(html, filename);
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function printA4HtmlViaIframe(
  printHtml: string,
  captureHtml: string,
  fallbackFilename: string,
  options?: { allowDownloadFallback?: boolean }
): Promise<{ printed: boolean; fallbackPdfFilename?: string }> {
  const allowDownloadFallback = options?.allowDownloadFallback !== false;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = '794px';
  iframe.style.height = '1123px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const cleanupIframe = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1500);
  };

  try {
    const iframeWin = iframe.contentWindow;
    const iframeDoc = iframe.contentDocument || iframeWin?.document;
    if (!iframeWin || !iframeDoc) {
      cleanupIframe();
      if (!allowDownloadFallback) {
        return { printed: false };
      }
      const filename = await downloadPdfFromA4Html(captureHtml, fallbackFilename);
      return { printed: false, fallbackPdfFilename: filename };
    }

    iframeDoc.open();
    iframeDoc.write(printHtml);
    iframeDoc.close();
    await waitForDocumentReady(iframeDoc);

    let printTriggered = false;
    const onBeforePrint = () => {
      printTriggered = true;
    };
    iframeWin.addEventListener('beforeprint', onBeforePrint, { once: true });
    window.addEventListener('beforeprint', onBeforePrint, { once: true });

    try {
      iframeWin.focus();
      iframeWin.print();
    } catch {
      printTriggered = false;
    }

    await new Promise<void>((resolve) => window.setTimeout(resolve, 450));
    iframeWin.removeEventListener('beforeprint', onBeforePrint);
    window.removeEventListener('beforeprint', onBeforePrint);

    if (printTriggered) {
      cleanupIframe();
      return { printed: true };
    }

    cleanupIframe();
    if (!allowDownloadFallback) {
      return { printed: false };
    }
    const filename = await downloadPdfFromA4Html(captureHtml, fallbackFilename);
    return { printed: false, fallbackPdfFilename: filename };
  } catch {
    cleanupIframe();
    if (!allowDownloadFallback) {
      return { printed: false };
    }
    const filename = await downloadPdfFromA4Html(captureHtml, fallbackFilename);
    return { printed: false, fallbackPdfFilename: filename };
  }
}
