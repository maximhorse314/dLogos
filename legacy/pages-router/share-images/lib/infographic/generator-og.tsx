/**
 * World-Class Infographic Generator using @vercel/og
 *
 * Uses Satori (via @vercel/og) for serverless image generation.
 * All templates are 16:9 (1920x1080) with consistent typography:
 * - Author: Primary heading font
 * - DM Sans: Secondary body font
 */

import { ImageResponse } from '@vercel/og';
import { DLD_COLORS, INFOGRAPHIC_PRESETS } from './design-system';
import { NomineeData, PodcastData, InfographicConfig, TEMPLATE_METADATA } from './types';

// Font families as CSS strings
const AUTHOR = 'Author, system-ui, sans-serif';
const DM_SANS = 'DM Sans, system-ui, sans-serif';

// Standard dimensions for all templates
const WIDTH = 1920;
const HEIGHT = 1080;

/**
 * Shared avatar component with ring
 */
function Avatar({
  nominee,
  size,
  ringColor,
  showRank = true,
}: {
  nominee: NomineeData;
  size: number;
  ringColor: string;
  showRank?: boolean;
}) {
  const rankColors: Record<number, string> = {
    1: 'linear-gradient(135deg, #FFCC5F 0%, #947845 100%)',
    2: 'linear-gradient(135deg, #E8E8E8 0%, #A0A0A0 100%)',
    3: 'linear-gradient(135deg, #CD9B6A 0%, #8B5A2B 100%)',
  };

  return (
    <div style={{ display: 'flex', position: 'relative' }}>
      {/* Outer ring */}
      <div
        style={{
          width: size + 8,
          height: size + 8,
          borderRadius: '50%',
          background: ringColor,
          padding: 3,
          display: 'flex',
        }}
      >
        {/* Inner border */}
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '50%',
            background: DLD_COLORS.black,
            padding: 3,
            display: 'flex',
          }}
        >
          {nominee.imageUrl ? (
            <img
              src={nominee.imageUrl}
              width={size - 4}
              height={size - 4}
              style={{ borderRadius: '50%', objectFit: 'cover' }}
            />
          ) : (
            <div
              style={{
                width: size - 4,
                height: size - 4,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #1E1E2E 0%, #2D2D44 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: size * 0.35,
                fontWeight: 600,
                fontFamily: AUTHOR,
                color: '#FFCC5F',
              }}
            >
              {nominee.name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>
      </div>
      {/* Rank badge */}
      {showRank && (
        <div
          style={{
            position: 'absolute',
            top: -6,
            right: -6,
            width: size * 0.28,
            height: size * 0.28,
            borderRadius: '50%',
            background: rankColors[nominee.rank] || 'linear-gradient(135deg, #4B5563 0%, #374151 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: size * 0.14,
            fontWeight: 700,
            fontFamily: DM_SANS,
            color: nominee.rank <= 3 ? DLD_COLORS.black : DLD_COLORS.white,
            border: `2px solid ${DLD_COLORS.black}`,
          }}
        >
          {nominee.rank}
        </div>
      )}
    </div>
  );
}

/**
 * Template 1: Leaderboard - Championship horizontal row
 */
export function generateLeaderboardImage(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): ImageResponse {
  const theme = INFOGRAPHIC_PRESETS.themes[config.theme];
  const maxNominees = Math.min(nominees.length, config.maxNominees || 5);
  const displayNominees = nominees.slice(0, maxNominees);
  const title = config.title || 'Top Nominated Guests';
  const subtitle = config.subtitle || podcast.name;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: `linear-gradient(160deg, ${theme.background} 0%, ${DLD_COLORS.black} 100%)`,
          padding: '60px 80px',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 50 }}>
          <div
            style={{
              display: 'flex',
              fontSize: 56,
              fontWeight: 600,
              fontFamily: AUTHOR,
              background: config.theme === 'gold'
                ? 'linear-gradient(90deg, #FFCC5F 0%, #FFE4A0 50%, #FFCC5F 100%)'
                : config.theme === 'violet'
                ? 'linear-gradient(90deg, #826BFF 0%, #A594FF 50%, #826BFF 100%)'
                : 'linear-gradient(90deg, #FFFFFF 0%, #E0E0E0 50%, #FFFFFF 100%)',
              backgroundClip: 'text',
              color: 'transparent',
              letterSpacing: '-1px',
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 24,
              fontFamily: DM_SANS,
              color: theme.subtle,
              marginTop: 12,
              letterSpacing: '0.5px',
            }}
          >
            {subtitle}
          </div>
        </div>

        {/* Glass container */}
        <div
          style={{
            display: 'flex',
            flex: 1,
            background: 'rgba(255,255,255,0.03)',
            borderRadius: 32,
            border: '1px solid rgba(255,255,255,0.08)',
            padding: '50px 70px',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* Nominees row */}
          <div style={{ display: 'flex', gap: 60, alignItems: 'flex-start' }}>
            {displayNominees.map((nominee) => (
              <div
                key={nominee.handle}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  minWidth: 200,
                }}
              >
                <Avatar
                  nominee={nominee}
                  size={130}
                  ringColor={
                    nominee.rank === 1
                      ? 'linear-gradient(135deg, #FFCC5F 0%, #947845 100%)'
                      : `linear-gradient(135deg, ${theme.accent}40 0%, ${theme.accent}20 100%)`
                  }
                />
                <div
                  style={{
                    display: 'flex',
                    fontSize: 22,
                    fontWeight: 600,
                    fontFamily: AUTHOR,
                    color: theme.text,
                    marginTop: 24,
                    textAlign: 'center',
                  }}
                >
                  {nominee.name.length > 18 ? nominee.name.substring(0, 18) + '...' : nominee.name}
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 15,
                    fontFamily: DM_SANS,
                    color: theme.subtle,
                    marginTop: 6,
                  }}
                >
                  {nominee.handle}
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 48,
                    fontWeight: 700,
                    fontFamily: AUTHOR,
                    color: theme.accent,
                    marginTop: 20,
                    lineHeight: 1,
                  }}
                >
                  {nominee.votes}
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 13,
                    fontFamily: DM_SANS,
                    color: theme.subtle,
                    marginTop: 6,
                    textTransform: 'uppercase',
                    letterSpacing: '2px',
                  }}
                >
                  votes
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer stats */}
        {config.showStats !== false && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 40,
              padding: '28px 60px',
              background: 'rgba(255,255,255,0.02)',
              borderRadius: 20,
              border: '1px solid rgba(255,255,255,0.05)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 50 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ display: 'flex', fontSize: 36, fontWeight: 700, fontFamily: AUTHOR, color: theme.text }}>
                  {podcast.totalNominees}
                </div>
                <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: theme.subtle, textTransform: 'uppercase', letterSpacing: '1px' }}>
                  Total Nominees
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ display: 'flex', fontSize: 36, fontWeight: 700, fontFamily: AUTHOR, color: theme.text }}>
                  {podcast.totalSignatures}
                </div>
                <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: theme.subtle, textTransform: 'uppercase', letterSpacing: '1px' }}>
                  Signatures
                </div>
              </div>
            </div>
            {config.showBranding !== false && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                <div style={{ display: 'flex', fontSize: 22, fontWeight: 600, fontFamily: AUTHOR, color: theme.accent }}>
                  dlogos.xyz
                </div>
                <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: theme.subtle }}>
                  Shape the dialogue
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}

/**
 * Template 2: Podium - Award ceremony with dramatic 3-level podium
 */
export function generatePodiumImage(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): ImageResponse {
  const theme = INFOGRAPHIC_PRESETS.themes[config.theme];
  const top3 = nominees.slice(0, 3);
  const title = config.title || 'Top 3 Nominees';
  const subtitle = config.subtitle || podcast.name;

  // Podium order: 2nd (left), 1st (center), 3rd (right)
  const podiumOrder = [top3[1] || top3[0], top3[0], top3[2] || top3[0]];
  const podiumHeights = [220, 300, 160];
  const podiumColors = [
    'linear-gradient(180deg, #C0C0C0 0%, #808080 100%)',
    'linear-gradient(180deg, #FFCC5F 0%, #947845 100%)',
    'linear-gradient(180deg, #CD9B6A 0%, #8B5A2B 100%)',
  ];

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: `radial-gradient(ellipse 150% 100% at 50% 0%, ${theme.background} 0%, ${DLD_COLORS.black} 70%)`,
          padding: '50px 80px',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 30 }}>
          <div
            style={{
              display: 'flex',
              fontSize: 52,
              fontWeight: 600,
              fontFamily: AUTHOR,
              background: 'linear-gradient(90deg, #FFCC5F 0%, #FFE4A0 50%, #FFCC5F 100%)',
              backgroundClip: 'text',
              color: 'transparent',
            }}
          >
            {title}
          </div>
          <div style={{ display: 'flex', fontSize: 22, fontFamily: DM_SANS, color: theme.subtle, marginTop: 10 }}>
            {subtitle}
          </div>
        </div>

        {/* Podium section */}
        <div style={{ display: 'flex', flex: 1, alignItems: 'flex-end', justifyContent: 'center', gap: 30, paddingBottom: 60 }}>
          {podiumOrder.map((nominee, idx) => (
            <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              {/* Avatar */}
              <Avatar
                nominee={nominee}
                size={idx === 1 ? 140 : 110}
                ringColor={podiumColors[idx]}
                showRank={false}
              />
              {/* Name & votes */}
              <div style={{ display: 'flex', fontSize: 20, fontWeight: 600, fontFamily: AUTHOR, color: theme.text, marginTop: 20 }}>
                {nominee.name.length > 16 ? nominee.name.substring(0, 16) + '...' : nominee.name}
              </div>
              <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: theme.subtle, marginTop: 4 }}>
                {nominee.handle}
              </div>
              <div style={{ display: 'flex', fontSize: 36, fontWeight: 700, fontFamily: AUTHOR, color: theme.accent, marginTop: 12 }}>
                {nominee.votes}
              </div>
              <div style={{ display: 'flex', fontSize: 11, fontFamily: DM_SANS, color: theme.subtle, textTransform: 'uppercase', letterSpacing: '1.5px' }}>
                votes
              </div>
              {/* Podium block */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  width: 240,
                  height: podiumHeights[idx],
                  background: podiumColors[idx],
                  borderRadius: '16px 16px 0 0',
                  marginTop: 24,
                  paddingTop: 28,
                  boxShadow: '0 -10px 40px rgba(0,0,0,0.3)',
                }}
              >
                <div style={{ display: 'flex', fontSize: 64, fontWeight: 700, fontFamily: AUTHOR, color: DLD_COLORS.black }}>
                  {idx === 1 ? '1' : idx === 0 ? '2' : '3'}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Branding */}
        {config.showBranding !== false && (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <div style={{ display: 'flex', fontSize: 18, fontFamily: AUTHOR, color: theme.subtle }}>
              dlogos.xyz
            </div>
          </div>
        )}
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}

/**
 * Template 3: Grid - Premium glass cards in balanced grid
 */
export function generateGridImage(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): ImageResponse {
  const theme = INFOGRAPHIC_PRESETS.themes[config.theme];
  const maxNominees = Math.min(nominees.length, config.maxNominees || 8);
  const displayNominees = nominees.slice(0, maxNominees);
  const title = config.title || 'Nominated Guests';
  const subtitle = config.subtitle || podcast.name;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: `linear-gradient(150deg, ${theme.background} 0%, ${DLD_COLORS.black} 100%)`,
          padding: '50px 70px',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 40 }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 48, fontWeight: 600, fontFamily: AUTHOR, color: theme.text }}>
              {title}
            </div>
            <div style={{ display: 'flex', fontSize: 20, fontFamily: DM_SANS, color: theme.subtle, marginTop: 8 }}>
              {subtitle}
            </div>
          </div>
          {config.showBranding !== false && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
              <div style={{ display: 'flex', fontSize: 24, fontWeight: 600, fontFamily: AUTHOR, color: theme.accent }}>
                dlogos.xyz
              </div>
              {config.showStats !== false && (
                <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: theme.subtle, marginTop: 4 }}>
                  {podcast.totalSignatures} total signatures
                </div>
              )}
            </div>
          )}
        </div>

        {/* Grid */}
        <div
          style={{
            display: 'flex',
            flex: 1,
            flexWrap: 'wrap',
            gap: 24,
            justifyContent: 'center',
            alignContent: 'center',
          }}
        >
          {displayNominees.map((nominee) => (
            <div
              key={nominee.handle}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                width: 200,
                padding: '32px 24px',
                background: 'rgba(255,255,255,0.04)',
                borderRadius: 24,
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <Avatar
                nominee={nominee}
                size={90}
                ringColor={`linear-gradient(135deg, ${theme.accent}60 0%, ${theme.accent}20 100%)`}
              />
              <div style={{ display: 'flex', fontSize: 17, fontWeight: 600, fontFamily: AUTHOR, color: theme.text, marginTop: 20, textAlign: 'center' }}>
                {nominee.name.length > 14 ? nominee.name.substring(0, 14) + '...' : nominee.name}
              </div>
              <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: theme.subtle, marginTop: 4 }}>
                {nominee.handle}
              </div>
              <div style={{ display: 'flex', fontSize: 36, fontWeight: 700, fontFamily: AUTHOR, color: theme.accent, marginTop: 16 }}>
                {nominee.votes}
              </div>
              <div style={{ display: 'flex', fontSize: 11, fontFamily: DM_SANS, color: theme.subtle, textTransform: 'uppercase', letterSpacing: '1.5px' }}>
                votes
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}

/**
 * Template 4: Bento - Apple-style asymmetric glass modules
 */
export function generateBentoImage(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): ImageResponse {
  const theme = INFOGRAPHIC_PRESETS.themes[config.theme];
  const displayNominees = nominees.slice(0, 5);
  const hero = displayNominees[0];
  const others = displayNominees.slice(1, 5);
  const title = config.title || 'Top Nominees';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          background: `linear-gradient(145deg, ${theme.background} 0%, ${DLD_COLORS.black} 100%)`,
          padding: 40,
          gap: 24,
        }}
      >
        {/* Left: Hero card (40%) */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: '38%',
            background: 'rgba(255,255,255,0.05)',
            borderRadius: 32,
            border: '1px solid rgba(255,255,255,0.1)',
            padding: 48,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: theme.accent, textTransform: 'uppercase', letterSpacing: '3px', marginBottom: 24 }}>
            #1 {title}
          </div>
          <Avatar
            nominee={hero}
            size={160}
            ringColor="linear-gradient(135deg, #FFCC5F 0%, #947845 100%)"
            showRank={false}
          />
          <div style={{ display: 'flex', fontSize: 32, fontWeight: 600, fontFamily: AUTHOR, color: theme.text, marginTop: 32 }}>
            {hero.name}
          </div>
          <div style={{ display: 'flex', fontSize: 16, fontFamily: DM_SANS, color: theme.subtle, marginTop: 8 }}>
            {hero.handle}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 32 }}>
            <div style={{ display: 'flex', fontSize: 72, fontWeight: 700, fontFamily: AUTHOR, color: theme.accent, lineHeight: 1 }}>
              {hero.votes}
            </div>
            <div style={{ display: 'flex', fontSize: 18, fontFamily: DM_SANS, color: theme.subtle }}>
              votes
            </div>
          </div>
        </div>

        {/* Right side (60%) */}
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: 24 }}>
          {/* Stats row */}
          <div style={{ display: 'flex', gap: 24, height: 140 }}>
            <div style={{ display: 'flex', flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.04)', borderRadius: 24, border: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ display: 'flex', fontSize: 44, fontWeight: 700, fontFamily: AUTHOR, color: theme.text }}>{podcast.totalNominees}</div>
              <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: theme.subtle, textTransform: 'uppercase', letterSpacing: '1px' }}>Nominees</div>
            </div>
            <div style={{ display: 'flex', flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.04)', borderRadius: 24, border: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ display: 'flex', fontSize: 44, fontWeight: 700, fontFamily: AUTHOR, color: theme.text }}>{podcast.totalSignatures}</div>
              <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: theme.subtle, textTransform: 'uppercase', letterSpacing: '1px' }}>Signatures</div>
            </div>
            {config.showBranding !== false && (
              <div style={{ display: 'flex', flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.04)', borderRadius: 24, border: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ display: 'flex', fontSize: 24, fontWeight: 600, fontFamily: AUTHOR, color: theme.accent }}>dlogos.xyz</div>
                <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: theme.subtle }}>Shape the dialogue</div>
              </div>
            )}
          </div>

          {/* Runners-up grid */}
          <div style={{ display: 'flex', flex: 1, gap: 24 }}>
            {others.map((nominee) => (
              <div
                key={nominee.handle}
                style={{
                  display: 'flex',
                  flex: 1,
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(255,255,255,0.04)',
                  borderRadius: 24,
                  border: '1px solid rgba(255,255,255,0.06)',
                  padding: 24,
                }}
              >
                <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: theme.accent, marginBottom: 16 }}>
                  #{nominee.rank}
                </div>
                <Avatar
                  nominee={nominee}
                  size={72}
                  ringColor={`linear-gradient(135deg, ${theme.accent}50 0%, ${theme.accent}20 100%)`}
                  showRank={false}
                />
                <div style={{ display: 'flex', fontSize: 16, fontWeight: 600, fontFamily: AUTHOR, color: theme.text, marginTop: 16 }}>
                  {nominee.name.length > 12 ? nominee.name.substring(0, 12) + '...' : nominee.name}
                </div>
                <div style={{ display: 'flex', fontSize: 32, fontWeight: 700, fontFamily: AUTHOR, color: theme.accent, marginTop: 12 }}>
                  {nominee.votes}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}

/**
 * Template 5: Minimal - Clean editorial typography
 */
export function generateMinimalImage(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): ImageResponse {
  const isLight = config.theme === 'light';
  const bgColor = isLight ? '#FAFAFA' : DLD_COLORS.black;
  const textColor = isLight ? DLD_COLORS.black : DLD_COLORS.white;
  const subtleColor = '#6B7280';
  const accentColor = DLD_COLORS.violet;
  const maxNominees = Math.min(nominees.length, config.maxNominees || 5);
  const displayNominees = nominees.slice(0, maxNominees);
  const title = config.title || 'Top Nominated Guests';
  const subtitle = config.subtitle || podcast.name;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: bgColor,
          padding: '70px 100px',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 60 }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 52, fontWeight: 600, fontFamily: AUTHOR, color: textColor, letterSpacing: '-1px' }}>
              {title}
            </div>
            <div style={{ display: 'flex', fontSize: 20, fontFamily: DM_SANS, color: subtleColor, marginTop: 12 }}>
              {subtitle}
            </div>
          </div>
          {config.showBranding !== false && (
            <div style={{ display: 'flex', fontSize: 20, fontWeight: 600, fontFamily: AUTHOR, color: accentColor }}>
              dlogos.xyz
            </div>
          )}
        </div>

        {/* Nominees row */}
        <div style={{ display: 'flex', flex: 1, justifyContent: 'center', alignItems: 'center', gap: 70 }}>
          {displayNominees.map((nominee) => (
            <div key={nominee.handle} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ display: 'flex', position: 'relative' }}>
                <div style={{ width: 100, height: 100, borderRadius: '50%', background: `linear-gradient(135deg, ${accentColor} 0%, ${accentColor}80 100%)`, padding: 3, display: 'flex' }}>
                  {nominee.imageUrl ? (
                    <img src={nominee.imageUrl} width={94} height={94} style={{ borderRadius: '50%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: 94, height: 94, borderRadius: '50%', background: isLight ? '#F3F4F6' : '#1F1F1F', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, fontWeight: 600, fontFamily: AUTHOR, color: accentColor }}>
                      {nominee.name.charAt(0)}
                    </div>
                  )}
                </div>
                <div style={{ position: 'absolute', top: -8, right: -8, width: 32, height: 32, borderRadius: '50%', background: textColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, fontFamily: DM_SANS, color: bgColor }}>
                  {nominee.rank}
                </div>
              </div>
              <div style={{ display: 'flex', fontSize: 20, fontWeight: 600, fontFamily: AUTHOR, color: textColor, marginTop: 24 }}>
                {nominee.name.length > 16 ? nominee.name.substring(0, 16) + '...' : nominee.name}
              </div>
              <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: subtleColor, marginTop: 6 }}>
                {nominee.handle}
              </div>
              <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, fontFamily: AUTHOR, color: accentColor, marginTop: 16 }}>
                {nominee.votes}
              </div>
            </div>
          ))}
        </div>

        {/* Footer stats */}
        {config.showStats !== false && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 80, marginTop: 50, paddingTop: 30, borderTop: `1px solid ${isLight ? '#E5E7EB' : '#2D2D2D'}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, fontFamily: AUTHOR, color: textColor }}>{podcast.totalNominees}</div>
              <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: subtleColor }}>nominees</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, fontFamily: AUTHOR, color: textColor }}>{podcast.totalSignatures}</div>
              <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: subtleColor }}>signatures</div>
            </div>
          </div>
        )}
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}

/**
 * Template 6: Spotlight - Cinematic with dramatic lighting
 */
export function generateSocialStoryImage(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): ImageResponse {
  const theme = INFOGRAPHIC_PRESETS.themes[config.theme];
  const maxNominees = Math.min(nominees.length, config.maxNominees || 5);
  const displayNominees = nominees.slice(0, maxNominees);
  const title = config.title || 'Top Nominees';
  const subtitle = config.subtitle || podcast.name;

  // Gradient accents based on theme
  const gradientStart = config.theme === 'violet' ? '#826BFF' : config.theme === 'gold' ? '#FFCC5F' : '#00D4FF';
  const gradientEnd = config.theme === 'violet' ? '#FF6B9D' : config.theme === 'gold' ? '#FF6B6B' : '#FF00FF';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: `radial-gradient(ellipse 80% 60% at 50% 0%, ${theme.background} 0%, ${DLD_COLORS.black} 100%)`,
          padding: '50px 80px',
        }}
      >
        {/* Header with gradient text */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 40 }}>
          <div
            style={{
              display: 'flex',
              fontSize: 56,
              fontWeight: 600,
              fontFamily: AUTHOR,
              background: `linear-gradient(90deg, ${gradientStart} 0%, ${gradientEnd} 100%)`,
              backgroundClip: 'text',
              color: 'transparent',
            }}
          >
            {title}
          </div>
          <div style={{ display: 'flex', fontSize: 20, fontFamily: DM_SANS, color: theme.subtle, marginTop: 12 }}>
            {subtitle}
          </div>
        </div>

        {/* Nominees in spotlight cards */}
        <div style={{ display: 'flex', flex: 1, gap: 28, justifyContent: 'center', alignItems: 'center' }}>
          {displayNominees.map((nominee, idx) => (
            <div
              key={nominee.handle}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                padding: '36px 32px',
                background: `linear-gradient(180deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%)`,
                borderRadius: 28,
                border: idx === 0 ? `2px solid ${gradientStart}40` : '1px solid rgba(255,255,255,0.08)',
                minWidth: 220,
              }}
            >
              {/* Rank with glow effect for #1 */}
              <div
                style={{
                  display: 'flex',
                  fontSize: 16,
                  fontWeight: 600,
                  fontFamily: DM_SANS,
                  color: idx === 0 ? gradientStart : theme.subtle,
                  marginBottom: 20,
                }}
              >
                #{nominee.rank}
              </div>
              <Avatar
                nominee={nominee}
                size={idx === 0 ? 120 : 100}
                ringColor={idx === 0 ? `linear-gradient(135deg, ${gradientStart} 0%, ${gradientEnd} 100%)` : `linear-gradient(135deg, ${theme.accent}40 0%, ${theme.accent}20 100%)`}
                showRank={false}
              />
              <div style={{ display: 'flex', fontSize: 20, fontWeight: 600, fontFamily: AUTHOR, color: theme.text, marginTop: 24 }}>
                {nominee.name.length > 14 ? nominee.name.substring(0, 14) + '...' : nominee.name}
              </div>
              <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: theme.subtle, marginTop: 6 }}>
                {nominee.handle}
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: idx === 0 ? 48 : 40,
                  fontWeight: 700,
                  fontFamily: AUTHOR,
                  background: idx === 0 ? `linear-gradient(90deg, ${gradientStart} 0%, ${gradientEnd} 100%)` : undefined,
                  backgroundClip: idx === 0 ? 'text' : undefined,
                  color: idx === 0 ? 'transparent' : theme.accent,
                  marginTop: 20,
                }}
              >
                {nominee.votes}
              </div>
              <div style={{ display: 'flex', fontSize: 11, fontFamily: DM_SANS, color: theme.subtle, textTransform: 'uppercase', letterSpacing: '2px' }}>
                votes
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 40 }}>
          {config.showStats !== false && (
            <div style={{ display: 'flex', gap: 50 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, fontFamily: AUTHOR, color: theme.text }}>{podcast.totalSignatures}</div>
                <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: theme.subtle }}>total votes</div>
              </div>
            </div>
          )}
          {config.showBranding !== false && (
            <div
              style={{
                display: 'flex',
                fontSize: 20,
                fontWeight: 600,
                fontFamily: AUTHOR,
                background: `linear-gradient(90deg, ${gradientStart} 0%, ${gradientEnd} 100%)`,
                backgroundClip: 'text',
                color: 'transparent',
              }}
            >
              dlogos.xyz
            </div>
          )}
        </div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}

/**
 * Template 7: Cards - Floating cards with depth
 */
export function generateTwitterCardImage(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): ImageResponse {
  const theme = INFOGRAPHIC_PRESETS.themes[config.theme];
  const maxNominees = Math.min(nominees.length, config.maxNominees || 5);
  const displayNominees = nominees.slice(0, maxNominees);
  const title = config.title || 'Top Nominees';
  const subtitle = config.subtitle || podcast.name;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: `linear-gradient(135deg, #0F172A 0%, #1E293B 50%, #0F172A 100%)`,
          padding: '50px 80px',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 40 }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 48, fontWeight: 600, fontFamily: AUTHOR, color: '#FFFFFF' }}>
              {title}
            </div>
            <div style={{ display: 'flex', fontSize: 18, fontFamily: DM_SANS, color: '#94A3B8', marginTop: 8 }}>
              {subtitle}
            </div>
          </div>
          {/* Stats pill */}
          {config.showStats !== false && (
            <div style={{ display: 'flex', background: 'rgba(255,255,255,0.08)', borderRadius: 100, padding: '16px 32px', gap: 40 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ display: 'flex', fontSize: 24, fontWeight: 700, fontFamily: AUTHOR, color: '#FFFFFF' }}>{podcast.totalNominees}</div>
                <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: '#94A3B8' }}>nominees</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ display: 'flex', fontSize: 24, fontWeight: 700, fontFamily: AUTHOR, color: '#FFFFFF' }}>{podcast.totalSignatures}</div>
                <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: '#94A3B8' }}>votes</div>
              </div>
            </div>
          )}
        </div>

        {/* Floating cards */}
        <div style={{ display: 'flex', flex: 1, gap: 28, justifyContent: 'center', alignItems: 'center' }}>
          {displayNominees.map((nominee, idx) => (
            <div
              key={nominee.handle}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                padding: '40px 36px',
                background: 'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 100%)',
                borderRadius: 28,
                border: '1px solid rgba(255,255,255,0.1)',
                boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
                transform: idx === 0 ? 'translateY(-20px)' : idx === 1 || idx === displayNominees.length - 1 ? 'translateY(-10px)' : undefined,
                minWidth: 200,
              }}
            >
              <Avatar
                nominee={nominee}
                size={100}
                ringColor={
                  nominee.rank === 1 ? 'linear-gradient(135deg, #FFCC5F 0%, #947845 100%)' :
                  nominee.rank === 2 ? 'linear-gradient(135deg, #C0C0C0 0%, #808080 100%)' :
                  nominee.rank === 3 ? 'linear-gradient(135deg, #CD9B6A 0%, #8B5A2B 100%)' :
                  'linear-gradient(135deg, #475569 0%, #334155 100%)'
                }
              />
              <div style={{ display: 'flex', fontSize: 18, fontWeight: 600, fontFamily: AUTHOR, color: '#FFFFFF', marginTop: 24 }}>
                {nominee.name.length > 14 ? nominee.name.substring(0, 14) + '...' : nominee.name}
              </div>
              <div style={{ display: 'flex', fontSize: 13, fontFamily: DM_SANS, color: '#94A3B8', marginTop: 6 }}>
                {nominee.handle}
              </div>
              <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, fontFamily: AUTHOR, color: '#FFCC5F', marginTop: 20 }}>
                {nominee.votes}
              </div>
            </div>
          ))}
        </div>

        {/* Branding */}
        {config.showBranding !== false && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 30 }}>
            <div style={{ display: 'flex', fontSize: 18, fontFamily: AUTHOR, color: '#64748B' }}>dlogos.xyz</div>
          </div>
        )}
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}

/**
 * Template 8: Editorial - Magazine-style layout
 */
export function generateOGImage(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): ImageResponse {
  const theme = INFOGRAPHIC_PRESETS.themes[config.theme];
  const maxNominees = Math.min(nominees.length, config.maxNominees || 5);
  const displayNominees = nominees.slice(0, maxNominees);
  const title = config.title || 'Top Nominated Guests';
  const subtitle = config.subtitle || podcast.name;

  const violet = DLD_COLORS.violet;
  const violetDark = DLD_COLORS.violetDark;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          background: `linear-gradient(135deg, ${violetDark} 0%, #12101A 100%)`,
          padding: 0,
        }}
      >
        {/* Left: Title section (35%) */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: '38%',
            padding: '70px 60px',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: violet, textTransform: 'uppercase', letterSpacing: '3px', marginBottom: 20 }}>
              Featured Guests
            </div>
            <div style={{ display: 'flex', fontSize: 52, fontWeight: 600, fontFamily: AUTHOR, color: '#FFFFFF', lineHeight: 1.1, letterSpacing: '-1px' }}>
              {title}
            </div>
            <div style={{ display: 'flex', fontSize: 20, fontFamily: DM_SANS, color: '#9CA3AF', marginTop: 20 }}>
              {subtitle}
            </div>
          </div>

          {config.showStats !== false && (
            <div style={{ display: 'flex', gap: 50 }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', fontSize: 48, fontWeight: 700, fontFamily: AUTHOR, color: '#FFFFFF' }}>{podcast.totalNominees}</div>
                <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: '#9CA3AF' }}>Nominees</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', fontSize: 48, fontWeight: 700, fontFamily: AUTHOR, color: '#FFFFFF' }}>{podcast.totalSignatures}</div>
                <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: '#9CA3AF' }}>Votes</div>
              </div>
            </div>
          )}

          {config.showBranding !== false && (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', fontSize: 28, fontWeight: 600, fontFamily: AUTHOR, color: violet }}>dLogos</div>
              <div style={{ display: 'flex', fontSize: 14, fontFamily: DM_SANS, color: '#9CA3AF' }}>Shape the dialogue</div>
            </div>
          )}
        </div>

        {/* Right: Nominees grid (65%) */}
        <div
          style={{
            display: 'flex',
            flex: 1,
            flexWrap: 'wrap',
            gap: 20,
            padding: '50px 60px',
            alignContent: 'center',
            justifyContent: 'center',
            background: 'rgba(130,107,255,0.05)',
          }}
        >
          {displayNominees.map((nominee) => (
            <div
              key={nominee.handle}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                padding: '32px 28px',
                background: 'rgba(130,107,255,0.08)',
                borderRadius: 20,
                border: '1px solid rgba(130,107,255,0.15)',
                minWidth: 180,
              }}
            >
              <div style={{ display: 'flex', position: 'relative' }}>
                <div style={{ width: 82, height: 82, borderRadius: '50%', background: `linear-gradient(135deg, ${violet} 0%, #5D4FAB 100%)`, padding: 3, display: 'flex' }}>
                  {nominee.imageUrl ? (
                    <img src={nominee.imageUrl} width={76} height={76} style={{ borderRadius: '50%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: 76, height: 76, borderRadius: '50%', background: violetDark, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 600, fontFamily: AUTHOR, color: violet }}>
                      {nominee.name.charAt(0)}
                    </div>
                  )}
                </div>
                <div style={{ position: 'absolute', top: -6, right: -6, width: 28, height: 28, borderRadius: '50%', background: violet, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, fontFamily: DM_SANS, color: '#FFFFFF' }}>
                  {nominee.rank}
                </div>
              </div>
              <div style={{ display: 'flex', fontSize: 16, fontWeight: 600, fontFamily: AUTHOR, color: '#FFFFFF', marginTop: 18 }}>
                {nominee.name.length > 12 ? nominee.name.substring(0, 12) + '...' : nominee.name}
              </div>
              <div style={{ display: 'flex', fontSize: 12, fontFamily: DM_SANS, color: '#9CA3AF', marginTop: 4 }}>
                {nominee.handle}
              </div>
              <div style={{ display: 'flex', fontSize: 32, fontWeight: 700, fontFamily: AUTHOR, color: violet, marginTop: 14 }}>
                {nominee.votes}
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}

/**
 * Main generate function - routes to the appropriate template
 */
export function generateInfographicImage(
  nominees: NomineeData[],
  podcast: PodcastData,
  config: InfographicConfig
): ImageResponse {
  switch (config.template) {
    case 'leaderboard':
      return generateLeaderboardImage(nominees, podcast, config);
    case 'podium':
      return generatePodiumImage(nominees, podcast, config);
    case 'grid':
      return generateGridImage(nominees, podcast, config);
    case 'bento':
      return generateBentoImage(nominees, podcast, config);
    case 'minimal':
      return generateMinimalImage(nominees, podcast, config);
    case 'social-story':
      return generateSocialStoryImage(nominees, podcast, config);
    case 'twitter-card':
      return generateTwitterCardImage(nominees, podcast, config);
    case 'og-image':
      return generateOGImage(nominees, podcast, config);
    default:
      return generateLeaderboardImage(nominees, podcast, config);
  }
}

/**
 * Convert ImageResponse to Buffer for storage
 */
export async function imageResponseToBuffer(response: ImageResponse): Promise<Buffer> {
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}
