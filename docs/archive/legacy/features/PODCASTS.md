# Podcast Feature Documentation

## Overview

The Podcast feature enables users to discover podcasts, nominate guests, vote on nominations, and track their favorite shows. This feature implements the requirements from Linear issue BLD-637 with a comprehensive system for community-driven podcast guest curation.

## Key Features

### Podcast Discovery
- **Search & Browse**: Users can search for podcasts by name or browse popular shows
- **Hybrid Data Source**: Combines real-time Taddy API data with local database caching
- **Smart Caching**: Only updates podcast data when content actually changes (hash-based)
- **Responsive Design**: Mobile-first interface with collapsible cards

### Guest Nominations
- **Community Nominations**: Users can nominate guests for any podcast with reasoning
- **Voting System**: Democratic voting on nominations with real-time vote counts
- **Guest Profiles**: Rich guest information from Twitter/X via Apify API integration
- **Nomination Tracking**: Complete history of who nominated whom and when

### User Engagement
- **Favorites**: Users can favorite podcasts for quick access
- **Social Sharing**: Share nominations with custom messaging
- **Recent Activity**: Track latest nominations and trending guests
- **Authentication Integration**: Seamless login flow for participation

## Technical Architecture

### Frontend Components

#### Core Components
- **PodcastCard**: Main podcast display with nomination features
- **PodcastNominations**: Nomination management and voting interface
- **GuestDetailsViewer**: Detailed guest information and nomination history
- **SpeakerLookup**: Advanced guest search with auto-complete
- **NominationShareModal**: Social sharing for nominations

#### Pages
- **/podcasts**: Main discovery page with search and categories
- **/podcasts/[slug]**: Individual podcast pages with episodes and nominations
- **/speakers**: Speaker discovery and profile browsing
- **/speakers/[id]**: Individual speaker profiles with nomination history

#### Custom Hooks
- **usePodcastNomination**: Nomination creation with cache management
- **usePodcastNominationVotes**: Voting with optimistic updates
- **usePodcastFavorite**: Favorite management with state synchronization

### Backend Infrastructure

#### Database Schema
```sql
-- Core podcast data from Taddy API
podcasts (id, name, slug, description, categories[], image_url, ...)

-- Episode information
podcast_episodes (id, podcast_id, name, description, ...)

-- Guest nominations and voting (merged table)
podcast_nomination_votes (id, podcast_id, x_handle, voter_id, image_url, comment, source, content_url) 

-- User favorites
podcast_favorites (id, podcast_id, profile_id)
```

#### Database Functions
- **batch_save_and_enrich_podcasts()**: Efficient bulk podcast processing
- **get_enriched_podcast_data()**: Complete podcast data with nominations
- **get_podcast_nominations_by_p_id()**: Nominations with vote counts
- **generate_unique_podcast_slug()**: SEO-friendly slug generation

#### API Endpoints
- `GET /api/v2/podcasts`: Hybrid search and discovery
- `GET /api/v2/podcasts/[id]/nominations`: Nomination management
- `POST /api/v2/podcast-nomination/[id]/votes`: Voting system
- `GET /api/v2/profiles/search`: Guest profile discovery

### External Integrations

#### Taddy API
- **Real-time Data**: Podcast metadata, episodes, and rankings
- **GraphQL Interface**: Efficient querying with specific field selection
- **Caching Strategy**: Local storage with hash-based update detection

#### Apify API
- **Twitter Profiles**: Automatic guest profile creation for unknown handles
- **High-res Avatars**: Enhanced image quality for better UX
- **Fallback Strategy**: Graceful degradation when API unavailable

## Data Flow

### Podcast Discovery Flow
1. User searches or browses podcasts
2. System checks local database first
3. If insufficient results, queries Taddy API
4. New podcasts are saved with auto-generated slugs
5. Response includes top nominations and follower counts

### Nomination Flow
1. User selects "Nominate Guest" on a podcast
2. SpeakerLookup component searches profiles and reserved_profiles
3. If guest not found, system queries Apify API for Twitter data
4. User submits nomination with reasoning
5. System creates nomination record and invalidates relevant caches
6. Real-time updates appear in UI via SWR

### Voting Flow
1. User clicks vote button on a nomination
2. System checks authentication status
3. Optimistic update shows immediate feedback
4. API call creates/removes vote record
5. Vote count updates propagate via cache invalidation

## Security Considerations

### Input Validation
- **Zod Schemas**: Comprehensive validation for all inputs
- **Twitter Handle Validation**: Format checking and sanitization
- **Content Length Limits**: Prevent abuse with reasonable character limits

### Authentication
- **Protected Actions**: Voting and nominations require authentication
- **User Authorization**: Users can only modify their own data
- **Rate Limiting**: Implicit via authentication and database constraints

### Data Protection
- **SQL Injection**: Parameterized queries throughout
- **XSS Prevention**: Proper input sanitization and output encoding
- **API Key Security**: Environment variable storage for external APIs

## Performance Optimizations

### Database
- **Strategic Indexing**: Optimized indexes on all query paths
- **Efficient Joins**: LATERAL joins for complex nested queries
- **Bulk Operations**: Batch processing for multiple podcasts
- **Query Optimization**: CTEs and proper query planning

### Frontend
- **SWR Caching**: Intelligent cache management with background updates
- **Optimistic Updates**: Immediate UI feedback for better UX
- **Lazy Loading**: Components load as needed
- **Image Optimization**: Next.js Image component with proper sizing

### API Integration
- **Smart Caching**: Hash-based updates prevent unnecessary API calls
- **Fallback Strategies**: Graceful degradation when external APIs fail
- **Parallel Processing**: Concurrent database operations where possible

## User Experience

### Mobile Responsiveness
- **Collapsible Cards**: Space-efficient design for mobile screens
- **Touch-friendly**: Appropriate button sizes and spacing
- **Progressive Enhancement**: Core functionality works without JavaScript

### Accessibility
- **Keyboard Navigation**: Full keyboard support for all interactions
- **Screen Reader**: Proper ARIA labels and semantic HTML
- **Color Contrast**: Meets WCAG guidelines for visual accessibility

### Performance
- **Fast Initial Load**: Critical path optimization and code splitting
- **Smooth Interactions**: Optimistic updates and loading states
- **Offline Resilience**: SWR handles connection issues gracefully

## Monitoring & Analytics

### Key Metrics
- **Nomination Activity**: Track nominations per podcast and user
- **Vote Engagement**: Monitor voting patterns and user participation
- **Search Usage**: Analyze search terms and discovery patterns
- **API Performance**: Track external API response times and error rates

### Error Handling
- **Graceful Degradation**: System continues functioning with reduced features
- **User Feedback**: Clear error messages and recovery suggestions
- **Logging**: Comprehensive error logging for debugging

## Future Enhancements

### Planned Features
- **Push Notifications**: Alert users when their nominations get votes
- **Advanced Filtering**: Category-based filtering and advanced search
- **Recommendation Engine**: AI-driven guest suggestions
- **Integration Expansion**: Additional podcast platforms beyond Taddy

### Scalability Considerations
- **Database Sharding**: Prepare for large-scale data growth
- **CDN Integration**: Optimize image and static asset delivery
- **API Rate Limiting**: Implement explicit rate limits for heavy usage
- **Caching Layers**: Redis or similar for high-traffic scenarios

## Development Guidelines

### Code Standards
- **TypeScript**: Strict typing throughout the application
- **Component Reusability**: Modular design for maintainability
- **Error Boundaries**: Proper error handling and recovery
- **Testing**: Unit tests for critical functions and components

### Deployment
- **Environment Variables**: Secure configuration management
- **Database Migrations**: Version-controlled schema changes
- **Rolling Updates**: Zero-downtime deployment strategy
- **Health Checks**: Monitor system health and performance
