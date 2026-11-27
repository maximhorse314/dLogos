/**
 * Figma Renderer
 *
 * Reconstructs a Figma design from its node data and renders it with Puppeteer.
 * This is how services like Orshot work - they parse the Figma structure and
 * render it programmatically, allowing dynamic content substitution.
 */

import path from 'path';
import fs from 'fs';

interface FigmaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface FigmaPaint {
  type: 'SOLID' | 'GRADIENT_LINEAR' | 'GRADIENT_RADIAL' | 'IMAGE';
  color?: FigmaColor;
  opacity?: number;
  visible?: boolean;
  imageRef?: string;
  gradientStops?: Array<{ position: number; color: FigmaColor }>;
}

interface FigmaNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  opacity?: number;
  absoluteBoundingBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  absoluteRenderBounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  fills?: FigmaPaint[];
  strokes?: FigmaPaint[];
  strokeWeight?: number;
  strokeAlign?: 'INSIDE' | 'OUTSIDE' | 'CENTER';
  cornerRadius?: number;
  rectangleCornerRadii?: number[];
  effects?: Array<{
    type: string;
    visible?: boolean;
    radius?: number;
    offset?: { x: number; y: number };
    color?: FigmaColor;
  }>;
  children?: FigmaNode[];
  // Text specific
  characters?: string;
  style?: {
    fontFamily?: string;
    fontPostScriptName?: string;
    fontWeight?: number;
    fontSize?: number;
    textAlignHorizontal?: string;
    textAlignVertical?: string;
    letterSpacing?: number;
    lineHeightPx?: number;
    lineHeightPercent?: number;
  };
  // Image specific
  imageRef?: string;
}

interface ReplacementData {
  text?: Map<string, string>;  // nodeId or name -> new text
  images?: Map<string, string>; // nodeId or name -> new image URL
}

/**
 * Convert Figma color to CSS rgba
 */
function figmaColorToCSS(color: FigmaColor, opacity: number = 1): string {
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  const a = color.a * opacity;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/**
 * Convert Figma paint to CSS background
 */
function figmaPaintToCSS(paint: FigmaPaint): string {
  if (paint.type === 'SOLID' && paint.color) {
    return figmaColorToCSS(paint.color, paint.opacity ?? 1);
  }
  if (paint.type === 'GRADIENT_LINEAR' && paint.gradientStops) {
    const stops = paint.gradientStops
      .map(s => `${figmaColorToCSS(s.color)} ${s.position * 100}%`)
      .join(', ');
    return `linear-gradient(180deg, ${stops})`;
  }
  return 'transparent';
}

/**
 * Get fill color from node
 */
function getNodeFill(node: FigmaNode): string {
  if (!node.fills || node.fills.length === 0) return 'transparent';
  // Only use fills that are visible (visible defaults to true if not specified)
  const visibleFill = node.fills.find(f =>
    (f.visible !== false) && (f.type === 'SOLID' || f.type === 'GRADIENT_LINEAR')
  );
  if (!visibleFill) return 'transparent';
  return figmaPaintToCSS(visibleFill);
}

/**
 * Get text color from node
 */
function getTextColor(node: FigmaNode): string {
  if (!node.fills || node.fills.length === 0) return '#FFFFFF';
  const solidFill = node.fills.find(f => f.type === 'SOLID');
  if (!solidFill || !solidFill.color) return '#FFFFFF';
  return figmaColorToCSS(solidFill.color, solidFill.opacity ?? 1);
}

/**
 * Generate CSS for strokes (borders)
 */
function getStrokeCSS(node: FigmaNode, scale: number): string {
  if (!node.strokes || node.strokes.length === 0 || !node.strokeWeight) return '';

  const visibleStroke = node.strokes.find(s => s.type === 'SOLID');
  if (!visibleStroke || !visibleStroke.color) return '';

  const color = figmaColorToCSS(visibleStroke.color, visibleStroke.opacity ?? 1);
  const weight = node.strokeWeight * scale;
  const strokeAlign = node.strokeAlign || 'INSIDE';

  // For inside strokes, use box-sizing: border-box so border doesn't increase size
  // For outside strokes, the border extends beyond the element (default CSS behavior with content-box)
  if (strokeAlign === 'INSIDE') {
    return `border: ${weight}px solid ${color}; box-sizing: border-box;`;
  } else if (strokeAlign === 'CENTER') {
    // Center stroke: half inside, half outside - approximate with border
    return `border: ${weight}px solid ${color};`;
  } else {
    // Outside stroke - use outline instead of border to not affect layout
    return `outline: ${weight}px solid ${color}; outline-offset: 0;`;
  }
}

/**
 * Generate CSS for effects (shadows, blur)
 */
function getEffectsCSS(node: FigmaNode): string {
  if (!node.effects || node.effects.length === 0) return '';

  const shadows = node.effects
    .filter(e => e.type === 'DROP_SHADOW' && e.visible !== false)
    .map(e => {
      const x = e.offset?.x ?? 0;
      const y = e.offset?.y ?? 0;
      const blur = e.radius ?? 0;
      const color = e.color ? figmaColorToCSS(e.color) : 'rgba(0,0,0,0.25)';
      return `${x}px ${y}px ${blur}px ${color}`;
    });

  if (shadows.length > 0) {
    return `box-shadow: ${shadows.join(', ')};`;
  }
  return '';
}

/**
 * Render a node to HTML
 */
function renderNode(
  node: FigmaNode,
  parentOrigin: { x: number; y: number },
  replacements: ReplacementData,
  imageUrls: Map<string, string>,
  scale: number = 1
): string {
  if (node.visible === false) return '';

  // Use absoluteBoundingBox or absoluteRenderBounds as fallback
  const bounds = node.absoluteBoundingBox || node.absoluteRenderBounds;
  if (!bounds) {
    // Still recurse into children even if this node has no bounds
    if (node.children) {
      return node.children
        .map(child => renderNode(child, parentOrigin, replacements, imageUrls, scale))
        .join('');
    }
    return '';
  }

  // Position relative to parent, not root frame
  const x = (bounds.x - parentOrigin.x) * scale;
  const y = (bounds.y - parentOrigin.y) * scale;
  const width = bounds.width * scale;
  const height = bounds.height * scale;

  // This node's position becomes the origin for its children
  const thisOrigin = { x: bounds.x, y: bounds.y };

  const opacity = node.opacity ?? 1;
  const cornerRadius = node.cornerRadius ?? 0;

  // Check for replacements by name
  const textReplacement = replacements.text?.get(node.name) || replacements.text?.get(node.id);
  const imageReplacement = replacements.images?.get(node.name) || replacements.images?.get(node.id);

  // Handle different node types
  switch (node.type) {
    case 'TEXT': {
      const text = textReplacement || node.characters || '';
      console.log(`[render] TEXT "${node.name}": "${text.substring(0, 30)}..." at (${Math.round(x)}, ${Math.round(y)})`);
      const style = node.style || {};
      const fontSize = (style.fontSize || 16) * scale;
      const fontWeight = style.fontWeight || 400;
      const fontFamily = style.fontFamily || 'Author, DM Sans, sans-serif';
      const textAlign = (style.textAlignHorizontal || 'LEFT').toLowerCase();
      const color = getTextColor(node);
      const letterSpacing = (style.letterSpacing || 0) * scale;
      const lineHeight = style.lineHeightPx ? `${style.lineHeightPx * scale}px` : 'normal';

      return `
        <div style="
          position: absolute;
          left: ${x}px;
          top: ${y}px;
          width: ${width}px;
          height: ${height}px;
          font-family: '${fontFamily}', sans-serif;
          font-size: ${fontSize}px;
          font-weight: ${fontWeight};
          color: ${color};
          text-align: ${textAlign};
          letter-spacing: ${letterSpacing}px;
          line-height: ${lineHeight};
          opacity: ${opacity};
          display: flex;
          align-items: ${style.textAlignVertical === 'CENTER' ? 'center' : 'flex-start'};
          justify-content: ${textAlign === 'center' ? 'center' : textAlign === 'right' ? 'flex-end' : 'flex-start'};
          overflow: visible;
          white-space: nowrap;
        ">${escapeHtml(text)}</div>
      `;
    }

    case 'RECTANGLE':
    case 'FRAME':
    case 'COMPONENT':
    case 'INSTANCE':
    case 'GROUP': {
      const fill = getNodeFill(node);
      if (node.type === 'FRAME' || node.type === 'COMPONENT') {
        console.log(`[render] ${node.type} "${node.name}": fill=${fill}, children=${node.children?.length || 0}`);
      }
      const effects = getEffectsCSS(node);
      const strokeCSS = getStrokeCSS(node, scale);

      // Detect if frame is meant to be circular (cornerRadius >= half of smallest dimension)
      const minDimension = Math.min(bounds.width, bounds.height);
      const isCircular = cornerRadius >= minDimension / 2 - 1; // -1 for rounding tolerance

      if (node.name.toLowerCase().includes('image') || node.name.toLowerCase().includes('avatar')) {
        console.log(`[render] Avatar candidate "${node.name}": cornerRadius=${cornerRadius}, minDim=${minDimension}, isCircular=${isCircular}, stroke=${strokeCSS}`);
      }

      let borderRadius: string;
      if (isCircular) {
        borderRadius = '50%';
      } else if (node.rectangleCornerRadii) {
        borderRadius = node.rectangleCornerRadii.map(r => `${r * scale}px`).join(' ');
      } else {
        borderRadius = `${cornerRadius * scale}px`;
      }

      // Check if this is an image fill (only if visible)
      const imageFill = node.fills?.find(f => f.type === 'IMAGE' && f.visible !== false);
      let backgroundImage = '';

      // First check for image replacement (even if no imageFill - handles placeholder frames)
      if (imageReplacement) {
        const isAvatarImage = node.name.toLowerCase().includes('avatar') || isCircular;
        const bgSize = isAvatarImage ? '115%' : 'cover';
        backgroundImage = `background-image: url('${imageReplacement}'); background-size: ${bgSize}; background-position: center;`;
        console.log(`[render] Replaced image "${node.name}" with: ${imageReplacement.substring(0, 50)}...`);

        // Detect avatar images by URL patterns (Twitter/X profile images, common avatar storage paths)
        const isAvatarUrl = imageReplacement.includes('pbs.twimg.com/profile_images') ||
                           imageReplacement.includes('/avatars/') ||
                           imageReplacement.includes('profile_image') ||
                           node.name.toLowerCase().includes('avatar') ||
                           node.name.toLowerCase().includes('nom-');

        // For avatar images, force circular with gold ring
        if (isAvatarUrl) {
          return `
            <div style="
              position: absolute;
              left: ${x}px;
              top: ${y}px;
              width: ${width}px;
              height: ${height}px;
              ${backgroundImage}
              border: ${4 * scale}px solid #C9A227;
              border-radius: 50%;
              overflow: hidden;
              box-sizing: border-box;
              opacity: ${opacity};
              ${effects}
            "></div>
          `;
        }
      } else if (imageFill && imageFill.imageRef) {
        const imgUrl = imageUrls.get(imageFill.imageRef);
        if (imgUrl) {
          // Detect avatar images by URL patterns or node name
          const isAvatarUrl = imgUrl.includes('pbs.twimg.com/profile_images') ||
                              imgUrl.includes('/avatars/') ||
                              imgUrl.includes('profile_image') ||
                              node.name.toLowerCase().includes('avatar') ||
                              node.name.toLowerCase().includes('nom-');

          if (isAvatarUrl) {
            // Return early with circular styling + gold ring
            return `
              <div style="
                position: absolute;
                left: ${x}px;
                top: ${y}px;
                width: ${width}px;
                height: ${height}px;
                background-image: url('${imgUrl}');
                background-size: 115%;
                background-position: center;
                border: ${4 * scale}px solid #C9A227;
                border-radius: 50%;
                overflow: hidden;
                box-sizing: border-box;
                opacity: ${opacity};
                ${effects}
              "></div>
            `;
          }

          // Non-avatar images
          const isAvatarImage = node.name.toLowerCase().includes('avatar') || isCircular;
          const bgSize = isAvatarImage ? '115%' : 'cover';
          backgroundImage = `background-image: url('${imgUrl}'); background-size: ${bgSize}; background-position: center;`;
        }
      }

      // Render children relative to this node's position
      const childrenHtml = node.children
        ? node.children.map(child => renderNode(child, thisOrigin, replacements, imageUrls, scale)).join('')
        : '';

      // Add overflow:hidden for circular containers to clip square children
      const overflowStyle = isCircular ? 'overflow: hidden;' : '';

      return `
        <div style="
          position: absolute;
          left: ${x}px;
          top: ${y}px;
          width: ${width}px;
          height: ${height}px;
          background: ${fill};
          ${backgroundImage}
          border-radius: ${borderRadius};
          opacity: ${opacity};
          ${effects}
          ${strokeCSS}
          ${overflowStyle}
        ">${childrenHtml}</div>
      `;
    }

    case 'ELLIPSE': {
      const fill = getNodeFill(node);
      const effects = getEffectsCSS(node);
      const strokeCSS = getStrokeCSS(node, scale);

      // Check for image fill (only if visible)
      const imageFill = node.fills?.find(f => f.type === 'IMAGE' && f.visible !== false);
      let backgroundImage = '';

      // First check for image replacement (even if no imageFill)
      if (imageReplacement) {
        backgroundImage = `background-image: url('${imageReplacement}'); background-size: 115%; background-position: center;`;
        console.log(`[render] Replaced ELLIPSE image "${node.name}" with: ${imageReplacement.substring(0, 50)}...`);
      } else if (imageFill && imageFill.imageRef) {
        const imgUrl = imageUrls.get(imageFill.imageRef);
        if (imgUrl) {
          // Use 115% size to ensure square images fully fill circular containers
          backgroundImage = `background-image: url('${imgUrl}'); background-size: 115%; background-position: center;`;
        }
      }

      return `
        <div style="
          position: absolute;
          left: ${x}px;
          top: ${y}px;
          width: ${width}px;
          height: ${height}px;
          background: ${fill};
          ${backgroundImage}
          border-radius: 50%;
          opacity: ${opacity};
          ${effects}
          ${strokeCSS}
          overflow: hidden;
        "></div>
      `;
    }

    case 'VECTOR': {
      // For vectors, we can't render SVG paths in HTML
      // Only render if there's an image fill, otherwise skip (return empty)
      // Solid fills would just show as colored rectangles, not the actual shape
      const imageFill = node.fills?.find(f => f.type === 'IMAGE' && f.visible !== false);
      if (imageFill && imageFill.imageRef) {
        const imgUrl = imageReplacement || imageUrls.get(imageFill.imageRef);
        if (imgUrl) {
          return `
            <div style="
              position: absolute;
              left: ${x}px;
              top: ${y}px;
              width: ${width}px;
              height: ${height}px;
              background-image: url('${imgUrl}');
              background-size: cover;
              background-position: center;
              opacity: ${opacity};
            "></div>
          `;
        }
      }
      // Skip vectors without image fills (can't render paths)
      return '';
    }

    default:
      // Recursively render children for unknown types
      if (node.children) {
        return node.children
          .map(child => renderNode(child, thisOrigin, replacements, imageUrls, scale))
          .join('');
      }
      return '';
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Generate full HTML page from Figma node tree
 */
export function generateHtmlFromFigma(
  rootNode: FigmaNode,
  replacements: ReplacementData,
  imageUrls: Map<string, string>,
  scale: number = 2
): { html: string; width: number; height: number } {
  const bounds = rootNode.absoluteBoundingBox || { x: 0, y: 0, width: 1920, height: 1080 };
  const width = bounds.width * scale;
  const height = bounds.height * scale;

  console.log(`[generateHtml] Frame bounds: ${bounds.width}x${bounds.height} at (${bounds.x}, ${bounds.y})`);
  console.log(`[generateHtml] Output size: ${width}x${height} (scale=${scale})`);

  // Get the root frame's background color
  let rootBackground = getNodeFill(rootNode);
  console.log(`[generateHtml] Root frame fill: ${rootBackground}`);

  // If root has no fill, look for a background rectangle child
  if (rootBackground === 'transparent' && rootNode.children) {
    const bgChild = rootNode.children.find(child => {
      if (child.type !== 'RECTANGLE' && child.type !== 'FRAME') return false;
      const childBounds = child.absoluteBoundingBox;
      if (!childBounds) return false;
      // Check if child covers most of the frame (background element)
      const coverageW = childBounds.width / bounds.width;
      const coverageH = childBounds.height / bounds.height;
      return coverageW > 0.95 && coverageH > 0.95;
    });
    if (bgChild) {
      rootBackground = getNodeFill(bgChild);
      console.log(`[generateHtml] Using background from child "${bgChild.name}": ${rootBackground}`);
    }
  }

  // Default to dark if still transparent
  if (rootBackground === 'transparent') {
    rootBackground = '#1a1a2e';
  }

  const fontsDir = path.join(process.cwd(), 'public', 'fonts');

  const content = renderNode(
    rootNode,
    { x: bounds.x, y: bounds.y },
    replacements,
    imageUrls,
    scale
  );

  console.log(`[generateHtml] Content length: ${content.length} characters`);

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8">
        <style>
          @font-face {
            font-family: 'Author';
            src: url('file://${fontsDir}/Author/Author-Variable.ttf') format('truetype');
            font-weight: 100 900;
          }
          @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');

          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          body {
            width: ${width}px;
            height: ${height}px;
            position: relative;
            overflow: hidden;
            font-family: 'Author', 'DM Sans', sans-serif;
            background: ${rootBackground};
          }
        </style>
      </head>
      <body>
        ${content}
      </body>
    </html>
  `;

  // Debug: write HTML to file for inspection
  if (process.env.NODE_ENV === 'development') {
    const debugPath = path.join(process.cwd(), 'public', 'generated', 'debug-figma.html');
    try {
      fs.mkdirSync(path.dirname(debugPath), { recursive: true });
      fs.writeFileSync(debugPath, html);
      console.log(`[generateHtml] Debug HTML saved to: ${debugPath}`);
    } catch (e) {
      console.error('[generateHtml] Failed to save debug HTML:', e);
    }
  }

  return { html, width, height };
}

/**
 * Fetch image URLs from Figma for all image fills
 */
export async function fetchFigmaImages(
  fileKey: string,
  imageRefs: string[]
): Promise<Map<string, string>> {
  const token = process.env.FIGMA_ACCESS_TOKEN;
  if (!token || imageRefs.length === 0) return new Map();

  const url = `https://api.figma.com/v1/files/${fileKey}/images`;

  const response = await fetch(url, {
    headers: { 'X-Figma-Token': token },
  });

  if (!response.ok) {
    console.error('Failed to fetch Figma images');
    return new Map();
  }

  const data = await response.json();
  const imageUrls = new Map<string, string>();

  if (data.meta?.images) {
    for (const [ref, url] of Object.entries(data.meta.images)) {
      imageUrls.set(ref, url as string);
    }
  }

  return imageUrls;
}

/**
 * Extract all image refs from a node tree
 */
export function extractImageRefs(node: FigmaNode): string[] {
  const refs: string[] = [];

  if (node.fills) {
    for (const fill of node.fills) {
      if (fill.type === 'IMAGE' && fill.imageRef) {
        refs.push(fill.imageRef);
      }
    }
  }

  if (node.children) {
    for (const child of node.children) {
      refs.push(...extractImageRefs(child));
    }
  }

  return Array.from(new Set(refs)); // dedupe
}

/**
 * Find all text nodes in the tree (for debugging/listing)
 */
export function findTextNodes(node: FigmaNode): Array<{ name: string; text: string }> {
  const results: Array<{ name: string; text: string }> = [];

  if (node.type === 'TEXT' && node.characters) {
    results.push({ name: node.name, text: node.characters });
  }

  if (node.children) {
    for (const child of node.children) {
      results.push(...findTextNodes(child));
    }
  }

  return results;
}

/**
 * Find all image nodes in the tree
 */
export function findImageNodes(node: FigmaNode): Array<{ name: string; imageRef?: string }> {
  const results: Array<{ name: string; imageRef?: string }> = [];

  const imageFill = node.fills?.find(f => f.type === 'IMAGE');
  if (imageFill) {
    results.push({ name: node.name, imageRef: imageFill.imageRef });
  }

  if (node.children) {
    for (const child of node.children) {
      results.push(...findImageNodes(child));
    }
  }

  return results;
}

/**
 * Render Figma design to PNG using Puppeteer
 */
export async function renderFigmaToPng(
  rootNode: FigmaNode,
  replacements: ReplacementData,
  imageUrls: Map<string, string>,
  scale: number = 2
): Promise<Buffer> {
  const { html, width, height } = generateHtmlFromFigma(rootNode, replacements, imageUrls, scale);

  // Dynamic import for Puppeteer
  const puppeteer = await import('puppeteer-core');
  const chromiumModule = await import('@sparticuz/chromium');
  const Chromium = chromiumModule.default;

  const isLocal = process.env.NODE_ENV === 'development' || !process.env.VERCEL;

  let executablePath: string;
  let args: string[] = [];

  if (isLocal) {
    const possiblePaths = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium-browser',
    ];
    executablePath = possiblePaths.find((p) => {
      try { require('fs').accessSync(p); return true; } catch { return false; }
    }) || '';
    if (!executablePath) {
      throw new Error('Chrome not found');
    }
  } else {
    executablePath = await Chromium.executablePath();
    args = Chromium.args;
  }

  const browser = await puppeteer.default.launch({ args, executablePath, headless: true });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'networkidle0' });
    await page.evaluate(() => document.fonts.ready);

    const screenshot = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width, height },
    });

    return Buffer.from(screenshot);
  } finally {
    await browser.close();
  }
}
