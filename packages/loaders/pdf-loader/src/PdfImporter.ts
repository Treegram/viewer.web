import * as pdfjsLib from "pdfjs-dist";

/**
 * Configure le worker à utiliser pour pdf.js
 * À appeler dans l'application (hors du package)
 */
export function setPdfWorker(worker: Worker | string) {
  if (typeof worker === "string") {
    pdfjsLib.GlobalWorkerOptions.workerSrc = worker;
  } else {
    pdfjsLib.GlobalWorkerOptions.workerPort = worker;
  }
}

/**
 * An importer to convert PDF file into texture.
 */
export class PdfImporter {
  /**
   * Processes PDF data and converts it into a fragments format.
   * @param bytes Raw PDF file data as ArrayBuffer.
   */
  async process(buffer: ArrayBuffer, renderScale = 2.0): Promise<{
    canvas: HTMLCanvasElement;
    viewportHeight: number;
    viewportWidth: number;
  }> {
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const page = await pdf.getPage(1);

    // Ajuste l’échelle à la densité de l’écran
    const pixelRatio = window.devicePixelRatio || 1;
    const scale = renderScale * pixelRatio;

    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");

    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not acquire 2D canvas rendering context");
    }

    canvas.height = viewport.height;
    canvas.width = viewport.width;

    await page.render({ canvasContext: context, viewport, canvas }).promise;

    return { canvas, viewportHeight: viewport.height, viewportWidth: viewport.width };
  }
}