import { useCallback, useState, type SyntheticEvent } from 'react';

// As fotos dos produtos têm fundo branco, mas o pote ocupa de ~45% a ~80% da
// altura conforme o arquivo. Medimos o pote quando a foto carrega e ampliamos
// ou reduzimos a imagem para que todos fiquem do mesmo tamanho no card.

/** Altura que o pote deve ocupar no quadro (fração). */
const TARGET_HEIGHT = 0.74;
/** Largura máxima, para potes largos não encostarem nas bordas. */
const MAX_WIDTH = 0.68;
/** Diferença mínima (soma dos canais RGB) para um pixel contar como pote. */
const THRESHOLD = 40;
const SAMPLE_WIDTH = 150;

export interface ImageFit {
  scale: number;
  /** Deslocamento em fração do quadro, já considerando a escala. */
  x: number;
  y: number;
}

const cache = new Map<string, ImageFit | null>();

function measure(img: HTMLImageElement, frameRatio: number): ImageFit | null {
  const { naturalWidth: W, naturalHeight: H } = img;
  if (!W || !H) return null;

  const w = SAMPLE_WIDTH;
  const h = Math.round(SAMPLE_WIDTH / frameRatio);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Mesmo recorte do object-cover usado no card.
  const cover = Math.max(w / W, h / H);
  const dw = W * cover;
  const dh = H * cover;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null; // imagem de outro domínio sem CORS
  }

  const [br, bg, bb] = [data[0], data[1], data[2]];
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const diff = Math.abs(data[i] - br) + Math.abs(data[i + 1] - bg) + Math.abs(data[i + 2] - bb);
      if (diff > THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;

  const boxW = (maxX - minX + 1) / w;
  const boxH = (maxY - minY + 1) / h;
  // Foto sem fundo liso (ex.: pote sobre frutas): deixa como está.
  if (boxW > 0.95 && boxH > 0.95) return null;

  const scale = Math.min(TARGET_HEIGHT / boxH, MAX_WIDTH / boxW);
  const cx = (minX + maxX + 1) / 2 / w;
  const cy = (minY + maxY + 1) / 2 / h;
  return { scale, x: -(cx - 0.5) * scale, y: -(cy - 0.5) * scale };
}

/**
 * Devolve o ajuste da foto (undefined enquanto mede, null se não der para
 * medir) e o onLoad a ser passado para a <img>.
 */
export function useProductImageFit(src: string | undefined, frameRatio = 3 / 4) {
  const [fit, setFit] = useState<ImageFit | null | undefined>(() =>
    src && cache.has(src) ? cache.get(src) : undefined,
  );

  const onLoad = useCallback(
    (event: SyntheticEvent<HTMLImageElement>) => {
      if (!src) return;
      if (!cache.has(src)) cache.set(src, measure(event.currentTarget, frameRatio));
      setFit(cache.get(src));
    },
    [src, frameRatio],
  );

  return { fit, onLoad };
}
