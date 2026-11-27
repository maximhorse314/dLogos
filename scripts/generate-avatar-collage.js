#!/usr/bin/env node
/**
 * Generate Avatar Collage for Nano Banana Pro
 *
 * Creates a simple avatar grid that can be uploaded as a reference image
 * to Nano Banana Pro for infographic generation.
 *
 * Usage:
 *   npm install sharp node-fetch@2
 *   node scripts/generate-avatar-collage.js
 */

const sharp = require('sharp');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

// Top 5 nominees with their avatar URLs
const NOMINEES = [
  { rank: 1, handle: '@emburlingame', name: 'EM Burlingame', votes: 2, imageUrl: 'https://pbs.twimg.com/profile_images/1987058608518144000/7zmdCfua.jpg' },
  { rank: 2, handle: '@andrewkolvet', name: 'Andrew Kolvet', votes: 1, imageUrl: 'https://pbs.twimg.com/profile_images/3371537600/e82d03749b5f25422b82fdc8541fb912.jpeg' },
  { rank: 3, handle: '@benmulroney', name: 'Ben Mulroney', votes: 1, imageUrl: 'https://pbs.twimg.com/profile_images/1887612053726035968/LfjHgT7Q.jpg' },
  { rank: 4, handle: '@tuckermax', name: 'Tucker Max', votes: 1, imageUrl: 'https://pbs.twimg.com/profile_images/1701315475198595072/m-OJx9Y-.jpg' },
  { rank: 5, handle: '@aschectman', name: 'Andy Schectman', votes: 1, imageUrl: 'https://pbs.twimg.com/profile_images/1341447385453490178/SFSmUTqU.jpg' },
];

const CONFIG = {
  avatarSize: 200,
  padding: 20,
  columns: 5,
  labelHeight: 60,
};

async function downloadImage(url) {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; dLogos/1.0)' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  } catch (error) {
    console.error(`Failed to download ${url}:`, error.message);
    return null;
  }
}

async function createCircularAvatar(imageBuffer, size) {
  const mask = Buffer.from(
    `<svg width="${size}" height="${size}">
      <circle cx="${size/2}" cy="${size/2}" r="${size/2}" fill="white"/>
    </svg>`
  );

  return sharp(imageBuffer)
    .resize(size, size, { fit: 'cover' })
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

async function main() {
  console.log('Generating avatar collage for Nano Banana Pro...\n');

  const outputDir = path.join(__dirname, '../public/generated');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Calculate dimensions
  const cols = Math.min(NOMINEES.length, CONFIG.columns);
  const rows = Math.ceil(NOMINEES.length / CONFIG.columns);
  const cellWidth = CONFIG.avatarSize + CONFIG.padding * 2;
  const cellHeight = CONFIG.avatarSize + CONFIG.labelHeight + CONFIG.padding * 2;
  const width = cellWidth * cols;
  const height = cellHeight * rows;

  console.log(`Canvas: ${width}x${height}, ${cols} columns, ${rows} rows\n`);

  // Download and process avatars
  const avatars = [];
  for (const nominee of NOMINEES) {
    console.log(`Downloading ${nominee.handle}...`);
    const buffer = await downloadImage(nominee.imageUrl);
    if (buffer) {
      const circular = await createCircularAvatar(buffer, CONFIG.avatarSize);
      avatars.push({ ...nominee, buffer: circular });
      console.log(`  ✓ Success`);
    } else {
      avatars.push({ ...nominee, buffer: null });
      console.log(`  ✗ Failed`);
    }
  }

  // Create background with labels
  let labelsSvg = '';
  avatars.forEach((nominee, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cellWidth + cellWidth / 2;
    const y = row * cellHeight + CONFIG.avatarSize + CONFIG.padding + 25;

    labelsSvg += `
      <text x="${x}" y="${y}" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#333">#${nominee.rank} ${nominee.name}</text>
      <text x="${x}" y="${y + 20}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#666">${nominee.handle}</text>
      <text x="${x}" y="${y + 38}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#999">${nominee.votes} vote${nominee.votes !== 1 ? 's' : ''}</text>
    `;
  });

  const background = Buffer.from(
    `<svg width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="#FFFFFF"/>
      ${labelsSvg}
    </svg>`
  );

  // Composite all avatars
  const composites = [{ input: background, top: 0, left: 0 }];

  avatars.forEach((nominee, i) => {
    if (nominee.buffer) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = col * cellWidth + CONFIG.padding;
      const y = row * cellHeight + CONFIG.padding;

      composites.push({
        input: nominee.buffer,
        top: y,
        left: x,
      });
    }
  });

  // Generate collage
  const outputPath = path.join(outputDir, 'avatar-collage.png');

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    }
  })
    .composite(composites)
    .png()
    .toFile(outputPath);

  console.log(`\n✅ Avatar collage saved: ${outputPath}`);
  console.log('\n📋 Nano Banana Pro Prompt:');
  console.log('─'.repeat(50));
  console.log(`
Using the uploaded reference image showing 5 profile photos arranged in a row, create a premium infographic leaderboard.

REFERENCE IMAGE MAPPING (left to right):
1. EM Burlingame (@emburlingame) — 2 votes — WINNER
2. Andrew Kolvet (@andrewkolvet) — 1 vote
3. Ben Mulroney (@benmulroney) — 1 vote
4. Tucker Max (@tuckermax) — 1 vote
5. Andy Schectman (@aschectman) — 1 vote

DESIGN SPECIFICATIONS:
- Aspect ratio: 16:9 landscape
- Theme: Gold and black championship/awards aesthetic
- Style: Apple liquid glass cards (85-90% transparent) with gold borders

LAYOUT:
- Hero section at top: "🏆 Top 5 Most-Nominated Guests" title with 3D gold trophy icon
- Subtitle: "Shaun Newman Podcast"
- Main area: Display the 5 people from reference as circular avatars with gold ring borders
- Each avatar shows: rank badge, name, handle, vote count
- #1 gets largest avatar and special gold glow effect
- Stats footer: "25 Total Nominees | 30 Signatures | dlogos.xyz"

CRITICAL: Preserve the exact faces from the reference image. Place each person in order from the reference, maintaining their facial features exactly.
`);
  console.log('─'.repeat(50));

  return outputPath;
}

main().catch(console.error);
