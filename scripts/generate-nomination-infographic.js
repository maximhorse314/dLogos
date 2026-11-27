#!/usr/bin/env node
/**
 * Generate Nomination Infographic
 *
 * Creates a leaderboard infographic with real avatar images from dLogos nomination data.
 *
 * Usage:
 *   npm install sharp node-fetch@2
 *   node scripts/generate-nomination-infographic.js
 *
 * Or with custom podcast:
 *   node scripts/generate-nomination-infographic.js --podcast-id=30058741-f3fd-45eb-b430-c19cabfa693a
 */

const sharp = require('sharp');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

// Configuration
const CONFIG = {
  // Output dimensions (16:9 landscape)
  width: 1920,
  height: 1080,

  // Colors
  bgGradientStart: '#1a1a1a',
  bgGradientEnd: '#0d0d0d',
  goldPrimary: '#D4AF37',
  goldSecondary: '#FFD700',
  goldDark: '#B8860B',
  textWhite: '#FFFFFF',
  textGray: '#9CA3AF',
  cardBg: 'rgba(255, 255, 255, 0.08)',

  // Layout
  avatarSize: 120,
  goldRingWidth: 4,
  cardPadding: 40,

  // API
  baseUrl: 'https://dlogos.xyz',
};

// Nominee data structure
const NOMINEES_DATA = [
  { rank: 1, handle: '@emburlingame', name: 'EM Burlingame', votes: 2, imageUrl: 'https://pbs.twimg.com/profile_images/1987058608518144000/7zmdCfua.jpg' },
  { rank: 2, handle: '@andrewkolvet', name: 'Andrew Kolvet', votes: 1, imageUrl: 'https://pbs.twimg.com/profile_images/3371537600/e82d03749b5f25422b82fdc8541fb912.jpeg' },
  { rank: 3, handle: '@benmulroney', name: 'Ben Mulroney', votes: 1, imageUrl: 'https://pbs.twimg.com/profile_images/1887612053726035968/LfjHgT7Q.jpg' },
  { rank: 4, handle: '@tuckermax', name: 'Tucker Max', votes: 1, imageUrl: 'https://pbs.twimg.com/profile_images/1701315475198595072/m-OJx9Y-.jpg' },
  { rank: 5, handle: '@aschectman', name: 'Andy Schectman', votes: 1, imageUrl: 'https://pbs.twimg.com/profile_images/1341447385453490178/SFSmUTqU.jpg' },
];

const PODCAST_INFO = {
  name: 'Shaun Newman Podcast',
  totalNominees: 25,
  totalSignatures: 30,
};

/**
 * Download an image from URL and return as Buffer
 */
async function downloadImage(url) {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; dLogos/1.0)',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch ${url}: ${response.status}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (error) {
    console.error(`Error downloading ${url}:`, error.message);
    return null;
  }
}

/**
 * Create a circular avatar with gold ring
 */
async function createAvatarWithRing(imageBuffer, size, ringWidth) {
  const innerSize = size - (ringWidth * 2);

  // Create circular mask
  const circleMask = Buffer.from(
    `<svg width="${innerSize}" height="${innerSize}">
      <circle cx="${innerSize/2}" cy="${innerSize/2}" r="${innerSize/2}" fill="white"/>
    </svg>`
  );

  // Resize and apply circular mask to avatar
  const circularAvatar = await sharp(imageBuffer)
    .resize(innerSize, innerSize, { fit: 'cover' })
    .composite([{
      input: circleMask,
      blend: 'dest-in'
    }])
    .png()
    .toBuffer();

  // Create gold ring
  const ringSize = size;
  const goldRing = Buffer.from(
    `<svg width="${ringSize}" height="${ringSize}">
      <defs>
        <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style="stop-color:#FFD700"/>
          <stop offset="50%" style="stop-color:#D4AF37"/>
          <stop offset="100%" style="stop-color:#B8860B"/>
        </linearGradient>
      </defs>
      <circle cx="${ringSize/2}" cy="${ringSize/2}" r="${ringSize/2 - 1}" fill="none" stroke="url(#goldGrad)" stroke-width="${ringWidth}"/>
    </svg>`
  );

  // Composite avatar onto ring background
  const finalAvatar = await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    }
  })
    .composite([
      { input: goldRing, top: 0, left: 0 },
      { input: circularAvatar, top: ringWidth, left: ringWidth }
    ])
    .png()
    .toBuffer();

  return finalAvatar;
}

/**
 * Create rank badge (gold for #1, silver for #2, bronze for #3)
 */
function createRankBadge(rank, size = 36) {
  const colors = {
    1: { primary: '#FFD700', secondary: '#D4AF37', emoji: '1' },
    2: { primary: '#C0C0C0', secondary: '#A8A8A8', emoji: '2' },
    3: { primary: '#CD7F32', secondary: '#8B4513', emoji: '3' },
    4: { primary: '#4A5568', secondary: '#2D3748', emoji: '4' },
    5: { primary: '#4A5568', secondary: '#2D3748', emoji: '5' },
  };

  const color = colors[rank] || colors[5];

  return Buffer.from(
    `<svg width="${size}" height="${size}">
      <defs>
        <linearGradient id="badge${rank}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style="stop-color:${color.primary}"/>
          <stop offset="100%" style="stop-color:${color.secondary}"/>
        </linearGradient>
      </defs>
      <circle cx="${size/2}" cy="${size/2}" r="${size/2 - 2}" fill="url(#badge${rank})" stroke="#000" stroke-width="1"/>
      <text x="${size/2}" y="${size/2 + 6}" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#000">${rank}</text>
    </svg>`
  );
}

/**
 * Create the main infographic
 */
async function generateInfographic() {
  console.log('Generating nomination infographic...\n');

  // Create output directory
  const outputDir = path.join(__dirname, '../public/generated');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Download all avatars
  console.log('Downloading avatars...');
  const avatars = await Promise.all(
    NOMINEES_DATA.map(async (nominee) => {
      const buffer = await downloadImage(nominee.imageUrl);
      if (buffer) {
        const avatarWithRing = await createAvatarWithRing(buffer, CONFIG.avatarSize, CONFIG.goldRingWidth);
        console.log(`  ✓ ${nominee.handle}`);
        return { ...nominee, avatarBuffer: avatarWithRing };
      }
      console.log(`  ✗ ${nominee.handle} (failed)`);
      return { ...nominee, avatarBuffer: null };
    })
  );

  // Create background with gradient
  const background = Buffer.from(
    `<svg width="${CONFIG.width}" height="${CONFIG.height}">
      <defs>
        <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style="stop-color:${CONFIG.bgGradientStart}"/>
          <stop offset="100%" style="stop-color:${CONFIG.bgGradientEnd}"/>
        </linearGradient>
        <linearGradient id="goldText" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" style="stop-color:#FFD700"/>
          <stop offset="50%" style="stop-color:#D4AF37"/>
          <stop offset="100%" style="stop-color:#FFD700"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#bgGrad)"/>

      <!-- Subtle pattern overlay -->
      <rect width="100%" height="100%" fill="url(#bgGrad)" opacity="0.9"/>

      <!-- Title -->
      <text x="${CONFIG.width/2}" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="52" font-weight="bold" fill="url(#goldText)">🏆 Top 5 Most-Nominated Guests</text>

      <!-- Podcast name -->
      <text x="${CONFIG.width/2}" y="150" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" fill="${CONFIG.textGray}">${PODCAST_INFO.name}</text>

      <!-- Glass card background for nominees -->
      <rect x="100" y="200" width="${CONFIG.width - 200}" height="650" rx="24" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.1)" stroke-width="1"/>

      <!-- Stats bar -->
      <rect x="100" y="880" width="${CONFIG.width - 200}" height="80" rx="16" fill="rgba(255,255,255,0.03)" stroke="rgba(212,175,55,0.3)" stroke-width="1"/>
      <text x="300" y="930" text-anchor="middle" font-family="Arial, sans-serif" font-size="32" font-weight="bold" fill="${CONFIG.textWhite}">${PODCAST_INFO.totalNominees}</text>
      <text x="300" y="955" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="${CONFIG.textGray}">Total Nominees</text>

      <text x="${CONFIG.width/2}" y="930" text-anchor="middle" font-family="Arial, sans-serif" font-size="32" font-weight="bold" fill="${CONFIG.textWhite}">${PODCAST_INFO.totalSignatures}</text>
      <text x="${CONFIG.width/2}" y="955" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="${CONFIG.textGray}">Signatures</text>

      <text x="${CONFIG.width - 300}" y="930" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" fill="${CONFIG.goldPrimary}">dlogos.xyz</text>
      <text x="${CONFIG.width - 300}" y="955" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="${CONFIG.textGray}">Vote for guests</text>
    </svg>`
  );

  // Calculate positions for avatars (horizontal layout)
  const startX = 200;
  const spacing = (CONFIG.width - 400) / 5;
  const avatarY = 350;

  // Build composite layers
  const composites = [{ input: background, top: 0, left: 0 }];

  // Add each nominee
  for (let i = 0; i < avatars.length; i++) {
    const nominee = avatars[i];
    const x = Math.round(startX + (spacing * i) + (spacing / 2) - (CONFIG.avatarSize / 2));
    const y = avatarY;

    if (nominee.avatarBuffer) {
      // Add avatar
      composites.push({
        input: nominee.avatarBuffer,
        top: y,
        left: x,
      });

      // Add rank badge
      const badgeSize = 40;
      composites.push({
        input: createRankBadge(nominee.rank, badgeSize),
        top: y - 10,
        left: x + CONFIG.avatarSize - badgeSize + 5,
      });
    }

    // Add name and handle text as SVG overlay
    const textOverlay = Buffer.from(
      `<svg width="200" height="120">
        <text x="100" y="30" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="${CONFIG.textWhite}">${nominee.name.length > 15 ? nominee.name.substring(0, 15) + '...' : nominee.name}</text>
        <text x="100" y="55" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="${CONFIG.textGray}">${nominee.handle}</text>
        <text x="100" y="85" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="${CONFIG.goldPrimary}">${nominee.votes}</text>
        <text x="100" y="105" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="${CONFIG.textGray}">${nominee.votes === 1 ? 'vote' : 'votes'}</text>
      </svg>`
    );

    composites.push({
      input: textOverlay,
      top: y + CONFIG.avatarSize + 20,
      left: x + (CONFIG.avatarSize / 2) - 100,
    });
  }

  // Generate final image
  console.log('\nCompositing infographic...');

  const outputPath = path.join(outputDir, 'nomination-leaderboard.png');

  await sharp({
    create: {
      width: CONFIG.width,
      height: CONFIG.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 1 }
    }
  })
    .composite(composites)
    .png({ quality: 90 })
    .toFile(outputPath);

  console.log(`\n✅ Infographic generated: ${outputPath}`);
  console.log(`   Dimensions: ${CONFIG.width}x${CONFIG.height}`);
  console.log(`   Nominees: ${avatars.filter(a => a.avatarBuffer).length}/${avatars.length}`);

  return outputPath;
}

/**
 * Fetch live data from dLogos API
 */
async function fetchNominationsFromAPI(podcastId) {
  const url = `${CONFIG.baseUrl}/api/v2/podcasts/${podcastId}/nominations?limit=5&include_nominee=true`;

  try {
    const response = await fetch(url);
    const data = await response.json();

    if (data.success && data.data?.nominations) {
      return data.data.nominations.map((nom, index) => ({
        rank: index + 1,
        handle: `@${nom.x_handle}`,
        name: nom.nominee?.first_name
          ? `${nom.nominee.first_name} ${nom.nominee.last_name || ''}`.trim()
          : nom.x_handle,
        votes: nom.votes_count || nom.signatures_count || 0,
        imageUrl: nom.nominee?.image_url || '',
      }));
    }
  } catch (error) {
    console.error('Error fetching from API:', error.message);
  }

  return null;
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  const podcastIdArg = args.find(a => a.startsWith('--podcast-id='));

  if (podcastIdArg) {
    const podcastId = podcastIdArg.split('=')[1];
    console.log(`Fetching live data for podcast: ${podcastId}`);

    const liveData = await fetchNominationsFromAPI(podcastId);
    if (liveData) {
      NOMINEES_DATA.length = 0;
      NOMINEES_DATA.push(...liveData);
      console.log(`Loaded ${liveData.length} nominees from API\n`);
    }
  }

  await generateInfographic();
}

main().catch(console.error);
