# NetworkDiagram Component

A responsive network visualization component that displays a central SpeakerCard (Live variant) with surrounding network connections, social icons, and attendee avatars.

## Features

- **Responsive Design**: Maintains aspect ratio across all screen sizes
- **SVG Background**: Connection lines and network visualization
- **Central Card**: Uses the existing `SpeakerCard` component with "live" variant
- **Network Nodes**: Social media icons and hexagonal attendee avatars positioned at line endpoints
- **Atomic Design**: Reuses existing components (SpeakerCard, Avatar)

## Architecture

The component uses a **layered absolute positioning** approach with reusable components:

```
┌─────────────────────────────────────┐
│  Container (aspect-ratio: 1169/561) │
│                                     │
│  Layer 1: SVG Background (connections)         │
│  Layer 2: SpeakerCard (live variant)           │
│  Layer 3: Network Nodes (icons + Avatar atoms) │
│           - Positioned at line endpoints        │
│           - Centered using transform            │
└─────────────────────────────────────┘
```

### Why This Approach?

1. **Fixed Aspect Ratio**: Everything scales proportionally - SVG viewBox, card position, and node positions all use percentages relative to the container
2. **Reusable Components**: The central card uses existing React components, not embedded in SVG
3. **Interactive**: All elements remain fully interactive (not just SVG paths)
4. **Responsive**: Single container with `aspectRatio` CSS ensures consistent layout

## Usage

```tsx
import { NetworkDiagram } from "@/components/ui/organisms/network-diagram";

function MyPage() {
  return (
    <NetworkDiagram
      speakerName="Slavoj Zizek"
      speakerImage={{
        src: "https://example.com/avatar.jpg",
        alt: "Slavoj Zizek",
        size: { width: 112, height: 112 },
      }}
      podcastName="Armchair Expert"
      podcastImage={{
        src: "https://example.com/podcast.jpg",
        alt: "Armchair Expert Podcast",
        size: { width: 80, height: 80 },
      }}
      metric={{
        value: 3604,
        label: "VOTES",
        icon: "check",
      }}
      badge={{
        label: "LIVE",
        icon: "live",
      }}
      attendees={[
        { id: "1", avatarUrl: "https://example.com/user1.jpg" },
        { id: "2", avatarUrl: "https://example.com/user2.jpg" },
      ]}
    />
  );
}
```

## Props

| Prop | Type | Required | Description |
|------|------|----------|-------------|
| `speakerName` | `string` | ✅ | Name of the speaker/person |
| `speakerImage` | `CardImage` | ✅ | Speaker avatar image config (src, alt, size) |
| `podcastName` | `string` | ✅ | Name of the podcast/show |
| `podcastImage` | `CardImage` | ✅ | Podcast image config (src, alt, size) |
| `metric` | `CardMetric` | ❌ | Metric to display (value, label, icon, formatter) |
| `badge` | `CardBadge` | ❌ | Badge/status indicator (label, icon, variant) |
| `attendees` | `Array<{id, avatarUrl}>` | ❌ | Additional attendee avatars to display |
| `className` | `string` | ❌ | Additional CSS classes for container |

## Components

### NetworkDiagram
Main container component that orchestrates all layers.

### SpeakerCard (Live Variant)
Reuses the existing `SpeakerCard` component with "live" variant displaying:
- Primary speaker with circular avatar with golden gradient ring
- Speaker name and podcast title
- Optional metric (votes, comments, etc.)
- Optional badge (LIVE, TRENDING, etc.)
- Secondary podcast image

### NetworkNodes
Renders:
- Social media icons (Discord, TikTok, Telegram, X, Reddit)
- Attendee avatars using the atomic `Avatar` component with hexagon variant
- All nodes are positioned at exact SVG connection line endpoints
- Centered using `transform: translate(-50%, -50%)` for perfect alignment

## Responsive Behavior

The component uses percentage-based positioning with a fixed aspect ratio:

```css
/* Container maintains 1169:561 aspect ratio */
aspect-ratio: 1169/561

/* All child elements use percentages */
left: 32.3%  /* 378/1169 */
top: 17.3%   /* 97/561 */
width: 37.6% /* 440/1169 */
```

### Node Positioning Algorithm

Network nodes (icons and avatars) are positioned at exact SVG connection line endpoints:

```typescript
// SVG viewBox: 0 0 1169 561
// Convert SVG coordinates to percentages
const position = {
  top: `${(yCoordinate / 561) * 100}%`,
  left: `${(xCoordinate / 1169) * 100}%`
};

// Center elements on endpoints using transform
style={{
  ...position,
  transform: "translate(-50%, -50%)"
}}
```

This ensures:
- ✅ Everything scales together
- ✅ No misalignment on different screen sizes
- ✅ SVG connections stay attached to elements
- ✅ Nodes are perfectly centered on connection endpoints

## Customization

### Adding More Social Icons

Edit the `socialIcons` array in `NetworkNodes`:

```tsx
const socialIcons = [
  { icon: "discord", position: { top: "9%", left: "13%" } },
  { icon: "linkedin", position: { top: "30%", right: "5%" } },
  // Add more...
];
```

### Adjusting Attendee Positions

Edit the `attendeePositions` array:

```tsx
const attendeePositions = [
  { top: "3%", left: "43%" },
  { top: "50%", left: "1%" },
  // Add more positions...
];
```

### Customizing Card Appearance

The central card uses the existing `SpeakerCard` component, which can be customized through:
- Different variants (hero, standard, simple, trending, live)
- Badge configuration (label, icon, variant)
- Metric configuration (value, label, icon, formatter)
- Refer to `SpeakerCard` documentation for detailed customization options

## Performance

- ✅ Reuses existing components (SpeakerCard, Avatar) - no code duplication
- ✅ Uses Next.js `Image` component for optimized images (via Avatar)
- ✅ SVG connections are lightweight (no images in paths)
- ✅ Percentage-based positioning (no expensive calculations)
- ✅ `pointer-events-none` on SVG layer (better interaction)
- ✅ Component memoization opportunities (SpeakerCard is self-contained)

## Future Enhancements

- [ ] Animated connection lines (pulsing or flowing effect)
- [ ] Real social media icons (replace placeholder circles with Icon component)
- [ ] Interactive hover states on nodes (show names/info)
- [ ] Dynamic connection line generation (based on active nodes)
- [ ] Mobile-specific layout adjustments (different aspect ratio)
- [ ] Support for different SpeakerCard variants (not just "live")

