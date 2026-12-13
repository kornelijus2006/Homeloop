/**
 * Reads the text of a photo of a paper shopping list, on the phone itself (Tesseract, Lithuanian + English).
 * The recognizer and its language data are served with the app (scripts/copy-ocr.mjs) and load only when needed.
 */
const MAX_SIDE = 1800 // px: phone photos are much bigger than reading needs, and smaller is faster

async function shrink(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  // Grey and a little more contrast: handwriting and receipts read better
  ctx.filter = 'grayscale(1) contrast(1.25)'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((ok) => canvas.toBlob((b) => ok(b ?? file), 'image/png'))
}

export async function readPhoto(file: Blob, onProgress: (share: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const base = new URL('ocr/', document.baseURI).href
  const worker = await createWorker(['lit', 'eng'], 1, {
    workerPath: base + 'worker.min.js',
    corePath: base,
    langPath: base + 'lang',
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress(m.progress)
    },
  })
  try {
    const { data } = await worker.recognize(await shrink(file))
    return data.text
  } finally {
    await worker.terminate()
  }
}
