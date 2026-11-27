/**
 * Infographic Template System
 *
 * Easily create different infographic styles for nominations.
 *
 * Usage:
 *   node scripts/infographic-templates --template=leaderboard --podcast-id=xxx
 *   node scripts/infographic-templates --template=podium --podcast-id=xxx
 *   node scripts/infographic-templates --template=grid --podcast-id=xxx
 *   node scripts/infographic-templates --list
 */

const path = require('path');
const fs = require('fs');

// Available templates
const TEMPLATES = {
  leaderboard: require('./templates/leaderboard'),
  podium: require('./templates/podium'),
  grid: require('./templates/grid'),
  bento: require('./templates/bento'),
  minimal: require('./templates/minimal'),
  social: require('./templates/social'),
};

// Template metadata for listing
const TEMPLATE_INFO = {
  leaderboard: {
    name: 'Leaderboard',
    description: 'Horizontal row of nominees with gold/black championship theme',
    dimensions: '1920x1080',
    bestFor: 'Twitter/X posts, blog headers',
  },
  podium: {
    name: 'Podium',
    description: 'Top 3 on a winner podium with #1 elevated in center',
    dimensions: '1080x1080',
    bestFor: 'Instagram posts, announcements',
  },
  grid: {
    name: 'Grid',
    description: 'Clean grid layout showing all nominees equally',
    dimensions: '1200x1200',
    bestFor: 'Instagram, detailed breakdowns',
  },
  bento: {
    name: 'Bento',
    description: 'Apple-style glass bento grid with stats modules',
    dimensions: '1920x1080',
    bestFor: 'Premium presentations, LinkedIn',
  },
  minimal: {
    name: 'Minimal',
    description: 'Clean white background with simple typography',
    dimensions: '1200x630',
    bestFor: 'OG images, link previews',
  },
  social: {
    name: 'Social Story',
    description: 'Vertical format optimized for Instagram/TikTok stories',
    dimensions: '1080x1920',
    bestFor: 'Stories, vertical video thumbnails',
  },
};

async function listTemplates() {
  console.log('\n📋 Available Infographic Templates\n');
  console.log('─'.repeat(60));

  for (const [key, info] of Object.entries(TEMPLATE_INFO)) {
    console.log(`\n  ${key}`);
    console.log(`  ${'─'.repeat(40)}`);
    console.log(`  Name:       ${info.name}`);
    console.log(`  Size:       ${info.dimensions}`);
    console.log(`  Best for:   ${info.bestFor}`);
    console.log(`  ${info.description}`);
  }

  console.log('\n' + '─'.repeat(60));
  console.log('\nUsage: node scripts/infographic-templates --template=<name> --podcast-id=<uuid>\n');
}

async function main() {
  const args = process.argv.slice(2);

  // Parse arguments
  const listFlag = args.includes('--list');
  const templateArg = args.find(a => a.startsWith('--template='));
  const podcastArg = args.find(a => a.startsWith('--podcast-id='));
  const outputArg = args.find(a => a.startsWith('--output='));

  if (listFlag || args.length === 0) {
    return listTemplates();
  }

  if (!templateArg) {
    console.error('Error: --template=<name> is required');
    console.log('Use --list to see available templates');
    process.exit(1);
  }

  const templateName = templateArg.split('=')[1];
  const podcastId = podcastArg?.split('=')[1];
  const outputPath = outputArg?.split('=')[1];

  if (!TEMPLATES[templateName]) {
    console.error(`Error: Unknown template "${templateName}"`);
    console.log('Available templates:', Object.keys(TEMPLATES).join(', '));
    process.exit(1);
  }

  console.log(`\n🎨 Generating "${templateName}" infographic...\n`);

  const template = TEMPLATES[templateName];
  const result = await template.generate({
    podcastId,
    outputPath,
  });

  console.log(`\n✅ Generated: ${result.path}`);
  console.log(`   Dimensions: ${result.width}x${result.height}`);
}

module.exports = { TEMPLATES, TEMPLATE_INFO };

if (require.main === module) {
  main().catch(console.error);
}
