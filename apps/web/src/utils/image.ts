import { MAX_IMAGE_BYTES } from '@sos-igreja/shared';

const ALLOWED_INPUT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_INPUT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB antes da compressão

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível ler a imagem selecionada.'));
    };
    img.src = objectUrl;
  });
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.ceil((base64.length * 3) / 4);
}

/**
 * Redimensiona e comprime uma imagem no navegador para até 256×256px em WebP/JPEG
 * garantindo que o payload fique abaixo de 250 KB.
 */
export async function compressImageFile(
  file: File,
  options?: { maxSize?: number; cropSquare?: boolean },
): Promise<string> {
  if (!ALLOWED_INPUT_TYPES.has(file.type)) {
    throw new Error('Formato não suportado. Escolha uma imagem PNG, JPEG ou WebP.');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('A imagem escolhida é muito grande (máximo 10 MB).');
  }

  const maxSize = options?.maxSize ?? 256;
  const cropSquare = options?.cropSquare ?? true;
  const img = await loadImageFromFile(file);

  const canvas = document.createElement('canvas');
  let targetW = maxSize;
  let targetH = maxSize;

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth || img.width;
  let sh = img.naturalHeight || img.height;

  if (cropSquare) {
    const side = Math.min(sw, sh);
    sx = Math.floor((sw - side) / 2);
    sy = Math.floor((sh - side) / 2);
    sw = side;
    sh = side;
    targetW = Math.min(maxSize, side);
    targetH = Math.min(maxSize, side);
  } else {
    const scale = Math.min(1, maxSize / Math.max(sw, sh));
    targetW = Math.max(1, Math.round(sw * scale));
    targetH = Math.max(1, Math.round(sh * scale));
  }

  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível processar a imagem neste navegador.');
  }

  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

  // Tenta WebP primeiro; se o navegador cair para PNG, usa JPEG.
  const qualities = [0.85, 0.72, 0.58, 0.45];
  for (const quality of qualities) {
    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    if (estimateDataUrlBytes(dataUrl) <= MAX_IMAGE_BYTES) {
      return dataUrl;
    }
  }

  const fallback = canvas.toDataURL('image/jpeg', 0.35);
  if (estimateDataUrlBytes(fallback) > MAX_IMAGE_BYTES) {
    throw new Error('A imagem ficou acima de 250 KB mesmo após compressão. Tente outra imagem.');
  }
  return fallback;
}
