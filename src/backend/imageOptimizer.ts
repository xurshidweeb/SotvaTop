import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { DATA_DIR } from './db';

const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export interface OptimizedImageResult {
  webUrl: string;
  localPath: string;
  sizeKb: number;
}

/**
 * Optimizes and compresses an image buffer, saving it to disk
 * Resizes to max 1200x1200px, JPEG quality 80, progressive
 * Reduces file sizes from 5-10MB to ~100-250KB without visual quality loss
 */
export async function optimizeAndSaveImage(
  inputBuffer: Buffer,
  prefix = 'img'
): Promise<OptimizedImageResult> {
  const filename = `${prefix}-${Date.now()}-${Math.round(Math.random() * 1e6)}.jpg`;
  const localPath = path.join(UPLOAD_DIR, filename);

  const compressedBuffer = await sharp(inputBuffer)
    .rotate() // Auto-orient based on EXIF
    .resize(1200, 1200, {
      fit: 'inside',
      withoutEnlargement: true
    })
    .jpeg({
      quality: 80,
      progressive: true,
      mozjpeg: true
    })
    .toBuffer();

  await fs.promises.writeFile(localPath, compressedBuffer);

  const sizeKb = Math.round(compressedBuffer.length / 1024);

  return {
    webUrl: `/uploads/${filename}`,
    localPath,
    sizeKb
  };
}
