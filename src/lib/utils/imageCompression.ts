export interface CompressPhotoOptions {
    maxDimension?: number;
    quality?: number;
    maxDataUrlLength?: number;
}

const DEFAULT_MAX_DIMENSION = 1080;
const DEFAULT_QUALITY = 0.76;
const DEFAULT_MAX_DATA_URL_LENGTH = 200_000;
const FALLBACK_MAX_DIMENSION = 900;

function drawScaledCanvas(image: HTMLImageElement, maxDimension: number): HTMLCanvasElement {
    const sourceWidth = image.naturalWidth || image.width;
    const sourceHeight = image.naturalHeight || image.height;
    if (!sourceWidth || !sourceHeight) {
        throw new Error('Image has invalid dimensions.');
    }

    const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('Canvas image processing is unavailable.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(image, 0, 0, targetWidth, targetHeight);

    return canvas;
}

export async function compressPhotoFile(
    file: File,
    options: CompressPhotoOptions = {},
): Promise<string> {
    if (!file || !file.type.startsWith('image/')) {
        throw new Error('Please choose a valid image file.');
    }

    const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
    const initialQuality = options.quality ?? DEFAULT_QUALITY;
    const maxDataUrlLength = options.maxDataUrlLength ?? DEFAULT_MAX_DATA_URL_LENGTH;

    const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') resolve(reader.result);
            else reject(new Error('Failed to read image file.'));
        };
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
    });

    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Unable to decode image file.'));
        img.src = dataUrl;
    });

    const canvas = drawScaledCanvas(image, maxDimension);
    const qualitySteps = Array.from(
        new Set([initialQuality, 0.68, 0.6, 0.52].filter((q) => q <= initialQuality)),
    );

    let bestResult = '';
    for (const quality of qualitySteps) {
        const encoded = canvas.toDataURL('image/jpeg', quality);
        if (!bestResult || encoded.length < bestResult.length) {
            bestResult = encoded;
        }
        if (encoded.length <= maxDataUrlLength) {
            return encoded;
        }
    }

    if (maxDimension > FALLBACK_MAX_DIMENSION) {
        const fallbackCanvas = drawScaledCanvas(
            image,
            Math.min(maxDimension, FALLBACK_MAX_DIMENSION),
        );
        const fallbackEncoded = fallbackCanvas.toDataURL('image/jpeg', 0.6);
        if (fallbackEncoded.length < bestResult.length) {
            return fallbackEncoded;
        }
    }

    return bestResult;
}
