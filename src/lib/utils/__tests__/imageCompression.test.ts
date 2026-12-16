import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compressPhotoFile } from '../imageCompression';

describe('compressPhotoFile', () => {
    const originalFileReader = global.FileReader;
    const originalImage = global.Image;
    const originalCreateElement = document.createElement.bind(document);

    let mockNaturalWidth = 4032;
    let mockNaturalHeight = 3024;
    let createdCanvases: Array<{
        width: number;
        height: number;
        ctx: Record<string, unknown>;
        toDataURL: ReturnType<typeof vi.fn>;
    }> = [];
    let toDataUrlImpl: (type?: string, quality?: number, width?: number) => string;

    beforeEach(() => {
        mockNaturalWidth = 4032;
        mockNaturalHeight = 3024;
        createdCanvases = [];
        toDataUrlImpl = () => 'data:image/jpeg;base64,/9j/COMPACT';

        class MockFileReader {
            result: string | null = null;
            onload: (() => void) | null = null;
            onerror: (() => void) | null = null;
            readAsDataURL() {
                this.result = 'data:image/jpeg;base64,rawdata';
                this.onload?.();
            }
        }

        class MockImage {
            naturalWidth = mockNaturalWidth;
            naturalHeight = mockNaturalHeight;
            width = mockNaturalWidth;
            height = mockNaturalHeight;
            onload: (() => void) | null = null;
            onerror: (() => void) | null = null;
            set src(_value: string) {
                this.naturalWidth = mockNaturalWidth;
                this.naturalHeight = mockNaturalHeight;
                this.width = mockNaturalWidth;
                this.height = mockNaturalHeight;
                this.onload?.();
            }
        }

        global.FileReader = MockFileReader as unknown as typeof FileReader;
        global.Image = MockImage as unknown as typeof Image;

        vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
            if (tagName.toLowerCase() !== 'canvas') {
                return originalCreateElement(tagName);
            }
            const ctx = {
                imageSmoothingEnabled: false,
                imageSmoothingQuality: 'low',
                fillStyle: '',
                fillRect: vi.fn(),
                drawImage: vi.fn(),
            };
            const canvasObj: any = {
                width: 0,
                height: 0,
                getContext: vi.fn(() => ctx),
                toDataURL: vi.fn((type?: string, quality?: number) =>
                    toDataUrlImpl(type, quality, canvasObj.width),
                ),
            };
            createdCanvases.push({
                get width() {
                    return canvasObj.width;
                },
                get height() {
                    return canvasObj.height;
                },
                ctx,
                toDataURL: canvasObj.toDataURL,
            });
            return canvasObj;
        });
    });

    afterEach(() => {
        global.FileReader = originalFileReader;
        global.Image = originalImage;
        vi.restoreAllMocks();
    });

    it('rejects missing or non-image files', async () => {
        const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
        await expect(compressPhotoFile(textFile)).rejects.toThrow('Please choose a valid image file.');
    });

    it('downscales large photos to 1080px max dimension with high-quality smoothing', async () => {
        const photo = new File(['img'], 'haircut.jpg', { type: 'image/jpeg' });
        const result = await compressPhotoFile(photo);

        expect(result).toBe('data:image/jpeg;base64,/9j/COMPACT');
        expect(createdCanvases).toHaveLength(1);
        expect(createdCanvases[0].width).toBe(1080);
        expect(createdCanvases[0].height).toBe(810);
        expect(createdCanvases[0].ctx.imageSmoothingEnabled).toBe(true);
        expect(createdCanvases[0].ctx.imageSmoothingQuality).toBe('high');
        expect(createdCanvases[0].toDataURL).toHaveBeenCalledWith('image/jpeg', 0.76);
    });

    it('does not upscale smaller photos', async () => {
        mockNaturalWidth = 800;
        mockNaturalHeight = 600;
        const photo = new File(['img'], 'small.jpg', { type: 'image/jpeg' });

        await compressPhotoFile(photo);

        expect(createdCanvases[0].width).toBe(800);
        expect(createdCanvases[0].height).toBe(600);
    });

    it('steps quality down until the JPEG fits within maxDataUrlLength', async () => {
        toDataUrlImpl = (_type, quality) =>
            quality && quality > 0.6
                ? `data:image/jpeg;base64,${'A'.repeat(250_000)}`
                : 'data:image/jpeg;base64,SMALL';

        const photo = new File(['img'], 'detail.jpg', { type: 'image/jpeg' });
        const result = await compressPhotoFile(photo);

        expect(result).toBe('data:image/jpeg;base64,SMALL');
        expect(createdCanvases[0].toDataURL).toHaveBeenNthCalledWith(1, 'image/jpeg', 0.76);
        expect(createdCanvases[0].toDataURL).toHaveBeenNthCalledWith(2, 'image/jpeg', 0.68);
        expect(createdCanvases[0].toDataURL).toHaveBeenNthCalledWith(3, 'image/jpeg', 0.6);
    });

    it('falls back to 900px max dimension when all quality steps exceed maxDataUrlLength', async () => {
        toDataUrlImpl = (_type, _quality, width) =>
            width && width > 900
                ? `data:image/jpeg;base64,${'B'.repeat(220_000)}`
                : 'data:image/jpeg;base64,FALLBACK900';

        const photo = new File(['img'], 'huge.jpg', { type: 'image/jpeg' });
        const result = await compressPhotoFile(photo);

        expect(result).toBe('data:image/jpeg;base64,FALLBACK900');
        expect(createdCanvases).toHaveLength(2);
        expect(createdCanvases[1].width).toBe(900);
        expect(createdCanvases[1].height).toBe(675);
        expect(createdCanvases[1].toDataURL).toHaveBeenCalledWith('image/jpeg', 0.6);
    });
});
