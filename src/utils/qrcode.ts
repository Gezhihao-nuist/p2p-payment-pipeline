import QRCode from 'qrcode';

/** 生成 QR 码 (Data URL base64 PNG) */
export async function generateQR(data: string): Promise<string> {
  return QRCode.toDataURL(data, {
    width: 400,
    margin: 2,
    color: { dark: '#000000', light: '#ffffff' },
  });
}

/** 生成 QR 码 SVG */
export async function generateQRSvg(data: string): Promise<string> {
  return QRCode.toString(data, {
    type: 'svg',
    width: 400,
    margin: 2,
  });
}
