import QRCode from 'qrcode';

export async function generateShopperQRCodeDataUrl(shopperUrl: string): Promise<string> {
    return QRCode.toDataURL(shopperUrl, {
        scale: 8,
        margin: 4,
        color: {
            dark: '#000000',
            light: '#ffffff',
        },
        errorCorrectionLevel: 'M',
    });
}
