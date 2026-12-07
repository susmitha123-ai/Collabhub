export async function extractImageText(buffer) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(buffer);
    return String(result.data?.text || '').trim();
  } finally {
    await worker.terminate();
  }
}
