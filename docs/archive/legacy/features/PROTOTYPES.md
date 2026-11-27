# Prototypes System Documentation

## Overview

The dLogos Prototypes system provides a structured environment for developing, testing, and showcasing experimental features before full implementation. This system allows the team to gather user feedback, validate concepts, and iterate on new functionality in a controlled manner.

## Purpose and Goals

### Primary Objectives
- **Rapid Experimentation**: Test new ideas quickly without full production commitment
- **User Feedback Collection**: Gather real user insights on experimental features
- **Risk Mitigation**: Validate concepts before investing in full development
- **Innovation Showcase**: Demonstrate upcoming features to stakeholders
- **Development Learning**: Explore new technologies and patterns

### Target Audience
- **Internal Teams**: Developers, designers, and product managers
- **Beta Users**: Early adopters willing to test experimental features
- **Stakeholders**: Investors and partners interested in upcoming features
- **Community**: Active users who want to influence product direction

## File Structure and Organization

### Directory Layout

```
pages/prototypes/
├── index.tsx                    # Main prototypes listing page
├── podcast_nomination.tsx       # Podcast guest nomination prototype
└── [future-prototype].tsx      # Additional prototypes as needed

docs/features/
└── PROTOTYPES.md               # This documentation file

components/
├── prototypes/                 # Shared prototype components (if needed)
│   ├── PrototypeLayout.tsx    # Common layout for prototypes
│   └── PrototypeHeader.tsx    # Standardized header component
└── [existing components]      # Reuse existing UI components
```

### File Naming Conventions

- **Main Index**: `pages/prototypes/index.tsx` - Always the main landing page
- **Individual Prototypes**: `pages/prototypes/[prototype-name].tsx` - Use kebab-case naming
- **Component Files**: Follow existing project conventions for component naming
- **Documentation**: Include inline documentation and README files where appropriate

## Current Prototypes

### 1. Organizations Discovery (`organizations`)

**Status**: Active  
**Route**: `/prototypes/organizations`  
**Description**: A clean, minimal interface for discovering and supporting organizations making a difference. Browse organizations by category, explore active campaigns, track impact metrics, and follow causes you care about.

**Features**:
- Organization directory with search and category filtering
- Organization cards with logo, stats (followers, campaigns, impact)
- Featured campaigns showcase with progress tracking
- Category-based filtering (Human Rights, Environment, Healthcare, etc.)
- Follow/unfollow functionality
- Organization stats overview (total orgs, followers, campaigns, impact)
- Campaign progress bars showing supporter counts
- Responsive grid layouts for organization cards
- Clean, modern design following fan-home-dashboard style
- Detail page for individual organizations with complete profiles

**Mock Organizations**:
- Amnesty International (Human Rights)
- Greenpeace (Environment)
- Doctors Without Borders (Healthcare)
- Patagonia (Sustainability)
- TOMS (Social Enterprise)
- Center for Humane Technology (Technology Ethics)

**Mock Data Location**: `data/mockOrganizations.ts`

**Technologies Used**:
- React with TypeScript
- Atomic Design components (Text, Avatar, Tag, Link, Grid)
- Shadcn UI components (Card, Badge, Button, Input)
- Lucide icons
- Next.js routing for detail pages

**Related Pages**:
- Organization Detail Page (`/prototypes/organization-detail`)

**Last Updated**: 2025-11-06

---

### 2. Organization Detail Page (`organization-detail`)

**Status**: Active  
**Route**: `/prototypes/organization-detail?slug=[org-slug]`  
**Description**: Comprehensive organization profile page showing complete information, active campaigns, impact metrics, recent activity, and related organizations.

**Features**:
- Large organization header with logo, name, tagline, and description
- Follow/unfollow and share functionality
- Organization stats (followers, active campaigns, total impact)
- Impact metrics cards (petitions supported, total raised, communities reached)
- Active campaigns section with progress tracking
- About section with detailed mission statement
- Recent activity feed showing supporter actions
- Similar organizations recommendations
- Quick action buttons (Start Campaign, Join Community, Share)
- Category tags and founding year display
- External website link
- Responsive layout with sidebar for activity and actions

**Organization Data Structure**:
- Name, slug, logo, category
- Tagline and detailed description
- Mission statement
- Statistics (followers, campaigns, impact metrics)
- Recent campaigns with progress
- Founded year and website URL

**Technologies Used**:
- React with TypeScript
- Next.js router for query parameters
- Atomic Design components
- Shadcn UI components
- Lucide icons for actions
- Grid layout with responsive sidebar

**Last Updated**: 2025-11-06

---

### 3. Market Network Vision (`market-network`)

**Status**: Active  
**Description**: A comprehensive market network prototype showcasing the future vision of dLogos as a multi-entity platform connecting podcasts, speakers, organizations, topics, and discussions. This prototype demonstrates how dLogos can evolve into a full-featured marketplace for conversations and dialogue.

**Link**: [https://dlogos-market-network.vercel.app/](https://dlogos-market-network.vercel.app/)

**Features**:
- Multi-entity navigation (Podcasts, Speakers, Organizations, Topics, Pledges)
- Comprehensive favorites system across all entity types
- Trending conversations with engagement metrics
- Recent nominations with live updates and vote counts
- User dashboard with personalized recommendations
- Activity feed showing real-time platform engagement
- Podcast and speaker management interfaces
- Organization support and pledge tracking
- Social voting and commenting system
- Topic-based conversation discovery
- Matching pledges with multipliers
- Rich profile cards with vote counts and raised amounts

**Technologies Used**:
- React with TypeScript
- Next.js for full-stack application
- Tailwind CSS with advanced gradients and animations
- Real-time data updates
- Responsive design across all devices
- Mock data demonstrating market network mechanics
- Comprehensive navigation and routing

**Last Updated**: 2025-10-07

### 4. Nomination Builder (`nomination-builder.tsx`)

**Status**: Active  
**Description**: An interactive, large-scale visual nomination experience inspired by the Recent Nominations component design. Match dream guests with perfect podcasts through a fun, flexible interface that allows choosing speaker or podcast first.

**Features**:
- Large visual connection display (speaker on left, podcast on right)
- Flexible nomination flow - choose speaker OR podcast first
- Golden glow effect for speakers (like Recent Nominations)
- Purple/blue glow effect for podcasts
- Animated connection arrow that bounces when both are selected
- Progress indicator showing nomination steps
- Search functionality for both speakers and podcasts
- "Surprise Me" random selection buttons
- Mock data for realistic demonstration
- Success animation on submission
- Fun stats display showing engagement metrics
- Responsive grid layouts for selection lists

**Technologies Used**:
- React with TypeScript
- Next.js routing
- Tailwind CSS with gradient animations
- Lucide React icons
- Shadcn/ui components (Avatar, Badge, Input, Textarea, Button)
- Mock data: 12 diverse speakers (Obama, Gates, Beyoncé, LeBron, etc.) using images from `/public/faces/`
- Mock data: 12 popular podcasts using images from `/public/podcasts/`
- Feature flag integration for production control
- Native img tags for local image rendering

**Last Updated**: 2025-10-03

### 5. Podcast App Command Center (`podcast-app.tsx`)

**Status**: Active  
**Description**: A full-featured app-like interface for podcast management with sidebar favorites, command center controls, and comprehensive analytics dashboard.

**Features**:
- Collapsible sidebar with favorite podcasts
- Real-time dashboard with engagement metrics
- Multi-tab interface (Overview, Nominations, Analytics)
- Quick actions command center
- Responsive grid and list views
- Live notifications panel
- Mock analytics and trending data
- App-like navigation and user experience

**Technologies Used**:
- React with TypeScript
- Next.js routing
- Tailwind CSS for advanced styling
- Lucide React icons
- Shadcn/ui components (Tabs, Cards, Progress, etc.)
- Mock data for realistic demonstration
- Feature flag integration for production control

**Last Updated**: 2025-01-16

### 6. Podcast Guest Nomination (`podcast_nomination.tsx`)

**Status**: Active  
**Description**: A crowdsourcing platform for nominating podcast guests with voting, sharing, and engagement features.

**Features**:
- Guest nomination with rich profiles
- Community voting system
- Social sharing capabilities
- Real-time engagement metrics
- Responsive design for all devices

**Technologies Used**:
- React with TypeScript
- Next.js routing
- Tailwind CSS for styling
- Lucide React icons
- Mock data for demonstration

**Last Updated**: 2024-01-15

### 7. Zeitgeist Topics (`zeitgeist-topics.tsx`)

**Status**: Active  
**Description**: A comprehensive topic discovery and engagement platform where fans can explore trending conversation topics, vote on which podcasts/speakers should discuss them, and see which shows are already covering these subjects. The interface combines clean, minimal design with powerful engagement features to help shape the future of podcast conversations.

**Features**:

*Topics Listing Page*:
- Clean, card-based topic grid with responsive layouts (1-3 columns)
- Genre/category filtering with pill-style navigation
- Each topic card displays:
  - Topic name and description
  - Coverage statistics (podcasts already discussing)
  - Recommendation count (podcasts that should discuss)
  - Preview of top podcasts covering the topic (avatar stack)
  - Genre tags with badge styling
  - Fan engagement count
  - Vote button with real-time counts
  - Quick explore button
- "Suggest New Topic" CTA with gradient background
- Stats dashboard showing:
  - Number of podcasts covering the topic
  - Number of recommended podcasts
  - Fan interest metrics

*Topic Detail Page*:
- Comprehensive multi-tab interface with sections:
  - **Overview**: Topic impact dashboard, recent coverage, recommendations
  - **Coverage**: Full list of podcasts already discussing the topic
  - **Recommendations**: Podcasts that should cover the topic (voting enabled)
  - **Speakers**: Top speakers relevant to the topic
- Large hero section with:
  - Topic name and trending indicator
  - Full description
  - Genre tags
  - Coverage and recommendation stats
  - Interested fans count
- Sidebar action panel:
  - Vote button with live count
  - Pledge support button
  - Share topic button
  - Interested fans avatar group
- Interactive podcast cards showing:
  - Podcast artwork and details
  - Vote/suggest functionality
  - View podcast link
  - Pledge support option
- Speaker cards with:
  - Avatar and bio
  - Genre expertise tags
  - View profile and vote actions
- "Why this fits" rationale for recommendations

*Engagement Features*:
- **Voting System**: 
  - Vote on topics to show interest
  - Vote to suggest topics to specific podcasts
  - Real-time vote counts with animations
  - Share vote actions to social media
- **Comments**: Discussion threads on topics (planned)
- **Sharing**: Share topics to amplify visibility
- **Pledge Support**: Financial backing to incentivize coverage
- **Notifications**: Get notified when topics are covered

*Discovery & Navigation*:
- Trending topics section on homepage
- Genre-based topic filtering
- Search functionality (planned)
- Related topics suggestions
- Topic-to-podcast matching algorithm
- Speaker-to-topic relevance scoring

*Visual Design*:
- Clean, minimal aesthetic matching the screenshot
- Dark theme with subtle gradients
- Card-based layouts with hover effects
- Gold accent colors for primary actions
- Purple gradients for secondary elements
- Smooth transitions and animations
- Responsive design for all screen sizes

**Technologies Used**:
- React with TypeScript
- Next.js routing and server-side rendering
- Tailwind CSS with custom theme (gold/purple palette)
- Lucide React icons (Hash, Mic, Lightbulb, Users, TrendingUp, etc.)
- Shadcn/ui components (Card, Badge, Button, Avatar, AvatarGroup, VoteButton)
- Mock data for realistic demonstration:
  - 12+ diverse topics across multiple genres
  - Topic-to-podcast relationship mapping
  - Topic-to-speaker expertise matching
  - Engagement metrics (votes, comments, fans)
- State management with Zustand (useStore)
- Feature flag integration for production control
- Real-time engagement metric updates

**User Journey**:
1. **Discovery**: Browse trending topics on homepage or topics page
2. **Exploration**: Filter by genre, view topic cards with stats
3. **Deep Dive**: Click topic to see detail page with full context
4. **Engagement**: Vote on topic, pledge support, or comment
5. **Influence**: Vote to suggest topic to specific podcasts/speakers
6. **Track**: See which shows are covering topics of interest
7. **Share**: Amplify topics by sharing to social networks

**Data Model** (Mock Data Structure):
```typescript
interface Topic {
  id: string;
  name: string;
  description: string;
  genreTags: string[];
  podcastsCovered: string[];      // IDs of podcasts already discussing
  recommendedPodcasts: string[];  // IDs of podcasts that should discuss
  topFans: string[];              // User IDs of interested fans
}
```

**Future Enhancements**:
- User-submitted topics with moderation
- Topic trending algorithm based on velocity
- Email notifications when topics are covered
- Topic-specific discussion boards
- Topic suggestion notifications to podcast hosts
- AI-powered topic-to-podcast matching
- Topic category taxonomy
- Topic merge/consolidation tools
- Analytics dashboard for topic performance
- Integration with RSS feed system for automatic coverage detection

**Success Metrics**:
- User engagement with voting system
- Topic suggestion conversion rate (suggested → actually covered)
- Pledge amounts tied to topics
- User retention on topic pages
- Share rate of topic pages
- Comment activity on topics
- Podcast host engagement with suggestions

**Last Updated**: 2025-10-10

### 8. Fan Home Dashboard (`fan-home-dashboard.tsx`)

**Status**: Active  
**Description**: A world-class personalized home page for fans featuring comprehensive activity tracking, nominee management, trending content discovery, and personalized recommendations. This prototype demonstrates the complete fan engagement experience with stats, feeds, and discovery features all in one cohesive dashboard.

**Features**:

*Welcome Section*:
- Personalized greeting with time-of-day awareness
- Profile avatar display
- Following stats badges (Speakers Following, Podcasts Following)
- Quick access to user profile settings

*Activity Stats Dashboard*:
- Active Nominees count with icon
- Shaped Dialogues count
- Total Votes cast
- Pledged amount (USDC)
- Questions submitted count
- Hover-enabled stat cards with gradient borders

*My Active Nominees*:
- Visual nominee cards with speaker image and podcast info
- Pledge amount display
- Comment count tracking
- "New pledge today" notifications
- Quick action buttons for each nominee
- Grid layout (2 columns on desktop)

*Trending Nominees Section*:
- Dynamic filtering tabs:
  - All nominees
  - Most Votes
  - Most Pledged
  - Most Comments
- Carousel display with responsive breakpoints
- Speaker cards with vote counts and metrics
- Pagination dots
- "See All" link to full nominees list

*Popular Questions*:
- Question card layout with full text display
- Tag system (AI, FUTURE, etc.)
- Fan comment counts with badges
- Hover effects on cards
- Direct links to question details
- "See All" exploration link

*Personalized Recommendations*:
- "Speakers you might like" carousel
- "Podcasts you might like" carousel
- Algorithm-based suggestions (mock)
- Card-based layouts with consistent styling
- Multi-breakpoint responsive carousels
- Exploration links for each section

*Left Sidebar - Your Favorites* (Desktop only):
- Favorite categories with custom icons
- Category counts with badges
- Quick navigation to filtered views
- Collapsible sections
- "View All" link

*Right Sidebar - Recent Activity* (Desktop only):
- Real-time activity feed
- User avatars for each activity
- Activity types: pledges, votes, comments
- Timestamp display
- Target links (speakers/nominees)
- Scrollable feed with "View All Activity" link

**Technologies Used**:
- React with TypeScript
- Next.js routing
- Tailwind CSS with dLogos design system
- Grid layout with responsive breakpoints
- Carousel component with dots navigation
- Avatar, Badge, Card, Tag components from UI library
- SpeakerCard and PodcasterCard organisms
- Mock data for realistic demonstration
- Feature flag ready for production control

**User Journey**:
1. **Landing**: Personalized greeting with follow stats
2. **Overview**: Quick stats snapshot of all activity
3. **Active Management**: View and manage active nominees
4. **Discovery**: Browse trending nominees with filtering
5. **Engagement**: Explore popular questions from community
6. **Recommendations**: Discover new speakers and podcasts
7. **Activity Tracking**: Monitor recent platform activity
8. **Favorites**: Quick access to favorite categories

**Design Patterns**:
- Clean minimal color scheme matching TopNavbar/LeftSidebar
- Light background: gray-50/dark:bg-[#090909]
- White cards: bg-white/dark:bg-[#090909]
- Borders: border-gray-200/dark:border-[#252525]
- Text colors: gray-900/gray-700/gray-500 with dark mode variants
- Purple accents for CTAs and interactive elements (purple-600)
- Gold accents removed in favor of purple theme
- Consistent spacing: 8px gap for grids
- Card hover effects with purple border transitions
- Responsive layouts: 2 cols mobile → 12 cols desktop
- Left sidebar: 2 cols, Main: 7 cols, Right sidebar: 3 cols
- Carousel dots navigation
- Badge system with gray backgrounds
- Avatar groups for social proof

**Mock Data Structure**:
- User profile with following counts
- 5 activity stat metrics
- 2 active nominee cards
- 6+ trending nominees
- 3 popular questions with tags
- 6+ recommended speakers
- 4+ recommended podcasts
- 6 favorite categories with counts
- 4 recent activity items

**Interaction Patterns**:
- Tab switching for filtered views (trending nominees)
- Carousel navigation with dots
- Card hover states with border animations
- Link interactions with underline effects
- Badge hover states
- Responsive sidebar visibility (desktop only)
- Smooth scroll to sections
- "See All" / "Explore" expansion links

**Success Metrics** (for evaluation):
- User engagement with active nominees section
- Filter usage on trending nominees
- Click-through rate on recommendations
- Time spent on different sections
- Sidebar interaction rates (favorites, activity)
- Question exploration rate
- Return visit frequency
- Average session duration

**Responsive Behavior**:
- Mobile (< 768px): Single column, no sidebars
- Tablet (768px - 1024px): 2-3 column grid, no sidebars
- Desktop (1024px - 1280px): Left sidebar visible
- Large Desktop (> 1280px): Both sidebars visible

**Last Updated**: 2025-11-06

### 9. Speaker Profile Page (`speaker-profile.tsx`)

**Status**: Active  
**Description**: An interactive speaker profile page demonstrating how users can discover, engage with, and support speakers through voting, pledging, and nominations. This prototype showcases the complete user experience for speaker pages with comprehensive engagement features.

**Features**:
- Hero section with circular speaker image, bio, and primary actions (Vote, Pledge, Share)
- Stats dashboard displaying active nominations, total votes, pledges received, and fan count
- Recent activity feed with filtering by type (votes, pledges, nominations, updates)
- Nominations leaderboard with in-place voting and search functionality
- Topic distribution visualization with drill-down to specific talks/episodes
- Top fans showcase with tabs for "By Pledges" and "By Votes"
- Similar speaker recommendations with overlap scores
- Responsive design with full dark mode support
- Social proof elements throughout (recent voters, activity timeline)
- Interactive features with optimistic UI updates

**Mock Data Structure**:
- Speaker profile with bio, role, topics, and statistics
- 10 recent activity items across different event types
- 5 podcast nominations with voting data and recent voters
- Top 5 fans by pledges and by votes with tier badges
- 5 topic areas with engagement metrics and related content
- 4 similar speakers with overlap scores and topic tags

**Technologies Used**:
- React with TypeScript
- Next.js routing
- Tailwind CSS with gradient animations
- Lucide React icons
- Shadcn/ui components (Avatar, Badge, Button, Card, Table, Tabs, Tooltip, Progress)
- Tag component from atomic design system
- Mock data for realistic demonstration
- Feature flag integration for production control

**User Journey**:
1. **Discovery**: Land on speaker profile from nomination or search
2. **Overview**: Quickly understand speaker's expertise via hero and stats
3. **Engagement**: View recent community activity and momentum
4. **Action**: Vote on podcast nominations directly from leaderboard
5. **Deep Dive**: Explore topic distribution and drill into specific talks
6. **Community**: See top supporters and social proof
7. **Related**: Discover similar speakers with overlap scores

**Design Patterns**:
- Circular avatars for personal brand emphasis (240px desktop, 120px mobile)
- Purple accent color (#8b5cf6) for primary actions
- Card-based layout with consistent shadows and hover effects
- Tooltip-enhanced stats with contextual information
- Tag-based topic visualization with horizontal progress bars
- Avatar groups for recent voters and community representation
- Tier badges for fan recognition (Diamond, Platinum, Gold, Silver)

**Interaction Patterns**:
- Click stats to scroll to relevant section (e.g., nominations)
- In-place voting with optimistic updates
- Expandable bio with "Read more" toggle
- Topic drill-down with collapsible content
- Activity filtering with visual feedback
- Search and sort functionality for nominations

**Success Metrics** (for evaluation):
- User engagement with voting functionality
- Time spent on different sections
- Click-through rate on primary actions
- Scroll depth and section views
- Interaction with topic drill-downs
- Navigation to similar speakers

**Last Updated**: 2025-11-04

### 10. Podcast Detail Page (`podcast-detail.tsx`)

**Status**: Active  
**Description**: A comprehensive podcast creator and fan dashboard demonstrating all key features for podcast management, audience engagement, and community building. Shows how creators can track performance, engage with fans, manage nominations, and grow their audience.

**Features**:

*Epic 1: Podcast Overview*
- Podcast cover, title, host, category display
- Key stats: Followers, Total Plays, Total Episodes
- Edit Profile and Share buttons
- Responsive layout

*Epic 2: Top Episodes*
- Episode performance cards (cover, title, metrics)
- Sortable by Plays, Likes, Engagement
- Episode duration and publish date
- Click to view analytics

*Epic 3: Top Nominees Leaderboard*
- Podium-style top 3 (gold, silver, bronze)
- Nominee stats and engagement metrics
- Expandable full leaderboard view
- Hover details with tooltips

*Epic 4: Audience Insights*
- Demographics visualization (gender, age, location)
- Listener growth trends chart
- Geographic distribution

*Epic 5: Topics & Questions*
- Fan question submission form
- Topic voting system
- Creator response options
- Filter by top voted / recent

*Epic 6: Featured Fans*
- Rotating carousel showcase
- Fan engagement badges (Top Commenter, Super Listener)
- Auto-rotate with manual controls
- Profile previews

*Epic 7: Platform Integrations*
- Connected sources display (Spotify, Apple, YouTube, X, Instagram)
- Add new source functionality
- Platform metrics aggregation

*Epic 9: Engagement Metrics*
- Detailed retention and engagement rates
- Episode-by-episode analysis
- Interaction heatmaps

*Epic 10: Collaborations*
- Frequent guests/collaborators list
- Contribution metrics
- Episode appearance tracking

*Epic 12: Related Content*
- Similar podcast recommendations
- Audience overlap indicators
- Discovery features

**Technologies Used**:
- React with TypeScript
- Next.js routing
- Tailwind CSS
- Lucide React icons
- Shadcn/ui components (Tabs, Card, Avatar, Badge, Button, Carousel, Table, Progress, Tooltip)
- Mock data for all sections
- Feature flag integration

**Last Updated**: 2025-11-04

### 11. Dialogue Shaper (`dialogue-shaper.tsx`)

**Status**: Active  
**Description**: A comprehensive 5-step interactive wizard that guides users through the complete journey of shaping a podcast dialogue. From voting on dream guest-podcast pairings to pledging support, championing the conversation on social media, and celebrating the completed action. This prototype demonstrates the full user engagement funnel for crowdsourced podcast episodes.

**Features**:

*Step 1: Vote*
- Two-column layout for guest and podcast selection
- Search functionality for both guests and podcasts
- Grid display with images, vote counts, and selection states
- "Surprise Me" random selection button
- Visual feedback with purple ring for selected items
- Success modal showing the voted pairing
- Requires both guest and podcast selection to proceed

*Step 2: Ask*
- Top questions from fans section with boost functionality
- Question cards displaying user, pledge amount, and vote count
- Expandable "Ask a new question" form
- Expandable "Why do you want to see this dialogue?" section
- Dual-column layout with questions list and reason textarea
- Continue button to proceed to pledge step

*Step 3: Pledge*
- Large pledge amount input with currency selector (USD, EUR, GBP)
- Beneficiary search and selection interface
- Customizable fund distribution with percentage allocations
- Multiple recipient chips showing split distribution
- Platform fee display (5% dLogos fees)
- Timing options: "Send Now" vs "When Episode is uploaded"
- Percentage distribution inputs for each timing option
- Recent pledges sidebar showing community activity
- Payment method modal with multiple options:
  - Credit/Debit Card
  - PayPal
  - Crypto wallets (MetaMask, Uniswap, Phantom, Coinbase Wallet)
- "Keep in the Loop" email signup modal

*Step 4: Champion (Share)*
- Customizable social sharing interface
- Checkbox grid for selecting shared details:
  - Nominees (guest + podcast pairing)
  - Total nominees for the podcast
  - Personal voter number
  - Total votes for the guest
  - Pledge amount
  - Total pledged for the guest
  - Personal question
  - Total questions
  - Personal comment
  - Total comments
- Platform selector (X/Twitter, Facebook, LinkedIn)
- Sharing style selector (Thoughtful, Excited, Professional)
- Live preview of generated post
- Download and copy functionality
- Share or Skip options to proceed to final step

*Step 5: Congratulations (Final)*
- Celebration screen confirming successful dialogue shaping
- Visual display showing the selected guest-podcast pairing
- Large avatars with connecting arrow showing the dialogue match
- "Shape a New Dialogue" button to restart the flow
- "Go to Your Dashboard" link for navigation
- Right sidebar with recommended dialogues:
  - "That might be interesting for you" section
  - 3 recommendation cards showing other active dialogues
  - Each card displays guest name, podcast name, vote counts, and pledge amounts
  - Quick "Vote Now" buttons for easy engagement
  - "See All" link to explore more dialogues
- Clean, centered layout focusing on celebration and next actions

**User Journey**:
1. **Vote**: Select dream guest and perfect podcast pairing
2. **Ask**: Browse top questions, boost existing ones, or submit new questions and explain why the dialogue matters
3. **Pledge**: Configure financial support with customizable distribution and timing
4. **Champion**: Share participation on social media with customizable details
5. **Congratulations**: Celebrate the completed action and discover related dialogues

**Design Patterns**:
- Progress indicator with numbered steps and checkmarks
- Full-width wizard interface with step navigation
- Restart button always available in header
- Card-based layouts throughout
- Purple accent color (#8b5cf6) for primary actions
- Black buttons for final actions (Pledge, Share)
- Modal overlays for success states and payment flows
- Grid layouts for selection interfaces
- Responsive design with desktop-first approach

**Technologies Used**:
- React with TypeScript
- Next.js page routing
- Tailwind CSS for styling
- Shadcn/ui components (Dialog, Card, Button, Input, Textarea, RadioGroup, Checkbox, Select, Badge, Avatar)
- Lucide React icons (Search, Check, ArrowRight, RotateCcw, Plus, Share2, Download, Copy)
- Next.js Image component for optimized images
- Mock data from `/data/mockDialogueShaperData.ts`
- Real images from `/public/faces/` and `/public/podcasts/`

**Mock Data Structure**:
- 8 mock guests with real images, roles, bios, votes, and X handles
- 8 mock podcasts with real cover images, descriptions, and votes
- 3 mock questions with users, amounts, and vote counts
- 3 mock recent pledges showing community activity
- 4 mock beneficiaries for pledge distribution

**Interaction Patterns**:
- Step-by-step progression with validation
- Modal success confirmations
- Search and filter for large datasets
- Radio button groups for exclusive choices
- Checkbox selections for multiple options
- Live preview updates based on user selections
- Optimistic UI updates for better UX
- Disabled states for incomplete selections

**Success Metrics** (for evaluation):
- Step completion rates (funnel analysis)
- Average pledge amounts
- Question submission rates
- Social sharing conversion
- Time spent on each step
- Payment method preferences
- Beneficiary selection patterns
- Share detail preferences

**Key Innovations**:
- Complete user engagement funnel in one flow
- Flexible fund distribution with timing options
- Integration of financial pledging with social engagement
- Live social share preview generation
- Multi-modal payment options including crypto wallets
- Community activity visualization (recent pledges sidebar)
- Question boosting mechanism for community prioritization

**Last Updated**: 2025-11-05

---

### 12. Explore Nominations (`explore-nominations.tsx`)

**Status**: Active  
**Route**: `/prototypes/explore-nominations`  
**Description**: A comprehensive nomination discovery interface that allows users to explore, search, and filter all nominations across the entire platform. Features real-time stats, integrated search with filters, custom nomination cards with topics and actions, infinite scroll pagination, and a "Surprise Me" feature for discovering random nominations.

**Features**:

*Overall Platform Stats*
- Total Nominations counter with trend percentage
- Active Podcasts count with growth indicator
- Total Votes across all nominations
- Total Pledged Amount aggregation
- Each stat card displays trending data with percentage changes
- Clean, consistent card design with hover effects

*Integrated Search and Filters*
- Single unified card containing search bar and all filters
- Full-text search across speaker names, podcasts, and topics
- Sort dropdown (Most Voted, Most Pledged, Recently Active, Newest)
- Real-time search results as user types
- Search icon with clean input styling
- Seamless visual integration between search and filter pills

*Advanced Filtering System*
- **Topics Filter**: Technology, Politics, Business, Science, Comedy, Health, Economics
- **Status Filter**: New, Trending, Near Goal, Confirmed
- **Zeitgeist Heat Filter**: Visual fire emoji indicators (🔥 to 🔥🔥🔥🔥🔥)
- Filter tabs with active state styling (purple background when selected)
- "Reset All" button to clear all active filters
- Persistent filter state during scroll
- "Surprise Me" button integrated at bottom of filter card with gradient styling

*Custom Nomination Cards*
- **New NominationCard component** (`components/nomination/NominationCard.tsx`)
- Speaker image with golden gradient ring
- Podcast image with double-arrow separator
- Speaker name and X handle
- Up to 3 topics displayed as tags (with "+N more" indicator)
- Engagement metrics: votes, pledges, comments with icons
- **Vote button** with heart icon (changes to "Voted" when clicked)
- **Pledge button** with dollar icon and purple accent
- Status badge in top-right corner (New, Trending, Near Goal, Confirmed)
- Hover effects and smooth transitions
- Click handler for full card navigation
- Separate action handlers for vote and pledge buttons

*Results Display*
- Grid layout: 1 column (mobile) → 2 (tablet) → 3 (desktop) → 4 (xl screens)
- Results counter showing "X of Y nominations"
- Custom NominationCard for each result
- Formatted vote counts and pledge amounts (K abbreviation)
- Color-coded status badges with dark mode support

*Infinite Scroll Pagination*
- Initial load: 12 nominations
- Auto-loads more nominations when scrolling near bottom (500px threshold)
- Loading spinner with "Loading more nominations..." message
- "End of results" indicator when all filtered nominations shown
- "Back to Top" button at the end of results
- Smooth scroll animations
- Performance optimization with scroll throttling

*Empty States*
- Large search icon (🔍) when no results found
- Helpful message: "No nominations found"
- Suggestion to adjust filters or search
- "Reset Filters" button for easy recovery

**User Journey**:
1. **Landing**: View overall platform stats and recent nominations
2. **Filter**: Apply topic, status, and zeitgeist filters to narrow results
3. **Search**: Type keywords to find specific speakers or podcasts
4. **Browse**: Scroll through paginated results with infinite scroll
5. **Surprise**: Click "Surprise Me" for random nomination discovery
6. **Engage**: Click nomination cards to view details and take action

**Design Patterns**:
- Full-width contained grid layout (Grid component)
- Card-based filter section with organized filter groups
- Purple accent color (#8b5cf6) for active states and CTAs
- Gradient button for "Surprise Me" (purple to pink)
- Dark mode support throughout all components
- Consistent spacing and typography using design tokens
- Badge components for status indicators
- Hover states on all interactive elements

**Technologies Used**:
- React with TypeScript
- Next.js page routing
- Tailwind CSS for styling
- Atomic Design components (Text, Grid, Tag, Link)
- Shadcn/ui components (Card, Badge)
- **Custom NominationCard component** with vote/pledge actions
- Next.js Image for optimized images
- Icon atoms (search, filter, heart, dollar, message, doubleRightArrow)
- Mock data from `/data/mockSpeakers.ts`
- Real images from `/public/faces/` and `/public/podcasts/`
- useState and useEffect hooks for state management
- useCallback for performance optimization
- Native select element for sort dropdown

**Mock Data Structure**:
- Extended mockSpeakers data with additional fields:
  - `nominationId`: Unique identifier for each nomination
  - `podcast`: Associated podcast name
  - `podcastImage`: Podcast cover image URL
  - `status`: Current nomination status (trending, new, near-goal, confirmed)
  - `category`: Topic category for filtering
  - `zeitgeist`: Heat level (1-5 fire emojis)
  - `topics`: Array of 3 topic strings per nomination
  - `voteCount`: Number of votes (100-5000 range)
  - `pledgeAmount`: Pledge amount in dollars (500-50000 range)
  - `commentCount`: Number of comments (5-200 range)
  - `hasVoted`: Boolean indicating if user has voted (30% probability)
- Dynamic data generation from existing speaker data
- Realistic engagement metrics with random variation
- 7 different topic sets (Technology/AI, Politics/Policy, Business, Science, etc.)

**Interaction Patterns**:
- Real-time search with instant filtering
- Sort dropdown for result ordering
- Multiple filter selections with AND logic
- Scroll-triggered pagination with loading states
- Click-to-filter with visual active states
- Random selection with smooth scroll to results
- Filter reset functionality
- Responsive grid that adapts to screen size
- Hover effects on cards for discoverability
- **Inline voting** directly from card without navigation
- **Inline pledging** directly from card
- Card click for navigation to full details
- Event propagation handling for nested actions

**Performance Optimizations**:
- useCallback for filter function memoization
- Scroll event throttling (500ms delay)
- Lazy loading of nomination cards
- Efficient re-render with React key props
- Conditional rendering for empty states
- Loading state to prevent duplicate requests

**Success Metrics** (for evaluation):
- Search usage rate
- Filter combination patterns
- Scroll depth and pagination engagement
- "Surprise Me" click-through rate
- Time spent browsing nominations
- Click-through rate to nomination details
- Filter save/reuse patterns (when implemented)

**Key Innovations**:
- **Integrated search and filter UI** - Single card containing all discovery tools
- **Custom NominationCard component** - Purpose-built card with actions
- **Inline engagement actions** - Vote and pledge without leaving the page
- **Topic display on cards** - See what each nomination is about at a glance
- **Visual status indicators** - Color-coded badges for nomination states
- **Unified discovery experience** for all nominations across the platform
- **"Surprise Me"** serendipity feature integrated into filter card
- **Multi-dimensional filtering** (topic + status + heat + sort)
- **Infinite scroll** with performance optimization
- **Real-time stats** showing platform activity
- **Visual heat indicators** for trending nominations (fire emojis)
- **Mobile-first responsive design** with adaptive grid
- **Empty state guidance** for better UX
- **Sort integration** with filter system

**Future Enhancements**:
- Save custom filter combinations
- Sort options (newest, most voted, highest pledged)
- Podcast size filtering integration
- Personalized recommendations based on user history
- Share filtered views via URL parameters
- Export filtered results
- Bookmark nominations for later
- Email alerts for filter matches
- Advanced search operators (AND, OR, NOT)
- Faceted search with dynamic filter counts

**Last Updated**: 2025-11-08

## Adding New Prototypes

### Step 1: Create the Prototype File

1. Create a new file in `pages/prototypes/[prototype-name].tsx`
2. Follow the existing structure and patterns from `podcast_nomination.tsx`
3. Include proper TypeScript types and interfaces
4. Implement responsive design using Tailwind CSS

```tsx
// Example structure for new prototype
import React from "react";
import { Button } from "@/components/ui/button";
// ... other imports

export default function NewPrototype() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Prototype content */}
    </div>
  );
}
```

### Step 2: Update the Prototypes Index

1. Open `pages/prototypes/index.tsx`
2. Add your prototype to the `prototypes` array:

```tsx
const prototypes: Prototype[] = [
  // ... existing prototypes
  {
    id: "new-prototype",
    title: "New Prototype Name",
    description: "Detailed description of what this prototype does and its purpose.",
    route: "/prototypes/new-prototype",
    tags: ["tag1", "tag2", "tag3"],
    status: "development", // or "active" or "archived"
    lastUpdated: "2024-01-20",
    icon: <YourIcon className="h-6 w-6" />
  }
];
```

### Step 3: Documentation

1. Update this documentation file with details about your prototype
2. Include any special setup instructions or dependencies
3. Document the prototype's goals and success metrics

### Step 4: Testing and Validation

1. Test the prototype thoroughly across different devices
2. Ensure proper navigation from the index page
3. Validate accessibility and performance
4. Gather initial feedback from team members

## Prototype Development Guidelines

### Design Standards

**Visual Consistency**:
- Use the existing design system and UI components from `@/components/ui/`
- Follow the gradient and color scheme established in other prototypes
- Maintain consistent spacing and typography
- Ensure responsive design for mobile, tablet, and desktop

**Navigation**:
- Include a clear way to return to the prototypes index
- Provide breadcrumb navigation where appropriate
- Use consistent button styles and placement

### Technical Standards

**Code Quality**:
- Use TypeScript for type safety
- Follow existing ESLint and Prettier configurations
- Include proper error handling and loading states
- Write self-documenting code with clear variable and function names

**Performance**:
- Optimize images and assets
- Implement proper loading states
- Use React best practices for state management
- Consider code splitting for larger prototypes

**Accessibility**:
- Include proper ARIA labels
- Ensure keyboard navigation works
- Use semantic HTML elements
- Test with screen readers

### Data Management

**Mock Data**:
- Use realistic mock data that represents actual use cases
- Store mock data in the component file or separate data files
- Ensure data structure matches what would be used in production

**API Integration** (if applicable):
- Use existing API patterns from the main application
- Implement proper error handling for API calls
- Consider using SWR or similar for data fetching

## Status Definitions

### Active
- **Definition**: Prototype is fully functional and ready for user testing
- **Requirements**: Complete feature set, responsive design, error handling
- **User Access**: Available to all users visiting the prototypes page

### Development
- **Definition**: Prototype is under active development
- **Requirements**: Core functionality present but may have incomplete features
- **User Access**: Available for internal testing and feedback

### Archived
- **Definition**: Prototype is no longer actively maintained
- **Requirements**: Still functional but not receiving updates
- **User Access**: Available for reference but marked as outdated

## User Feedback Collection

### Feedback Mechanisms

**Built-in Feedback**:
- Integrate the existing `FeedbackWidget` component where appropriate
- Include specific feedback prompts related to the prototype's goals
- Collect both quantitative (ratings) and qualitative (comments) feedback

**Analytics**:
- Track user interactions and engagement metrics
- Monitor completion rates for prototype workflows
- Identify common pain points or drop-off locations

### Feedback Processing

1. **Collection**: Gather feedback through multiple channels
2. **Analysis**: Regular review of feedback patterns and insights
3. **Iteration**: Update prototypes based on user input
4. **Documentation**: Record lessons learned and decisions made

## Feature Flag Control

The prototypes system is controlled by the `prototype-features` feature flag in PostHog, following the same environment-specific pattern used throughout the application.

### Environment-Specific Behavior

**Production Environment (dlogos.xyz)**:
- Feature flag is fully active and respected
- Prototypes navigation can be toggled on/off via PostHog dashboard
- When disabled, prototypes pages return `null` (hidden) and navigation elements are hidden

**Non-Production Environments** (localhost, staging, testnet):
- Feature flag is ignored
- Prototypes are always visible and accessible
- Full access to prototypes system for development and testing

### Implementation Pattern

The prototypes system uses the standard feature flag pattern:

```typescript
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useState, useEffect } from "react";

// Get the raw flag value from PostHog
const prototypeFlagValue = useFeatureFlagEnabled("prototype-features");

// Only apply feature flag in production
const [isProduction, setIsProduction] = useState(false);
useEffect(() => {
  if (typeof window !== "undefined") {
    setIsProduction(window.location.hostname === "dlogos.xyz");
  }
}, []);

// Determine if prototypes should be enabled
const prototypeFeaturesEnabled = isProduction ? prototypeFlagValue : true;
```

### Affected Components

| Component | Location | Behavior when Disabled |
|-----------|----------|----------------------|
| Navbar | `components/Navbar.tsx` | Hides "Prototypes" dropdown menu |
| MobileMenu | `components/MobileMenu.tsx` | Hides "View Prototypes" button |
| Prototypes Index | `pages/prototypes/index.tsx` | Shows loading spinner then returns null |
| Individual Prototypes | `pages/prototypes/[prototype].tsx` | Shows loading spinner then returns null |

### Page Protection Pattern

Prototype pages implement protection against disabled features:

```typescript
// Show loading state while checking feature flag (only in production)
if (isProduction && flagValue === undefined) {
  return (
    <div className="flex justify-center items-center h-screen">
      <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
    </div>
  );
}

// If features are disabled in production, show nothing
if (isProduction && flagValue === false) {
  return null;
}
```

## Deployment and Access

### Access Control

**Public Access**:
- Prototypes are publicly accessible through `/prototypes` when feature flag is enabled
- No authentication required for viewing prototypes
- Clear labeling of experimental nature with "Internal" badges

**Internal Access**:
- Development team has full access to prototype source code
- Ability to update and modify prototypes as needed
- Always available in non-production environments for development

### URL Structure

- **Main Index**: `https://dlogos.xyz/prototypes`
- **Individual Prototypes**: `https://dlogos.xyz/prototypes/[prototype-name]`
- **Consistent Routing**: All prototypes follow the same URL pattern

## Success Metrics

### Prototype Evaluation

**User Engagement**:
- Time spent on prototype pages
- Interaction rates with prototype features
- Return visits to specific prototypes

**Feedback Quality**:
- Number of feedback submissions
- Quality and actionability of user comments
- Feature request patterns

**Development Impact**:
- Prototypes that graduate to full features
- Design patterns adopted in main application
- Technical learnings applied to production code

### Graduation Criteria

**From Development to Active**:
- Core functionality complete
- Responsive design implemented
- Basic error handling in place
- Internal team approval

**From Prototype to Production**:
- Positive user feedback
- Clear business value demonstrated
- Technical feasibility confirmed
- Resource allocation approved

## Maintenance and Updates

### Regular Maintenance

**Monthly Review**:
- Assess prototype performance and feedback
- Update status labels as appropriate
- Archive outdated or superseded prototypes

**Quarterly Assessment**:
- Evaluate graduation candidates
- Plan new prototype development
- Update documentation and guidelines

### Version Control

**Git Workflow**:
- Use feature branches for new prototypes
- Include proper commit messages and PR descriptions
- Tag releases when prototypes reach major milestones

**Documentation Updates**:
- Keep this documentation current with new prototypes
- Update guidelines based on lessons learned
- Maintain changelog of prototype additions and changes

## Future Considerations

### Planned Enhancements

**Infrastructure**:
- Consider dedicated prototype subdomain
- Implement A/B testing capabilities
- Add more sophisticated analytics tracking

**User Experience**:
- Prototype comparison features
- User voting on prototype priority
- Email notifications for prototype updates

**Developer Experience**:
- Prototype templates and scaffolding
- Automated deployment pipeline
- Testing frameworks specific to prototypes

### Scaling Considerations

**As the prototype system grows**:
- Consider organizing prototypes by category
- Implement search and filtering capabilities
- Add prototype versioning and history
- Create dedicated prototype design system

## Contact and Support

For questions about the prototypes system or to propose new prototypes:

- **Development Team**: Reach out through internal channels
- **User Feedback**: Use the feedback widgets or contact support
- **Technical Issues**: File issues in the project repository
- **Feature Requests**: Submit through the product management process

---

*This documentation is maintained by the development team and updated regularly as the prototypes system evolves.*
