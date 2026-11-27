/**
 * Figma Template Engine
 *
 * Parses SVG templates from Figma, replaces dynamic content,
 * and renders to PNG using Puppeteer.
 */

import * as cheerio from 'cheerio';
import path from 'path';

type CheerioAPI = ReturnType<typeof cheerio.load>;

// Puppeteer imports - dynamically loaded to avoid issues in non-Node environments
let puppeteer: typeof import('puppeteer-core') | null = null;
let Chromium: typeof import('@sparticuz/chromium').default | null = null;

async function getPuppeteer() {
  if (!puppeteer) {
    puppeteer = await import('puppeteer-core');
  }
  return puppeteer;
}

async function getChromium() {
  if (!Chromium) {
    const chromiumModule = await import('@sparticuz/chromium');
    Chromium = chromiumModule.default;
  }
  return Chromium;
}

export interface TemplateField {
  id: string;
  type: 'text' | 'image';
  value: string;
}

export interface NomineeReplacement {
  name: string;
  handle: string;
  votes: string;
  avatarUrl?: string;
}

export interface TemplateReplacements {
  title?: string;
  subtitle?: string;
  nominees?: NomineeReplacement[];
  statsNominees?: string;
  statsVotes?: string;
  sourceUrl?: string;
  // Custom fields for flexibility
  custom?: Record<string, string>;
}

/**
 * Parse SVG content into a cheerio document
 */
export function parseTemplate(svg: string): CheerioAPI {
  return cheerio.load(svg, { xmlMode: true });
}

/**
 * Find an element by its ID (Figma layer name becomes SVG id)
 * Also searches for elements with id containing the search term
 */
function findElementById($: CheerioAPI, id: string): ReturnType<CheerioAPI> | null {
  // Try exact match first
  let element = $(`#${CSS.escape(id)}`);
  if (element.length > 0) return element;

  // Try with common Figma ID transformations
  // Figma often converts spaces to underscores and adds prefixes
  const variations = [
    id,
    id.replace(/ /g, '_'),
    id.replace(/ /g, '-'),
    `frame_${id}`,
    `text_${id}`,
  ];

  for (const variation of variations) {
    element = $(`[id="${variation}"]`);
    if (element.length > 0) return element;

    // Also try partial match (Figma sometimes adds random suffixes)
    element = $(`[id^="${variation}"]`).first();
    if (element.length > 0) return element;
  }

  return null;
}

/**
 * Replace text content of an element
 */
export function replaceText($: CheerioAPI, id: string, value: string): boolean {
  const element = findElementById($, id);

  if (!element || element.length === 0) {
    console.log(`[template-engine] Element not found: ${id}`);
    return false;
  }

  // For SVG text elements, we need to update the text content
  // Check if it's a text element or contains text elements
  const textElement = element.is('text') ? element : element.find('text').first();

  if (textElement.length > 0) {
    // Update tspan if present, otherwise update text directly
    const tspan = textElement.find('tspan');
    if (tspan.length > 0) {
      tspan.first().text(value);
    } else {
      textElement.text(value);
    }
    return true;
  }

  // Fallback: just set the text content
  element.text(value);
  return true;
}

/**
 * Replace image source of an element
 */
export function replaceImage($: CheerioAPI, id: string, imageUrl: string): boolean {
  const element = findElementById($, id);

  if (!element || element.length === 0) {
    console.log(`[template-engine] Image element not found: ${id}`);
    return false;
  }

  // Check if it's an image element
  const imageElement = element.is('image') ? element : element.find('image').first();

  if (imageElement.length > 0) {
    // SVG images use xlink:href or href
    imageElement.attr('href', imageUrl);
    imageElement.attr('xlink:href', imageUrl);
    return true;
  }

  // Could also be a pattern fill or other element
  console.log(`[template-engine] Element ${id} is not an image element`);
  return false;
}

/**
 * Apply all replacements to a template
 */
export function applyReplacements($: CheerioAPI, replacements: TemplateReplacements): void {
  // Replace simple fields
  if (replacements.title) {
    replaceText($, 'title', replacements.title);
  }

  if (replacements.subtitle) {
    replaceText($, 'subtitle', replacements.subtitle);
  }

  if (replacements.statsNominees) {
    replaceText($, 'stats-nominees', replacements.statsNominees);
    replaceText($, 'stats_nominees', replacements.statsNominees);
  }

  if (replacements.statsVotes) {
    replaceText($, 'stats-votes', replacements.statsVotes);
    replaceText($, 'stats_votes', replacements.statsVotes);
  }

  if (replacements.sourceUrl) {
    replaceText($, 'source-url', replacements.sourceUrl);
    replaceText($, 'source_url', replacements.sourceUrl);
  }

  // Replace nominee data
  if (replacements.nominees) {
    replacements.nominees.forEach((nominee, index) => {
      const n = index + 1;

      // Try different naming conventions
      const namePrefixes = [`nominee-${n}`, `nominee_${n}`, `Nominee ${n}`, `nominee${n}`];

      for (const prefix of namePrefixes) {
        replaceText($, `${prefix}-name`, nominee.name);
        replaceText($, `${prefix}_name`, nominee.name);
        replaceText($, `${prefix} name`, nominee.name);

        replaceText($, `${prefix}-handle`, nominee.handle);
        replaceText($, `${prefix}_handle`, nominee.handle);
        replaceText($, `${prefix} handle`, nominee.handle);

        replaceText($, `${prefix}-votes`, nominee.votes);
        replaceText($, `${prefix}_votes`, nominee.votes);
        replaceText($, `${prefix} votes`, nominee.votes);

        if (nominee.avatarUrl) {
          replaceImage($, `${prefix}-avatar`, nominee.avatarUrl);
          replaceImage($, `${prefix}_avatar`, nominee.avatarUrl);
          replaceImage($, `${prefix} avatar`, nominee.avatarUrl);
        }
      }
    });
  }

  // Apply custom fields
  if (replacements.custom) {
    for (const [id, value] of Object.entries(replacements.custom)) {
      replaceText($, id, value);
    }
  }
}

/**
 * Get the dimensions from an SVG
 */
export function getSvgDimensions($: CheerioAPI): { width: number; height: number } {
  const svg = $('svg');
  const viewBox = svg.attr('viewBox');
  const width = svg.attr('width');
  const height = svg.attr('height');

  // Try to parse from viewBox first
  if (viewBox) {
    const parts = viewBox.split(/[\s,]+/);
    if (parts.length >= 4) {
      return {
        width: parseFloat(parts[2]) || 1920,
        height: parseFloat(parts[3]) || 1080,
      };
    }
  }

  // Fall back to width/height attributes
  return {
    width: parseFloat(width || '1920'),
    height: parseFloat(height || '1080'),
  };
}

/**
 * Generate CSS for loading fonts
 */
function getFontStyles(): string {
  const fontsDir = path.join(process.cwd(), 'public', 'fonts');

  return `
    @font-face {
      font-family: 'Author';
      src: url('file://${fontsDir}/Author/Author-Variable.ttf') format('truetype');
      font-weight: 100 900;
      font-style: normal;
    }
    @font-face {
      font-family: 'Author';
      src: url('file://${fontsDir}/Author/Author-VariableItalic.ttf') format('truetype');
      font-weight: 100 900;
      font-style: italic;
    }
    @font-face {
      font-family: 'Geist';
      src: url('file://${fontsDir}/Geist/GeistVF.ttf') format('truetype');
      font-weight: 100 900;
    }
    @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');
  `;
}

/**
 * Render SVG to PNG using Puppeteer
 */
export async function renderToPng(
  svg: string,
  options: {
    width?: number;
    height?: number;
    scale?: number;
  } = {}
): Promise<Buffer> {
  const pptr = await getPuppeteer();
  const ChromiumClass = await getChromium();

  // Determine if running in serverless (Vercel) or local
  const isLocal = process.env.NODE_ENV === 'development' || !process.env.VERCEL;

  let executablePath: string;
  let args: string[] = [];

  if (isLocal) {
    // Local development - try to find Chrome
    const possiblePaths = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium-browser',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    ];

    executablePath = possiblePaths.find((p) => {
      try {
        require('fs').accessSync(p);
        return true;
      } catch {
        return false;
      }
    }) || '';

    if (!executablePath) {
      throw new Error('Chrome not found. Please install Google Chrome for local development.');
    }
  } else {
    // Serverless - use @sparticuz/chromium
    executablePath = await ChromiumClass.executablePath();
    args = ChromiumClass.args;
  }

  const browser = await pptr.default.launch({
    args,
    executablePath,
    headless: true,
  });

  try {
    const page = await browser.newPage();

    // Parse dimensions from SVG if not provided
    const $ = parseTemplate(svg);
    const svgDimensions = getSvgDimensions($);
    const width = options.width || svgDimensions.width;
    const height = options.height || svgDimensions.height;
    const scale = options.scale || 1;

    // Set viewport
    await page.setViewport({
      width: Math.ceil(width * scale),
      height: Math.ceil(height * scale),
      deviceScaleFactor: scale,
    });

    // Create HTML page with SVG and fonts
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8">
          <style>
            ${getFontStyles()}
            * {
              margin: 0;
              padding: 0;
              box-sizing: border-box;
            }
            body {
              width: ${width}px;
              height: ${height}px;
              overflow: hidden;
            }
            svg {
              width: 100%;
              height: 100%;
            }
          </style>
        </head>
        <body>
          ${svg}
        </body>
      </html>
    `;

    await page.setContent(html, { waitUntil: 'networkidle0' });

    // Wait a bit for fonts to load
    await page.evaluate(() => document.fonts.ready);

    // Take screenshot
    const screenshot = await page.screenshot({
      type: 'png',
      omitBackground: false,
      clip: {
        x: 0,
        y: 0,
        width: Math.ceil(width * scale),
        height: Math.ceil(height * scale),
      },
    });

    return Buffer.from(screenshot);
  } finally {
    await browser.close();
  }
}

/**
 * Full pipeline: parse SVG, apply replacements, render to PNG
 */
export async function processTemplate(
  svg: string,
  replacements: TemplateReplacements,
  options?: {
    width?: number;
    height?: number;
    scale?: number;
  }
): Promise<Buffer> {
  // Parse and modify
  const $ = parseTemplate(svg);
  applyReplacements($, replacements);

  // Get modified SVG
  const modifiedSvg = $.xml();

  // Render to PNG
  return renderToPng(modifiedSvg, options);
}

/**
 * List all replaceable IDs found in an SVG
 * Useful for debugging and validation
 */
export function listTemplateIds(svg: string): string[] {
  const $ = parseTemplate(svg);
  const ids: string[] = [];

  $('[id]').each(function(this: cheerio.Element) {
    const id = $(this).attr('id');
    if (id) {
      ids.push(id);
    }
  });

  return ids;
}

/**
 * Text field with replacement info
 */
export interface TextFieldWithReplacement {
  name: string;
  originalText: string;
  newText: string;
  bounds: { x: number; y: number; width: number; height: number };
  style?: { fontFamily?: string; fontSize?: number; fontWeight?: number };
}

/**
 * Render an image with text overlays using Puppeteer
 * This approach:
 * 1. Uses the original Figma PNG as background
 * 2. Draws white rectangles over the original text positions
 * 3. Draws new text at those positions
 */
export async function renderWithTextOverlays(
  backgroundImageUrl: string,
  textFields: TextFieldWithReplacement[],
  frameBounds: { width: number; height: number },
  frameOrigin: { x: number; y: number },
  options: { scale?: number } = {}
): Promise<Buffer> {
  const pptr = await getPuppeteer();
  const ChromiumClass = await getChromium();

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
    executablePath = await ChromiumClass.executablePath();
    args = ChromiumClass.args;
  }

  const browser = await pptr.default.launch({ args, executablePath, headless: true });

  try {
    const page = await browser.newPage();
    const scale = options.scale || 2;
    const width = Math.round(frameBounds.width);
    const height = Math.round(frameBounds.height);

    await page.setViewport({
      width: width * scale,
      height: height * scale,
      deviceScaleFactor: 1,
    });

    // Build text overlay CSS
    const textOverlaysHtml = textFields.map((field) => {
      // Calculate position relative to frame origin
      const x = Math.round(field.bounds.x - frameOrigin.x);
      const y = Math.round(field.bounds.y - frameOrigin.y);
      const w = Math.round(field.bounds.width);
      const h = Math.round(field.bounds.height);

      const fontSize = field.style?.fontSize || 16;
      const fontWeight = field.style?.fontWeight || 400;
      const fontFamily = field.style?.fontFamily || 'Author, DM Sans, sans-serif';

      return `
        <div style="
          position: absolute;
          left: ${x * scale}px;
          top: ${y * scale}px;
          width: ${w * scale}px;
          height: ${h * scale}px;
          background: #1E1E1E;
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: ${fontFamily};
          font-size: ${fontSize * scale}px;
          font-weight: ${fontWeight};
          color: white;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        ">${field.newText}</div>
      `;
    }).join('\n');

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8">
          <style>
            ${getFontStyles()}
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
              width: ${width * scale}px;
              height: ${height * scale}px;
              position: relative;
              overflow: hidden;
            }
            .background {
              width: 100%;
              height: 100%;
              object-fit: cover;
            }
          </style>
        </head>
        <body>
          <img class="background" src="${backgroundImageUrl}" />
          ${textOverlaysHtml}
        </body>
      </html>
    `;

    await page.setContent(html, { waitUntil: 'networkidle0' });
    await page.evaluate(() => document.fonts.ready);

    const screenshot = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: width * scale, height: height * scale },
    });

    return Buffer.from(screenshot);
  } finally {
    await browser.close();
  }
}
