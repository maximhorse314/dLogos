# Frontend Components

## Component Architecture

The frontend of dLogos is built with React and Next.js, using a component-based architecture. Components are organized by feature and functionality.

## Core UI Components

Located in `components/ui/`, these components form the foundation of the UI system:

### Organisms

#### Cards (`components/ui/organisms/cards/`)

**SpeakerCard** (`speaker-card/`):
- Multi-variant card for displaying speakers and their associated media
- Variants: `hero`, `standard`, `simple`, `trending`, `live`
- Uses generic card building blocks from `types/ui/card.ts`
- Supports badges, progress bars, metrics, actions, and avatar groups
- Used in hero carousels, banners, and speaker showcases

**PodcasterCard** (`podcaster-card/`):
- Card for displaying podcaster/podcast information
- Shows podcast artwork and metrics
- Clean, focused design for podcast showcases
- Used in podcaster carousels and listings

**FanCard** (`fan-card/`):
- Card for displaying fan/user profiles with stats and achievements
- Shows avatar, username, title, stats (medals, rating, views)
- Displays badges using `TagGroup` molecule component
- Shows latest success/achievement
- Uses `CardImage` type from generic building blocks
- Used in share banners and community showcases
- Example:
  ```tsx
  import { FanCard } from "@/components/ui/organisms/cards/fan-card";
  
  <FanCard
    username="culturecurator"
    title="Dialogue Champion"
    since="2025"
    avatar={{ src: "/faces/user.jpg", alt: "User" }}
    stats={{ medals: "847", rating: "92%", views: "12K" }}
    badges={["Tastemaker Elite", "100+ Successful"]}
    latestSuccess={{
      title: "Melinda Gates appeared on Call Her Daddy!",
      timeAgo: "2 days ago"
    }}
  />
  ```

#### Carousels (`components/ui/organisms/carousels/`)

- **SpeakerCarousel**: Versatile carousel for displaying speaker cards with multiple preset variants:
  - `trending`: Hero carousel with badges, progress bars, vote buttons, and community avatars
  - `standard`: Simpler display with fan avatars and translucent cards
  - `featured`: With "VIEW PROFILE" action buttons
  - `minimal`: Clean display without extras
  - Supports custom configuration overrides, auto-play, dots, and arrow navigation
  - Used in landing page hero and podcasters page hero

#### Hero Sections (`components/ui/organisms/hero/`)

- **Hero**: Generic, composable hero component that accepts any content via `children` prop:
  - Accepts carousels, images, videos, forms, stats grids, or any React component
  - Multiple layout variants: `standard`, `compact`, `wide`, `centered`
  - Responsive design with mobile-first approach
  - Configurable primary and secondary action buttons
  - Used in landing pages and feature showcases
  - Examples:
    ```tsx
    // With carousel
    <Hero title="..." actions={{...}}>
      <SpeakerCarousel speakers={data} variant="trending" />
    </Hero>
    
    // With image
    <Hero title="..." actions={{...}}>
      <Image src="..." alt="..." />
    </Hero>
    
    // Centered, no content
    <Hero title="Coming Soon" layout="centered" actions={{...}} />
    ```

#### Banners (`components/ui/organisms/banners/`)

Two separate banner families with different layouts and purposes:

**HowItWorksBanner** (`how-it-works/`):
- Flexible banner component for "How It Works" sections
- Flexbox-based two-column layout
- Accepts any content as `children` for maximum flexibility
- Consistent left-side content structure (label, title, description)
- Customizable right-side content via composition
- Background image configurable
- Comes with three specialized content components:
  - `VoteBannerContent`: Shows SpeakerCard with live nominations
  - `ShareBannerContent`: Displays user profile card with stats and achievements
  - `ShapeBannerContent`: Features question card with community engagement metrics
- Used in landing page "How It Works" carousel
- Example:
  ```tsx
  import { HowItWorksBanner, VoteBannerContent } from "@/components/ui/organisms/banners/how-it-works";
  
  <HowItWorksBanner
    label="VOTE"
    title="Let your voice be heard"
    description="Vote for speakers..."
  >
    <VoteBannerContent
      speakerName="..."
      podcastName="..."
      voteCount={...}
    />
  </HowItWorksBanner>
  ```

**PodcasterBanner** (`podcaster/`):
- Promotional banner for podcast growth features
- Grid-based layout with right-aligned content
- Custom background image with gradient fallback for mobile
- Call-to-action buttons for podcast growth
- Used in landing page bottom section
- Example:
  ```tsx
  import { PodcasterBanner } from "@/components/ui/organisms/banners/podcaster";
  
  <PodcasterBanner />
  ```

### Atoms and Molecules

#### Notable Atoms

**Tag** (`components/ui/atoms/tag/`):
- Small label/badge component for displaying tags, categories, or status indicators
- 7 variants: `default`, `primary`, `secondary`, `accent`, `success`, `warning`, `error`
- 3 sizes: `xs`, `sm`, `md`
- Example:
  ```tsx
  import { Tag } from "@/components/ui/atoms/tag";
  <Tag label="Tastemaker Elite" variant="default" size="sm" />
  ```

#### Notable Molecules

**TagGroup** (`components/ui/molecules/tag-group/`):
- Group of tags displayed together with flexible layout options
- Supports wrapping, horizontal scrolling, and limiting visible tags
- Configurable alignment: `start`, `center`, `end`
- Can show "+N" indicator for remaining hidden tags
- Used in FanCard for displaying user badges
- Example:
  ```tsx
  import { TagGroup } from "@/components/ui/molecules/tag-group";
  <TagGroup
    tags={["Tastemaker Elite", "100+ Successful", "Early Adopter"]}
    variant="default"
    size="sm"
    layout="wrap"
    alignment="center"
    maxVisible={5}
  />
  ```

#### Other UI Components

| Component | Description |
|-----------|-------------|
| `Accordion` | Collapsible content panels |
| `Alert` | Contextual feedback messages |
| `AlertDialog` | Modal dialog for critical actions requiring confirmation |
| `AspectRatio` | Maintains width/height ratio for content |
| `Avatar` | User avatar display |
| `Badge` | Status and label indicators |
| `Button` | Multi-variant button component |
| `Calendar` | Date selection and display component |
| `Card` | Container component with various layouts |
| `Carousel` | Slideshow for cycling through content |
| `Checkbox` | Checkbox input component |
| `DateTimePicker` | Component for selecting date and time |
| `Dialog` | Modal dialog for displaying content |
| `DropdownMenu` | Contextual menu for actions and options |
| `Form` | Form components with validation support |
| `HoverCard` | Preview card displayed on hover |
| `Input` | Text input fields |
| `Label` | Text label for form elements |
| `NavigationMenu` | Hierarchical navigation component |
| `OtpInput` | One-time password input fields |
| `Popover` | Floating content that appears relative to a trigger |
| `Progress` | Progress indicators |
| `RadioGroup` | Radio button selection group |
| `Resizable` | Component with adjustable dimensions |
| `ScrollArea` | Custom scrollable container |
| `Select` | Dropdown selection component |
| `Separator` | Visual divider between content |
| `Sheet` | Slide-in panel component |
| `Skeleton` | Placeholder UI for loading states |
| `Slider` | Range selection component |
| `Switch` | Toggle control for binary states |
| `Table` | Tabular data presentation component |
| `Tabs` | Tab-based navigation |
| `Textarea` | Multi-line text input component |
| `Toast` | Notification system |
| `Tooltip` | Contextual information display |
| `PodcastImage` | Optimized podcast artwork component with fallbacks |

## Feature Components

### Petition Components (`components/petition/`)

- **ClientPetitionsList**: Displays a list of petitions with filtering and sorting capabilities. Used in `/petitions` URL.
- **CountdownTimer**: Displays a countdown to a specific date/time for petition deadlines. Used in petition events and deadlines.
- **CreatorProfile**: Shows information about the petition creator. Used in petition detail pages.
- **ExpandableDescription**: Collapsible text component for lengthy petition descriptions. Used in `/petitions/[id]` URL.
- **FeaturedCommentsTable**: Displays featured comments from petition signers. Used in `/petitions/[id]` URL.
- **NavigationBar**: Context-specific navigation for the petition pages. Used in StickyHeader and `/petitions/[id]` URL.
- **PetitionRequestModal**: Modal for users to request new petition creation. Used in ClientPetitionsList component.
- **PetitionSignaturesTable**: Tabular display of petition signatures with sorting and filtering. Used in `/petitions/[id]` URL.
- **ProgressSteps**: Multi-step process indicator for the petition signing flow. Used in SignPetitionCard component and in `/petitions/[id]/comment` and `/petitions/[id]/share` URLs.
- **RecentSignersCarousel**: Carousel displaying recent petition signatures. Used in `/petitions/[id]` URL.
- **ScheduledEvent**: Component for displaying petition-related events with date and time. Used in `/petitions/[id]` URL.
- **SignPetitionCard**: Handles the petition signing process with form validation and submission. Used in `/petitions/[id]` URL.
- **SignatureMilestone**: Visual indicator of signature progress. Used in SignPetitionCard component.
- **SpeakerCard**: Displays information about speakers supporting the petition. Used in `/petitions/[id]` URL.
- **SpeakerCardDialog**: Detailed view of speaker information in a modal dialog. Used in ClientPetitionsList component.
- **StickyHeader**: Persistent header for petition pages with key information and actions. Used in `/petitions/[id]` URL.
- **VerifiedSignaturesToggle**: UI for toggling between all signatures and verified signatures. Used in SignPetitionCard component and `/petitions/[id]` URL.
- **VideoEmbed**: Generic video embedding component with provider detection. Used for displaying video content in petitions.

### Authentication Components (`components/auth/`)

- **AuthenticationDialog**: Modal dialog for user deep login. Used in multiple pages (`/me`, `/profile/[username]`, `/petitions/[id]`) and components (FeaturedCommentsTable, PetitionSignaturesTable, ClientPetitionsList, AuthProtectedPage, AuthenticationFlow).
- **AuthenticationFlow**: Manages the authentication process flow. Include AuthenticationDialog and ProfileCompletion components. Used in ClientPetitionsList, AuthProtectedPage, and UserNav components.
- **AuthProtectedPage**: Higher-order component that restricts page access to deep loggedin users. Used in protected routes (`/me`, `/petitions/[id]/schedule`, `/petitions/new`, `/petitions/[id]/edit`, `/admin/simulate-profile`).
- **ProfileCompletion**: Component for handling user profile completion (first name, last name) after initial signup(deep login). Used in AuthenticationFlow component.
- **UserNav**: User navigation component showing authentication state and user controls. Used in the main Navbar component.

### User Profile Components (`components/me/`)

- **UserProfileInfo**: Displays the user's profile information including name, bio, and account details. Used in the profile tab of the `/me` page.
- **UserPetitionsList**: Lists petitions that the user has either signed or created. Used in the profile tab of the `/me` page.
- **UserSettingsForm**: Form component for updating user profile settings including personal information, X, notification preferences, and account options. Used in the settings tab of the `/me` page, wrapped in AuthProtectedPage for deep login verification.

### Podcast Components (`components/`)

- **PodcastCard**: Comprehensive podcast display component with nomination features. Shows podcast metadata, top nominees, follower counts, and interactive elements for favoriting, nominating guests, and voting. Used in `/podcasts` page with responsive design and mobile optimization.
- **PodcastMoments**: Component for displaying notable moments and highlights from podcast episodes. Used in podcast detail views.
- **PodcastNominations**: Table/list component for managing and displaying guest nominations for specific podcasts. Includes voting functionality, nominee details, and nomination reasoning. Used in `/podcasts/[slug]` pages.
- **GuestDetailsViewer**: Component showing detailed information about nominated podcast guests. Displays nominee biography, social media profiles, nomination history, and voting details. Can be used as a modal or embedded content. Used from PodcastCard and nomination lists.
- **NominationShareModal**: Social sharing component specifically designed for podcast guest nominations. Generates shareable content with nomination details and voting calls-to-action. Used throughout podcast nomination flows.
- **SpeakerLookup**: Advanced search component for finding speakers/guests with auto-complete functionality. Integrates with both local database and external APIs (Apify) for comprehensive profile discovery. Used in nomination forms and speaker selection flows.
- **RecentNominations**: Display component for showing the latest podcast guest nominations across all podcasts. Includes nominee information, vote counts, and quick action buttons. Used in `/podcasts` page sidebar.
- **RecentNominees**: Alternative layout component for displaying recently nominated guests with emphasis on visual presentation. Used in various dashboard and discovery contexts.

### Navigation (`components/Navbar.tsx`)

- Main navigation bar component with responsive design
- User menu and authentication state handling
- Theme toggle functionality

### Sharing Features (`components/`)

- **SharePetitionButtons**: Social media integration for sharing petitions
- **ShareDialog**: Modal interface for sharing options and customization
- **RedirectLinkWarning**: Security warning for external links

### Profile Components (`components/profile/`)

- User profile management and display components
- Settings and preferences interfaces

### Feedback Components (`components/feedback/`)

- **FeedbackWidget**: User feedback collection system. Rating and comment submission forms

## Custom Hooks

Located in `hooks/`, these custom React hooks encapsulate reusable logic:

- **useAuth**: Manages the authentication process with the API. Handles user authentication, token management, and profile data storage. Special traits: generates JWTs, handles both shallow and deep login flows. Key properties: `authenticate`.
- **useAuthState**: Provides application-wide authentication state tracking. Listens for authentication state changes and syncs across browser tabs using localStorage events. Key properties: `userSignedIn`, `userInfo`.
- **useFeaturedSignatures**: Retrieves and manages featured signatures for petitions. Key properties: `signatures`.
- **useLocalStorage**: Provides a React state-like interface for localStorage values with type safety. Key properties: `state`, `setValue`.
- **useMetrics**: Handles retrieving and processing various application metrics. Key properties: `metrics`, `refresh`.
- **useOtpVerification**: Manages One-Time Password verification flow for email verification. Handles requesting, verifying, and tracking OTP states. Key properties: `requestOtp`, `verifyOtp`.
- **useProfile**: Manages user profile data, including fetching, updating, and tracking changes. Key properties: `linkTwitter`.
- **useSignatureData**: Fetches and manages signature data for petitions. Key properties: `signatureData`, `hasSigned`.
- **useSignPetition**: Handles the petition signing process, including shallow login. Key properties: `handleSign`.
- **useTwitter**: Manages Twitter/X linking, including OAuth connection and unlinking functionality. Key properties: `linkTwitter`, `unlinkTwitter`.
- **usePodcastNomination**: Handles podcast guest nomination submissions with SWR integration. Manages nomination creation, cache invalidation, and success callbacks. Key properties: `createNominationForPodcast`, `isMutating`.
- **usePodcastNominationVotes**: Manages voting on podcast nominations with optimistic updates. Handles vote submission, removal, and real-time vote count updates. Key properties: `vote`, `removeVote`, `isVoting`.
- **usePodcastFavorite**: Controls podcast favoriting functionality with cache management. Handles adding/removing favorites and maintaining user favorite lists. Key properties: `toggleFavorite`, `isFavorited`, `isLoading`.

## Mock Data

Located in `data/`, mock data files provide realistic test data for development and Storybook:

- **mockBannerData.ts**: Banner content and text data
  - `voteBannerContent` / `voteBannerText`: Vote banner data
  - `shapeBannerContent` / `shapeBannerText`: Shape banner data
  - `shareBannerContent` / `shareBannerText`: Share banner data
  - Used in landing page How It Works banners and Storybook
- **mockCarouselSpeakers.ts**: Speaker data specifically for carousel displays
  - `trendingSpeakers`: Speakers with trending badges, progress bars, and community avatars
  - `standardSpeakers`: Speakers with simplified display data
  - Used in hero carousels and speaker showcases
- **mockSpeakers.ts**: General speaker data for cards and listings
- **mockPodcasters.ts**: Podcaster profiles and statistics
- **mockPodcastData.ts**: Podcast episodes and metadata
- **mockComments.ts**: User comments and interactions
- **trendingTopics.ts**: Popular petition topics

## Application Services

Located in `services/`, these utility classes provide encapsulated business logic and external API integrations:

- **ApifyService**: Handles integration with Apify's web scraping services, particularly for retrieving Twitter/X profile information. Key properties: `getUserProfile`.
- **FrontendAuthService**: Core authentication service implementing singleton pattern. Manages Supabase authentication, token refresh, session caching, and auth state synchronization across the application. Key properties: `getSession`, `getInstance`, `signOut`, `getCurrentUser`, `clearSessionCache`, `onEmailChange`, `updateEmail`.
- **ProfileService**: Singleton service for user profile management. Handles fetching profile data from Supabase, avatar image uploads, and URL generation. Key properties: `getInstance`, `getProfileById`, `getAvatarUrl`, `uploadAvatar`.
- **TelegramService**: Complex integration with Telegram's API for group management. Provides functionality for creating groups, promoting users to admins, generating invite links, and sending messages.
- **TwitterService**: Handles Twitter/X integration, including generating tweet links for petition sharing and backing.

## Pages Structure

| Page | Path | Description |
|------|------|-------------|
| Home | `/` | Landing page for the application |
| Petition Routes ||
| — Petitions List | `/petitions` | Browse and filter all petitions by topics |
| — Petition Details | `/petitions/[id]` | View individual petition with signatures and details |
| — Petition Commenting | `/petitions/[id]/comment` | Add comments to a petition |
| — Petition Sharing | `/petitions/[id]/share` | Share petition on social media |
| — Edit Petition | `/petitions/[id]/edit` | Edit an existing petition (requires deep login) |
| — Schedule Petition Event | `/petitions/[id]/schedule` | Schedule events for a petition (requires deep login) |
| — Create Petition (Public) | `/start-petition` | Crowdsource petition ideas from the public |
| — New Petition Flow | `/petitions/new` | Alternative petition creation flow (requires deep login) |
| Podcast Routes ||
| — Podcasts List | `/podcasts` | Browse and discover podcasts with search, categories, and guest nominations |
| — Podcast Details | `/podcasts/[slug]` | Individual podcast page with episodes, nominations, and guest voting |
| Speaker Routes ||
| — Speakers List | `/speakers` | Browse speaker profiles by most nominated, trending, and new speakers |
| — Speaker Details | `/speakers/[id]` | Individual speaker profile with nomination history and topic nominations |
| Authentication Routes ||
| — Twitter Signin Callback | `/auth/signin-with-x-callback` | Callback for Twitter/X deep login |
| — Twitter Linking Callback | `/auth/link-x-callback` | Callback for linking Twitter/X account |
| — Account Verification | `/auth/verify-account` | Redirect to `/petitions?verify_account=true` to verify (deep login) user account |
| User Profile Routes ||
| — User Dashboard | `/me` | Personal user dashboard and settings |
| — User Profile | `/profile/[username]` | Public profile page for a specific user |
| Information Pages ||
| — Search | `/search` | Search petitions and users |
| — FAQ | `/faq` | Frequently asked questions |
| — Terms | `/terms` | Terms of service |
| — Privacy | `/privacy` | Privacy policy |
| — Metrics | `/metrics` | Application metrics and statistics |
| Administrative ||
| — Simulate Profile | `/admin/simulate-profile` | Admin tool to simulate user profiles (requires deep login) |
| Error Pages ||
| — Not Found | `/404` | Custom 404 page |
| — Error | `/_error` | Generic error page |
| — Offline | `/_offline` | Offline fallback page |

## Styling System

- TailwindCSS for utility-based styling
- CSS modules for component-specific styles
- Dark/light mode theme support via ThemeProvider 
