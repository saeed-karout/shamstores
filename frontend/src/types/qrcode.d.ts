declare module 'qrcode' {
  interface QRCodeMatrix {
    size: number;
    get(row: number, column: number): number;
  }

  interface QRCodeOptions {
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
  }

  const QRCode: {
    create(value: string, options?: QRCodeOptions): {
      modules: QRCodeMatrix;
    };
  };

  export default QRCode;
}
