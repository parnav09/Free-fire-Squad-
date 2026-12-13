type WorkerScope = {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

type EncodedPage = { width: number; height: number; bytes: Uint8Array };
const scope = self as unknown as WorkerScope;
const pages: EncodedPage[] = [];
const encoder = new TextEncoder();
const ascii = (value: string) => encoder.encode(value);
const asArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
};

function pageSize(width: number, height: number) {
  return width >= height ? { width: 842, height: 595 } : { width: 595, height: 842 };
}

function buildPdf(images: EncodedPage[]): Blob {
  const objects: ArrayBuffer[][] = [];
  const pageIds = images.map((_, index) => 3 + index * 3);
  objects[1] = [asArrayBuffer(ascii("<< /Type /Catalog /Pages 2 0 R >>"))];
  objects[2] = [asArrayBuffer(ascii("<< /Type /Pages /Kids [" + pageIds.map(id => id + " 0 R").join(" ") + "] /Count " + images.length + " >>"))];

  images.forEach((page, index) => {
    const pageId = pageIds[index], contentId = pageId + 1, imageId = pageId + 2;
    const box = pageSize(page.width, page.height);
    const scale = Math.min(box.width / page.width, box.height / page.height);
    const drawWidth = page.width * scale, drawHeight = page.height * scale;
    const x = (box.width - drawWidth) / 2, y = (box.height - drawHeight) / 2;
    const stream = ascii("q " + drawWidth.toFixed(3) + " 0 0 " + drawHeight.toFixed(3) + " " + x.toFixed(3) + " " + y.toFixed(3) + " cm /Im0 Do Q");
    objects[pageId] = [asArrayBuffer(ascii("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + box.width + " " + box.height + "] /Resources << /XObject << /Im0 " + imageId + " 0 R >> >> /Contents " + contentId + " 0 R >>"))];
    objects[contentId] = [asArrayBuffer(ascii("<< /Length " + stream.byteLength + " >>\nstream\n")), asArrayBuffer(stream), asArrayBuffer(ascii("\nendstream"))];
    objects[imageId] = [
      asArrayBuffer(ascii("<< /Type /XObject /Subtype /Image /Width " + page.width + " /Height " + page.height + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + page.bytes.byteLength + " >>\nstream\n")),
      asArrayBuffer(page.bytes),
      asArrayBuffer(ascii("\nendstream"))
    ];
  });

  const header = ascii("%PDF-1.4\n%âãÏÓ\n");
  const parts: BlobPart[] = [asArrayBuffer(header)];
  const offsets: number[] = [0];
  let byteOffset = header.byteLength;
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = byteOffset;
    const prefix = ascii(id + " 0 obj\n"), suffix = ascii("\nendobj\n");
    parts.push(asArrayBuffer(prefix), ...objects[id], asArrayBuffer(suffix));
    byteOffset += prefix.byteLength + objects[id].reduce((sum, part) => sum + part.byteLength, 0) + suffix.byteLength;
  }
  const xrefOffset = byteOffset;
  let xref = "xref\n0 " + objects.length + "\n0000000000 65535 f \n";
  for (let id = 1; id < objects.length; id++) xref += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
  parts.push(asArrayBuffer(ascii(xref + "trailer\n<< /Size " + objects.length + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF")));
  return new Blob(parts, { type: "application/pdf" });
}

scope.onmessage = async event => {
  const message = event.data as { type: "page" | "finish"; index?: number; width?: number; height?: number; bitmap?: ImageBitmap };
  try {
    if (message.type === "page" && message.bitmap && message.width && message.height) {
      const bitmap = message.bitmap;
      const canvas = new OffscreenCanvas(message.width, message.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Background PDF page rendering is unavailable.");
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
      if (!blob.size || blob.type !== "image/jpeg") throw new Error("A PDF page could not be encoded in the background.");
      const encoded = new Uint8Array(await blob.arrayBuffer());
      if (encoded.byteLength < 4 || encoded[0] !== 0xff || encoded[1] !== 0xd8) throw new Error("A PDF page failed JPEG validation.");
      pages[message.index ?? pages.length] = { width: message.width, height: message.height, bytes: encoded };
      scope.postMessage({ type: "page-ready", index: message.index ?? pages.length - 1 });
      canvas.width = 1;
      canvas.height = 1;
      return;
    }
    if (message.type === "finish") {
      if (!pages.length || pages.some(page => !page)) throw new Error("The background PDF is missing a page.");
      const buffer = await buildPdf(pages).arrayBuffer();
      scope.postMessage({ type: "done", buffer }, [buffer]);
    }
  } catch (error) {
    scope.postMessage({ type: "error", error: error instanceof Error ? error.message : "Background PDF rendering failed." });
  }
};
