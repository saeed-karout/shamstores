import QRCode from 'qrcode';

export interface QRDesign {
  backgroundColor: string;
  foregroundColor: string;
  size: number;
  includeLogo: boolean;
  includeText: boolean;
  frameStyle: 'none' | 'simple' | 'rounded' | 'modern';
  cornerStyle: 'square' | 'circle' | 'rounded';
  gradient: boolean;
  gradientStart: string;
  gradientEnd: string;
  shadow: boolean;
}

export interface QRRenderOptions {
  value: string;
  design: QRDesign;
  logoUrl?: string;
}

const quietZoneModules = 4;

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });

const roundedRect = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) => {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

const wrapText = (
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] => {
  const lines: string[] = [];
  let line = '';

  for (const character of text) {
    const candidate = line + character;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = character;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const drawModule = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  moduleSize: number,
  style: QRDesign['cornerStyle']
) => {
  if (style === 'circle') {
    context.beginPath();
    context.arc(x + moduleSize / 2, y + moduleSize / 2, moduleSize * 0.46, 0, Math.PI * 2);
    context.fill();
    return;
  }
  if (style === 'rounded') {
    roundedRect(context, x + moduleSize * 0.06, y + moduleSize * 0.06, moduleSize * 0.88, moduleSize * 0.88, moduleSize * 0.24);
    context.fill();
    return;
  }
  context.fillRect(x, y, moduleSize, moduleSize);
}

const isFinderModule = (row: number, column: number, matrixSize: number) =>
  (row < 7 && column < 7) ||
  (row < 7 && column >= matrixSize - 7) ||
  (row >= matrixSize - 7 && column < 7);

const drawFinder = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  moduleSize: number,
  style: QRDesign['cornerStyle'],
  foreground: string | CanvasGradient,
  background: string
) => {
  const size = moduleSize * 7;
  const drawShape = (
    left: number,
    top: number,
    width: number,
    color: string | CanvasGradient,
    radius: number
  ) => {
    context.fillStyle = color;
    if (style === 'circle') {
      context.beginPath();
      context.arc(left + width / 2, top + width / 2, width / 2, 0, Math.PI * 2);
      context.fill();
    } else if (style === 'rounded') {
      roundedRect(context, left, top, width, width, radius);
      context.fill();
    } else {
      context.fillRect(left, top, width, width);
    }
  };

  drawShape(x, y, size, foreground, moduleSize * 1.1);
  drawShape(x + moduleSize, y + moduleSize, moduleSize * 5, background, moduleSize * 0.8);
  drawShape(x + moduleSize * 2, y + moduleSize * 2, moduleSize * 3, foreground, moduleSize * 0.5);
}

const makeCanvas = (options: QRRenderOptions, logo: HTMLImageElement | null): HTMLCanvasElement => {
  const { value, design } = options;
  const matrix = QRCode.create(value, { errorCorrectionLevel: 'H' }).modules;
  const qrSize = Math.max(1, design.size);
  const padding = design.frameStyle === 'none' ? 0 : 24;
  const shadowPadding = design.shadow ? 12 : 0;
  const cardWidth = qrSize + padding * 2;
  const cardX = shadowPadding;
  const cardY = shadowPadding;
  const textWidth = qrSize;

  const measurementCanvas = document.createElement('canvas');
  const measurementContext = measurementCanvas.getContext('2d');
  if (!measurementContext) throw new Error('Canvas is not supported');
  measurementContext.font = '12px Arial, sans-serif';
  const lines = design.includeText ? wrapText(measurementContext, value, textWidth) : [];
  const lineHeight = 18;
  const textGap = lines.length ? 14 : 0;
  const bottomPadding = design.frameStyle === 'none' ? 0 : padding;
  const cardHeight = padding + qrSize + textGap + lines.length * lineHeight + bottomPadding;

  const canvas = document.createElement('canvas');
  canvas.width = cardWidth + shadowPadding * 2;
  canvas.height = cardHeight + shadowPadding * 2;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not supported');

  const cardRadius = design.frameStyle === 'modern' ? 32 : design.frameStyle === 'rounded' ? 24 : 12;
  if (design.frameStyle !== 'none') {
    context.shadowColor = design.shadow ? 'rgba(0, 0, 0, 0.18)' : 'transparent';
    context.shadowBlur = design.shadow ? 18 : 0;
    context.shadowOffsetY = design.shadow ? 8 : 0;
    roundedRect(context, cardX, cardY, cardWidth, cardHeight, cardRadius);
    context.fillStyle = '#FFFFFF';
    context.fill();
    context.shadowColor = 'transparent';
    context.shadowBlur = 0;
    context.shadowOffsetY = 0;
    if (design.frameStyle === 'simple') {
      context.strokeStyle = 'rgba(0, 0, 0, 0.12)';
      context.lineWidth = 1;
      context.stroke();
    }
  }

  const qrX = cardX + padding;
  const qrY = cardY + padding;
  if (design.frameStyle === 'none' && design.shadow) {
    context.shadowColor = 'rgba(0, 0, 0, 0.18)';
    context.shadowBlur = 18;
    context.shadowOffsetY = 8;
  }
  context.fillStyle = design.backgroundColor;
  context.fillRect(qrX, qrY, qrSize, qrSize);
  context.shadowColor = 'transparent';
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;

  const moduleSize = qrSize / (matrix.size + quietZoneModules * 2);
  const matrixX = qrX + moduleSize * quietZoneModules;
  const matrixY = qrY + moduleSize * quietZoneModules;
  const foreground = design.gradient
    ? context.createLinearGradient(
        matrixX,
        matrixY,
        matrixX + matrix.size * moduleSize,
        matrixY + matrix.size * moduleSize
      )
    : null;
  if (foreground) {
    foreground.addColorStop(0, design.gradientStart);
    foreground.addColorStop(1, design.gradientEnd);
    context.fillStyle = foreground;
  } else {
    context.fillStyle = design.foregroundColor;
  }

  for (let row = 0; row < matrix.size; row += 1) {
    for (let column = 0; column < matrix.size; column += 1) {
      if (isFinderModule(row, column, matrix.size) || !matrix.get(row, column)) continue;
      drawModule(
        context,
        matrixX + column * moduleSize,
        matrixY + row * moduleSize,
        moduleSize,
        design.cornerStyle
      );
    }
  }

  const finderPositions: Array<[number, number]> = [
    [0, 0],
    [matrix.size - 7, 0],
    [0, matrix.size - 7]
  ];
  finderPositions.forEach(([column, row]) => {
    drawFinder(
      context,
      matrixX + column * moduleSize,
      matrixY + row * moduleSize,
      moduleSize,
      design.cornerStyle,
      foreground || design.foregroundColor,
      design.backgroundColor
    );
  });

  if (design.includeLogo && logo) {
    const logoSize = qrSize * 0.19;
    const logoX = qrX + (qrSize - logoSize) / 2;
    const logoY = qrY + (qrSize - logoSize) / 2;
    const logoPadding = logoSize * 0.14;
    context.fillStyle = design.backgroundColor;
    roundedRect(
      context,
      logoX - logoPadding,
      logoY - logoPadding,
      logoSize + logoPadding * 2,
      logoSize + logoPadding * 2,
      logoPadding
    );
    context.fill();
    context.drawImage(logo, logoX, logoY, logoSize, logoSize);
  }

  if (lines.length) {
    context.fillStyle = '#4B5563';
    context.font = '12px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'top';
    lines.forEach((line, index) => {
      context.fillText(line, cardX + cardWidth / 2, qrY + qrSize + textGap + index * lineHeight);
    });
  }

  return canvas;
}

export const renderQrCanvas = async (options: QRRenderOptions): Promise<HTMLCanvasElement> => {
  let logo: HTMLImageElement | null = null;
  if (options.design.includeLogo && options.logoUrl) {
    try {
      logo = await loadImage(options.logoUrl);
    } catch {
      // Keep QR generation available even when a remote logo cannot be loaded.
    }
  }
  return makeCanvas(options, logo);
}

export const renderQrDataUrl = async (options: QRRenderOptions): Promise<string> =>
  (await renderQrCanvas(options)).toDataURL('image/png');
