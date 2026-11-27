# Database Documentation

This document provides an overview of the database structure and related
functionality used in the application.

## Tables

The database consists of the following tables:

| Table Name               | Description                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------ |
| `profiles`               | Stores user profile information including names, email, x handle, and associated IDs |
| `petitions`              | Stores petition details including title, description, goal amount, and status        |
| `petition_speakers`      | Stores information about speakers associated with petitions                          |
| `petition_backers`       | Records information about users who have backed petitions                            |
| `petition_beneficiaries` | Stores beneficiary information for petitions                                         |
| `petition_signatures`    | Records signatures on petitions with associated comments and amounts                 |
| `petition_referrals`     | Tracks referral relationships between petition signatures using invite codes         |
| `tweets`                 | Stores tweet information related to petitions                                        |
| `app_configs`            | Stores application configuration settings                                            |
| `feedbacks`              | Stores user feedback about the platform                                              |
| `reserved_profiles`      | Stores information about reserved public profile                                        |
| `signature_likes`        | Stores likes on petition signatures                                                 |
| `podcasts`               | Stores podcast metadata from Taddy API with local enrichment                        |
| `podcast_episodes`       | Stores podcast episode data linked to podcasts                                      |
| `podcast_nomination_votes` | Stores guest nominations and votes for podcasts (merged table)                     |
| `podcast_nomination_metadata` | Stores admin-curated metadata for podcast nominations                          |
| `podcast_favorites`      | Stores user favorite podcasts                                                       |
| `podcast_moments`        | Stores user-submitted podcast moments with asset URLs and approval status           |

### Table Details

#### profiles

- Primary key: `id` (UUID)
- Unique fields: `supabase_user_id`, `dynamic_user_id`, `email`, `x_handle`
- Key fields: first name, last name, x handle, email, bio, image URL, merged_by
- Timestamps: created_at, updated_at

#### petitions

- Primary key: `id` (UUID)
- Foreign keys: `creator_id` (references profiles)
- Key fields: title, hook, description, image URL, current amount, goal amount,
  status
- Status values: 'active', 'funded', 'expired'
- Timestamps: created_at, updated_at, deleted_at

#### petition_speakers

- Primary key: `id` (UUID)
- Foreign keys: `petition_id` (references petitions with CASCADE delete)
- Key fields: name, bio, image URL, background, relevance, x handle

#### petition_backers

- Primary key: `id` (UUID)
- Foreign keys: `petition_id` (references petitions with CASCADE delete), `backer_id` (references profiles with CASCADE delete)
- Key fields: amount, status, is_public
- Status values: 'confirmed' (default)
- RLS Policies:
  - Anyone can view all rows (SELECT allowed for all users)
  - No direct inserts allowed - must use `create_pledge()` function with SECURITY DEFINER privileges
  - No direct updates allowed - rows are immutable after creation
  - No direct deletes allowed - rows are permanent for audit trail
- Business Logic: Uses `create_pledge()` function for controlled pledge creation with validation
- Timestamps: created_at

#### petition_beneficiaries

- Primary key: `id` (UUID)
- Foreign keys: `petition_id` (references petitions with CASCADE delete)
- Key fields: name, description, image URL, x handle

#### petition_signatures

- Primary key: `id` (UUID)
- Foreign keys: `petition_id` (references petitions with CASCADE delete),
  `signer_id` (references profiles with CASCADE delete)
- Unique constraint: (petition_id, signer_id) pair must be unique
- Key fields: amount, comment, display name, is_public flag, invite_code, notify_event
- RLS Policies:
  - Anyone can view all rows (SELECT allowed for all users)
  - Authenticated users can create their own rows (signer_id must match their profile)
  - Authenticated users can update their own rows (comment, display_name modifications)
  - No direct deletes allowed - rows are permanent for audit trail
- Timestamps: created_at, updated_at

#### petition_referrals

- Primary key: `id` (UUID)
- Foreign keys: `petition_id` (references petitions with CASCADE delete), `referrer_signature_id` (references petition_signatures with CASCADE delete), `referred_signature_id` (references petition_signatures with CASCADE delete)
- Key fields: referrer_invite_code
- Unique constraint: (petition_id, referred_signature_id) - prevents duplicate referrals for same signature
- Indexes: idx_petition_referrals_petition_id, idx_petition_referrals_referrer_signature_id, idx_petition_referrals_referred_signature_id, idx_petition_referrals_referrer_invite_code
- Purpose: Tracks viral growth by linking signatures through invite codes
- Timestamps: created_at, updated_at

#### tweets

- Primary key: `id` (UUID)
- Foreign keys: `petition_id` (references petitions with CASCADE delete)
- Key fields: tweet_id, username, content
- Timestamps: created_at

#### app_configs

- Primary key: `id` (UUID)
- Key fields: key, value
- Stores application-wide configuration settings
- Timestamps: created_at, updated_at

#### feedbacks

- Primary key: `id` (UUID)
- Key fields: profile_id, rating, comment, metadata
- May reference user profiles
- Timestamps: created_at, updated_at (with trigger for automatic updates)

#### reserved_profiles

- Primary key: `id` (UUID)
- Key fields: x_handle, first_name, last_name, bio, image_url, ai_research, ai_updated_at
- Used to store AI generated public profiles based on twitter handles
- Timestamps: created_at, updated_at

#### signature_likes

- Primary key: `id` (UUID)
- Foreign keys: references petition_signatures and profiles
- Records users who have liked specific signatures
- Timestamps: created_at, updated_at (with trigger for automatic updates)

#### podcasts

- Primary key: `id` (UUID) - Auto-generated UUID (previously used Taddy API UUID)
- Unique fields: `itunes_id`, `slug`
- Key fields: name, description, categories (array), image_url, total_episodes_count, itunes_id, website_url
- Feed metadata: feed_url, original_feed_url, link, feed_last_updated_time, last_http_status, is_dead, content_type
- Podcast Index fields: pi_popularity_score (0-9), pi_priority_score (-1 to 5), pi_update_frequency (1-9), pi_chash (MD5 hash)
- Episode timing: newest_episode_pub_at, oldest_episode_pub_at
- JSONB fields: author (JSONB with keys: name, email), owner (JSONB with keys: name, email) - default: '{}'::jsonb
- Host and language: host, language (default 'en')
- Indexes: idx_podcasts_itunes_id, idx_podcasts_spotify_rank, idx_podcasts_spotify_rank_not_null (partial index)
- Timestamps: created_at, updated_at

#### podcast_episodes

- Primary key: `id` (UUID) - Uses Taddy API UUID as primary key
- Foreign keys: `podcast_id` (references podcasts with CASCADE delete)
- Key fields: name, description, date_published (integer timestamp), duration (seconds), audio_url, image_url
- Indexes: idx_podcast_episodes_podcast_id
- Timestamps: created_at, updated_at

#### podcast_nomination_votes

- Primary key: `id` (UUID)
- Foreign keys: `podcast_id` (references podcasts with CASCADE delete), `voter_id` (references profiles with CASCADE delete)
- Key fields: podcast_id, x_handle, image_url, comment, source, content_url
- Unique constraint: (podcast_id, x_handle, voter_id) - ensures one vote per user per guest nomination
- Indexes: idx_podcast_nomination_votes_podcast_id, idx_podcast_nomination_votes_voter_id, idx_podcast_nomination_votes_x_handle, idx_podcast_nomination_votes_podcast_id_x_handle
- Description: Merged table containing podcast guest nominations and their votes. Each row represents a vote for a specific guest (x_handle) to appear on a podcast.
- Timestamps: created_at, updated_at

#### podcast_nomination_metadata

- Primary key: `id` (UUID)
- Foreign keys: `podcast_id` (references podcasts with CASCADE delete)
- Key fields: podcast_id, x_handle, why_this_matters
- Unique constraint: (podcast_id, x_handle) - ensures one metadata record per unique nomination
- Indexes: idx_podcast_nomination_metadata_podcast_id, idx_podcast_nomination_metadata_x_handle, idx_podcast_nomination_metadata_podcast_id_x_handle
- Description: Stores admin-curated metadata for podcast nominations. Each row represents metadata for a unique (podcast_id, x_handle) nomination combination.
- Timestamps: created_at, updated_at

#### podcast_favorites

- Primary key: `id` (UUID)
- Foreign keys: `podcast_id` (references podcasts with CASCADE delete), `profile_id` (references profiles with CASCADE delete)
- Unique constraint: (podcast_id, profile_id) - prevents duplicate favorites
- Indexes: idx_podcast_favorites_podcast_id, idx_podcast_favorites_profile_id
- Timestamps: created_at, updated_at

#### podcast_moments

- Primary key: `id` (UUID)
- Foreign keys: `podcast_id` (references podcasts with CASCADE delete), `fan_id` (references profiles with CASCADE delete)
- Key fields: asset_url, status, why_submitted
- Status values: 'pending' (default), 'approved', 'rejected'
- RLS Policies:
  - Anyone can view approved rows (SELECT for approved status)
  - Authenticated users can view their own pending rows 
  - Authenticated users can create their own rows (fan_id must match their profile)
  - Authenticated users can update their own pending rows
- Indexes: idx_podcast_moments_podcast_id, idx_podcast_moments_fan_id, idx_podcast_moments_status
- Timestamps: created_at, updated_at

## Triggers and Functions

### Database Triggers

1. **update_petitions_updated_at**
   - Automatically updates the `updated_at` timestamp on the petitions table
     before any update

2. **update_petition_signatures_updated_at**
   - Automatically updates the `updated_at` timestamp on the petition_signatures
     table before any update

3. **petitions_schedule_hook**
   - Triggered after UPDATE on petitions
   - Calls `call_petition_schedule_webhook` function

4. **petitions_sign_hook**
   - Triggered after INSERT on petition_signatures
   - Calls `call_petition_sign_webhook` function

5. **profiles_deep_login_insert_hook**
   - Triggered after INSERT on profiles
   - Calls `call_deep_login_email_sender_webhook` function

6. **profiles_deep_login_update_hook**
   - Triggered after UPDATE on profiles
   - Calls `call_deep_login_email_sender_webhook` function

7. **signatures_email_send_hook**
   - Triggered after INSERT on petition_signatures
   - Calls `call_signatures_email_sender_webhook` function

8. **signatures_slack_notifier_insert**
   - Triggered after INSERT on petition_signatures
   - Calls `call_signatures_slack_notifier` function

9. **signatures_slack_notifier_update**
   - Triggered after UPDATE on petition_signatures
   - Calls `call_signatures_slack_notifier` function

10. **update_feedbacks_updated_at**
    - Triggered before UPDATE on feedbacks
    - Calls `update_updated_at_column` function
    - Automatically updates the `updated_at` timestamp on the feedbacks table

11. **update_profiles_updated_at**
    - Triggered before UPDATE on profiles
    - Calls `update_updated_at_column` function
    - Automatically updates the `updated_at` timestamp on the profiles table

12. **update_signature_likes_updated_at**
    - Triggered before UPDATE on signature_likes
    - Calls `update_updated_at_column` function
    - Automatically updates the `updated_at` timestamp on the signature_likes
      table

13. **on_auth_user_email_updated**
    - Triggered after UPDATE on auth.users table
    - Executes only when the email column has changed (OLD.email IS DISTINCT
      FROM NEW.email)
    - Calls `handle_email_update_trigger()` function
    - Purpose:
      - Synchronizes email changes from the auth system to the profiles table
      - Ensures email consistency between auth and application data
      - Automates the propagation of email updates across the system

14. **podcast_moments_slack_notifier_insert**
    - Triggered after INSERT on podcast_moments
    - Calls `call_podcast_moments_slack_notifier` function
    - Sends Slack notifications when new podcast moments are submitted

15. **podcast_moments_email_sender_trigger**
- Triggered after UPDATE on podcast_moments when status changes to 'approved'
- Calls `call_podcast_moments_email_sender_webhook` function

16. **trigger_set_podcast_slug**
- Triggered BEFORE INSERT OR UPDATE on podcasts
- Calls `set_podcast_slug()` function
- Automatically generates slugs for new podcasts or when podcast name changes
- Ensures all podcasts have unique, URL-friendly slugs
    - Sends email notifications to fans when their moments are approved

### Database Functions

1. **update_updated_at_column()**
   - PL/pgSQL function that sets the `updated_at` column to the current
     timestamp
2. **call_deep_login_email_sender_webhook()**
   - PL/pgSQL function that calls an edge function `deep-login-email-sender`
3. **call_petition_schedule_webhook()**
   - PL/pgSQL function that calls an edge function `petition-slack-notification`
4. **call_petition_sign_webhook()**
   - PL/pgSQL function that calls an edge function `petitions-sign-trigger`
5. **call_signatures_email_sender_webhook()**
   - PL/pgSQL function that calls an edge function `signatures-email-sender`
6. **call_signatures_slack_notifier()**
   - PL/pgSQL function that calls an edge function `signatures-slack-notifier`
7. **count_petitions_by_topics()**
   - SQL function (STABLE) that counts petitions matching specified topics
   - Takes an optional array parameter `topic_names` to filter petitions by
     topics
   - Returns a single bigint count value
   - Filters to include only petitions that are:
     - Not deleted (`deleted_at IS NULL`)
     - Not hidden (`status != 'hidden'`)
     - Either all petitions if no topic filter provided (`topic_names IS NULL`),
       or
     - Only petitions whose topics array overlaps with the provided
       `topic_names` array
   - Used for topic-based petition counting throughout the application
8. **get_petitions_by_topics()**
   - SQL function that retrieves petitions filtered by topics with pagination
   - Parameters:
     - `topic_names` (text[]): Optional array of topic names to filter by
     - `items_per_page` (int): Number of items per page (default: 20)
     - `current_page` (int): Current page number (default: 1)
   - Returns a table with petition data including:
     - Basic petition fields (id, title, hook, description, image_url, topics)
     - Total signature count for each petition
     - Associated speakers formatted as JSON
     - Creation timestamp
   - Filters petitions that are:
     - Not deleted (deleted_at IS NULL)
     - Not hidden (status != 'hidden')
     - Matching the provided topics (if topic_names is specified)
   - Results are ordered by creation date (newest first)
   - Implements pagination using LIMIT and OFFSET
   - Used for topic-based petition retrieval throughout the application
9. **get_topics()**
   - SQL function (STABLE) that retrieves topic names and their usage counts
   - Parameters:
     - `limit_count` (int): Optional limit on number of topics to return
     - `keywords` (text[]): Optional array of keywords to filter topics by
   - Returns a table with columns:
     - `topic` (text): The topic name
     - `count` (bigint): Number of petitions using this topic
   - Processing:
     - Extracts all topics from non-deleted, non-hidden petitions
     - Counts occurrences of each unique topic
     - Filters topics by keywords if provided (using ILIKE for partial matching)
     - Orders results by count in descending order (most used topics first)
     - Limits number of results if limit_count is specified
   - Used for topic discovery, filtering and analytics features
10. **handle_email_update()**
    - PL/pgSQL function with SECURITY DEFINER privileges that handles email
      updates
    - Parameters:
      - `user_supabase_id` (UUID): The Supabase user ID
      - `new_email` (TEXT): The new email address to update to
    - Returns void (no return value)
    - Processing:
      - Retrieves the current email for the user from the profiles table
      - Compares the new email with the current one
      - Only performs the update if the emails are different (using IS DISTINCT
        FROM)
      - Updates the email in the profiles table for the specified user
    - Security considerations:
      - Runs with the permissions of the function creator (SECURITY DEFINER)
      - Used for safely handling email updates while ensuring proper
        authorization
11. **handle_email_update_trigger()**
    - PL/pgSQL trigger function with SECURITY DEFINER privileges
    - Returns type: TRIGGER
    - Processing:
      - Called automatically when the associated trigger fires
      - Calls the `handle_email_update()` function, passing:
        - `NEW.id`: The ID from the triggering row
        - `NEW.email`: The email from the triggering row
      - Returns the NEW record to continue the normal trigger processing
    - Purpose:
      - Acts as a bridge between database triggers and the email update
        functionality
      - Synchronizes email changes between auth system and profiles table
      - Ensures consistent email data across the application

### Petition Management Functions

12. **create_petition_signature(...)**
    - Creates petition signatures with atomic unique invite code generation
    - Parameters: petition_id, signer_id, amount, display_name, comment, is_public, notify_event
    - Returns complete signature record with generated invite_code
    - Handles race conditions through atomic code generation
    - Used for creating signatures through API endpoints

13. **get_key_amplifiers(petition_uuid UUID, limit_count INTEGER)**
    - Retrieves petition amplifiers (signers with referral codes who have generated referrals)
    - Returns JSON object with amplifiers array and total count
    - Includes signer profile data, referral counts, and invite codes
    - Orders by referral count (highest first) for ranking display

14. **generate_unique_petition_slug(petition_title TEXT)**
    - Generates URL-friendly unique slugs from petition titles
    - Handles duplicate slug resolution with numeric suffixes
    - Limits to 20 words maximum for SEO optimization
    - Used internally by slug generation triggers

15. **set_petition_slug()**
    - Trigger function for automatic petition slug generation
    - Generates slug on INSERT if not provided
    - Regenerates slug on UPDATE if title changes
    - Ensures unique, SEO-friendly petition URLs

### Pledge Management Functions

16. **create_pledge(...)**
    - Creates crowdfunding pledges with business logic validation
    - Parameters: petition_id, backer_id, amount, is_public
    - Validates petition status is 'crowdfunding' before allowing pledges
    - Uses SECURITY DEFINER to bypass RLS policies
    - Atomically updates petition current_amount

17. **increment_petition_amount(petition_id UUID, amount NUMERIC)**
    - Atomically increments petition's current_amount field
    - Used internally by create_pledge function
    - Ensures thread-safe amount updates

18. **get_top_petition_backers(petition_id UUID, limit_count INTEGER)**
    - Retrieves top backers for a petition ordered by pledge amount
    - Includes backer profile information and pledge details
    - Used for displaying top supporters on petition pages

19. **count_unique_petition_backers(petition_id UUID)**
    - Counts unique backers for a petition
    - Returns BIGINT count for analytics and display purposes

### Message Queue Functions

20. **pgmq_public.send(queue_name TEXT, message JSONB, sleep_seconds INT)**
    - Wrapper function to send messages to PostgreSQL message queues
    - Uses SECURITY DEFINER for controlled access
    - Returns message ID for tracking

21. **pgmq_public.send_batch(queue_name TEXT, messages JSONB[], sleep_seconds INT)**
    - Sends multiple messages to queue in batch operation
    - More efficient than individual sends for bulk operations

22. **pgmq_public.read(queue_name TEXT, sleep_seconds INT, n INT)**
    - Reads messages from queue with visibility timeout
    - Returns SETOF message_record for processing

23. **pgmq_public.pop(queue_name TEXT)**
    - Reads and immediately deletes a message from queue
    - Returns single message_record

24. **pgmq_public.archive(queue_name TEXT, message_id BIGINT)**
    - Archives processed message (moves to archive table)
    - Used for completed message handling

25. **pgmq_public.delete(queue_name TEXT, message_id BIGINT)**
    - Permanently deletes message from queue
    - Used after successful message processing

## Podcast Database Functions

The podcast feature introduces several sophisticated database functions for managing podcast data, nominations, and votes:

### Podcast Management Functions

12. **generate_unique_podcast_slug(podcast_name TEXT)**
- Generates URL-friendly unique slugs combining podcast name with 8-character UUID
- Handles duplicate slug resolution with UUID-based uniqueness
- Limits to 10 words maximum for SEO optimization
- Converts special characters to hyphens and removes leading/trailing hyphens
- Used internally by save_podcast_to_database and trigger functions for slug creation

13. **save_podcast_to_database(...)**
- Upserts podcast data from external APIs with comprehensive field support
- Automatically generates unique slugs using podcast name + 8-character UUID
- Updates existing podcasts based on itunes_id matching
- Supports new fields: feed metadata, Podcast Index metrics, owner/author JSON objects
- Returns complete podcast record for immediate use

14. **batch_save_and_enrich_podcasts(podcast_data JSONB[], nomination_limit INTEGER)**
    - Efficiently processes multiple podcasts in a single operation
    - Handles array of podcast objects from Taddy API responses
    - Returns enriched data including top nominations and follower counts
    - Optimized for bulk operations from search/discovery endpoints

### Nomination and Vote Functions

15. **get_podcast_nominations_by_p_id(p_podcast_id UUID, nomination_limit INTEGER)**
    - Retrieves guest nominations (votes) for a specific podcast grouped by x_handle
    - Aggregates vote counts for each unique guest nomination
    - Includes nominee details from both profiles and reserved_profiles tables
    - Returns detailed vote information with voter profiles
    - Ordered by vote count (highest first) for ranking display

16. **get_podcast_followers_count(p_podcast_id UUID)**
    - Simple aggregation function for podcast favorite counts
    - Used by enriched data functions for follower metrics
    - Returns BIGINT count for large follower numbers

### Data Enrichment Functions

17. **get_enriched_podcast_data(p_podcast_ids UUID[], nomination_limit INTEGER)**
- Primary function for complete podcast data retrieval
- Combines podcast metadata, top nominations, follower counts, and comment statistics
- Returns comprehensive podcast information including feed metadata, Podcast Index scores
- Includes nomination_comments_count and vote_comments_count for engagement metrics
- Optimized for API endpoints requiring full podcast information
    - Uses LATERAL joins for efficient sub-query execution
    - Returns JSONB arrays for complex nested data structures

These functions implement a sophisticated caching and enrichment strategy:
18. **set_podcast_slug()**
- PL/pgSQL trigger function for automatic slug generation
- Handles INSERT and UPDATE operations on podcasts table
- Only generates new slug when podcast name changes or is initially set
- Used by trigger_set_podcast_slug trigger

19. **search_podcasts(p_search_term TEXT, p_limit INTEGER)**
- Advanced podcast search with trigram similarity matching
- Supports exact matches, partial matches, and fuzzy search
- Includes relevance scoring with popularity boost from pi_popularity_score
- Filters out dead podcasts (is_dead = true)
- Searches podcast name, description, and host fields

20. **get_nominated_podcasts_by_x_handle(p_x_handle TEXT, items_per_page INTEGER, current_page INTEGER)**
- Retrieves podcasts nominated by a specific X (Twitter) handle
- Returns nomination details with vote counts and complete podcast metadata
- Supports pagination with items_per_page and current_page parameters
- Includes new podcast fields: categories, website_url, feed_url, language, host, pi_popularity_score

- **Comprehensive Field Support**: Updated functions support all new podcast metadata fields
- **Improved Search**: Enhanced search capabilities with relevance scoring and dead podcast filtering
- **Efficient Joins**: Use lateral joins and CTEs for optimal query performance  
- **Flexible Limits**: Support configurable limits for different UI contexts
- **Type Safety**: Return structured data matching TypeScript interfaces
- **Vote Aggregation**: Real-time vote counting with detailed voter information

## Edge Functions

The application includes several Edge Functions deployed in Supabase:

1. **signatures-email-sender**
   - Sends welcome and confirmation emails when users sign petitions
   - Implementation details:
     - Built with Deno and deployed as a Supabase Edge Function
     - Uses the Resend API to send emails
     - Renders HTML emails using React components with @react-email/components
     - Processes webhook payloads containing petition and signer information
     - Includes personalized content (first name, petition title)
     - Provides verification links for deep login functionality
     - Links back to the signed petition
   - Input payload:
     - Petition details (id, title)
     - Signer profile information (email, name, supabase_user_id)
   - Error handling:
     - Validates required fields (email)
     - Returns standardized API responses with appropriate status codes
     - Follows the application's API response format standard

2. **deep-login-email-sender**
   - Sends welcome emails to users during the deep login authentication process
   - Implementation details:
     - Built with Deno and deployed as a Supabase Edge Function
     - Uses the Resend API to send emails
     - Renders HTML emails using React components with @react-email/components
     - Processes webhook payloads from profile creation or updates
     - Includes personalized greeting with the user's first name
     - Subject: "Welcome to dLogos — Your Gateway to Meaningful Dialogue"
   - Input payload:
     - Profile details (first_name, email)
     - Database operation type (INSERT, UPDATE)
   - Error handling:
     - Validates required fields
     - Returns standardized API responses with appropriate status codes
     - Follows the application's API response format standard

3. **signatures-slack-notifier**
   - Sends real-time notifications to Slack when petitions are signed
   - Implementation details:
     - Built with Deno and deployed as a Supabase Edge Function
     - Uses Slack's webhook API to post messages
     - Formats messages using Slack's Block Kit for rich, structured content
     - Processes webhook payloads about signature events (INSERT, UPDATE)
     - Includes detailed info about the petition and signer
     - Provides direct link to the petition
     - Formats timestamps to user-friendly date and time
   - Input payload:
     - Signature record details (id, petition_id, signer_id, display_name,
       comment)
     - Petition title
     - Signer profile information (first_name, last_name, email)
     - Database operation type (INSERT, UPDATE)
   - Slack message format:
     - Header with operation type
     - Petition name and URL
     - Signer name and email
     - Signature timestamp
     - Comment (if provided)
   - Error handling:
     - Validates payload table type
     - Handles Slack API errors
     - Returns standardized API responses with appropriate status codes
     - Follows the application's API response format standard

4. **petitions-sign-trigger**
   - Processes petition signatures and sends email messages to the `email_queue`
     queue if the petition is scheduled
   - Implementation details:
     - Built with Deno and deployed as a Supabase Edge Function
     - Uses Supabase client with service role access for data operations
     - Triggered when a user signs a petition with the notify_event flag
     - Fetches petition details, signer information, and speaker data
     - Constructs notification message with event details
     - Queues email notifications via `pgmq_public.email_queue`
   - Processing logic:
     - Only processes signatures where notify_event is true
     - Only proceeds if the petition has a scheduled_at date
     - Gathers petition details (title, scheduled time, location)
     - Retrieves signer's email from profiles table
     - Fetches speaker information for the petition
   - Message format:
     - Petition ID and title
     - Event date/time and location
     - Speaker list
     - Recipient details (name and email)
     - Link to the petition page
   - Error handling:
     - Validates required fields and conditions
     - Handles database query errors
     - Returns standardized API responses with appropriate status codes
     - Follows the application's API response format standard

5. **petitions-schedule-trigger**
   - Processes petition scheduling and sends email messages (to be sent to
     signers) to the `email_queue` queue
   - Implementation details:
     - Built with Deno and deployed as a Supabase Edge Function
     - Uses Supabase client with service role access for data operations
     - Triggered when a petition's scheduled_at date is updated
     - Detects both new scheduling and rescheduling scenarios
     - Fetches signers who opted-in for notifications (notify_event=true)
     - Retrieves speaker information for the petition
     - Queues email notifications via `pgmq_public.email_queue`
   - Processing logic:
     - Only processes when scheduled_at has changed
     - Determines if it's initial scheduling or rescheduling
     - Queries all petition signatures with notify_event flag
     - Joins with profiles to get signer emails
     - Fetches speaker information for the petition
     - Creates batch notification for all interested signers
   - Message format:
     - Petition ID and title
     - New scheduled date/time and location
     - Speaker list
     - Multiple recipients (all signers who opted in)
     - Rescheduling flag to indicate update vs. initial scheduling
     - Link to the petition page
   - Error handling:
     - Validates required fields and conditions
     - Handles database query errors
     - Returns standardized API responses with appropriate status codes
     - Follows the application's API response format standard

6. **email-sender**
   - Consumes and processes messages from the `email_queue` queue to send emails
     to petition signers
   - Implementation details:
     - Built with Deno and deployed as a Supabase Edge Function
     - Uses Supabase client to read from and manage the message queue
     - Uses Resend's batch API to efficiently send emails to multiple recipients
     - Renders HTML emails using React components with @react-email/components
     - Processes up to 10 messages per invocation
   - Processing workflow:
     - Reads messages from `pgmq_public.email_queue` with visibility timeout
     - Formats dates and times in user-friendly format
     - Creates personalized subject lines based on speaker information
     - Renders email templates with recipient-specific content
     - Sends emails in batches to all recipients for each message
     - Deletes successfully processed messages from the queue
   - Email formatting:
     - Personalized greeting with recipient's name
     - Event details including formatted date and time with timezone info
     - Meeting location information
     - Direct link to the petition page
   - Error handling:
     - Handles individual message processing errors
     - Manages batch email sending failures
     - Ensures messages are deleted after processing (even on partial failures)
     - Provides detailed error reporting
     - Returns standardized API responses with appropriate status codes

7. **podcast-moments-slack-notifier**
   - Sends real-time notifications to Slack when podcast moments are created
   - Implementation details:
     - Built with Deno and deployed as a Supabase Edge Function
     - Uses Slack's webhook API to post messages
     - Formats messages using Slack's Block Kit for rich, structured content
     - Processes webhook payloads about podcast moment events (INSERT)
     - Includes detailed info about the podcast and fan submitter
     - Provides direct link to the podcast page
   - Input payload:
     - Podcast moment record details (podcast_id, fan_id, timestamp, comment)
     - Podcast name
     - Fan profile information (first_name, last_name, email)
     - Database operation type (INSERT)
   - Error handling:
     - Validates payload table type
     - Handles Slack API errors
     - Returns standardized API responses with appropriate status codes
     - Follows the application's API response format standard

8. **podcast-moments-email-sender**
   - Sends notification emails when podcast moments are approved
   - Implementation details:
     - Built with Deno and deployed as a Supabase Edge Function
     - Uses the Resend API to send emails
     - Renders HTML emails using React components with @react-email/components
     - Processes webhook payloads from podcast moment status updates
     - Includes personalized content about the approved moment
     - Subject: Notification about podcast moment approval
   - Input payload:
     - Podcast moment details (timestamp, comment)
     - Podcast information (name)
     - Fan profile details (first_name, last_name, email)
     - Database operation type (UPDATE)
   - Error handling:
     - Validates required fields
     - Returns standardized API responses with appropriate status codes
     - Follows the application's API response format standard

## Message Queues

The application uses PostgreSQL Message Queue (pgmq) for reliable message processing and email notifications.

### email_queue

- **Purpose**: Manages email notifications for petition events
- **Creation SQL**: `SELECT pgmq.create('email_queue');`
- **Schema**: Messages are stored in the `pgmq_public` schema
- **Usage**:
  - Producer endpoints:
    - petition-sign-trigger: Queues notifications when users sign petitions with notify_event=true
    - petition-schedule-trigger: Queues notifications when petitions are scheduled or rescheduled
  - Consumer endpoint:
    - email-sender: Processes queued messages and sends emails to recipients
- **Message Format**:
  - Petition details (id, title)
  - Event information (scheduled_at, location)
  - Speaker list
  - Recipient information (names, emails)
  - Additional flags (isRescheduled)
  - Link to petition page
- **Processing Characteristics**:
  - Messages include visibility timeout during processing
  - Successfully processed messages are deleted from the queue
  - Failed messages remain in the queue for retry

## Database Cron Jobs

The application uses PostgreSQL's pg_cron extension to schedule and execute recurring tasks.

### Extensions Required

- **pg_cron**: Used for scheduling and managing database jobs
  - Creation SQL: `CREATE EXTENSION IF NOT EXISTS pg_cron;`
- **pg_net**: Used for making HTTP requests from within PostgreSQL
  - Creation SQL: `CREATE EXTENSION IF NOT EXISTS pg_net;`

### Scheduled Jobs

#### email_sending_job

- **Purpose**: Regularly processes the email queue by calling the email-sender edge function
- **Schedule**: Runs every minute (`* * * * *` in cron format)
- **Creation SQL**:
  ```sql
  SELECT cron.schedule(
    'email_sending_job',
    '* * * * *',
    $$
    SELECT
      net.http_post(
        url := 'https://{project_id}.supabase.co/functions/v1/email-sender',
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := '{}'::jsonb
      ) as request;
    $$
  );
  ```
- **Implementation Details**:
  - Uses pg_net to make an HTTP POST request to the email-sender edge function
  - Runs with empty JSON body as the function determines what to process from the queue
  - Ensures regular processing of queued email notifications without manual intervention
  - Provides fault tolerance through regular retries for any failed queue messages

## Row Level Security (RLS) Policies

The database implements Row Level Security with the following policies:

### profiles Table Policies

1. **Anyone can read profiles**
   - Allows anyone to SELECT from the profiles table

2. **Authenticated users can update their own rows**
   - Allows supabase or dynamic authenticated users to UPDATE profiles that match any of:
     - The supabase_user_id matches the supabase authenticated user's ID
     - The email matches the supabase authenticated user's email
     - The x_handle matches the supabase authenticated user's Twitter username (case-insensitive)
     - The merged_by matches the supabase authenticated user's ID
   - Prevents users from modifying profiles that don't belong to them

3. **Authenticated users can create their own rows**
   - Allows supabase or dynamic authenticated users to INSERT profiles that match any of:
     - The supabase_user_id matches the supabase authenticated user's ID
     - The email matches the supabase authenticated user's email
     - The x_handle matches the supabase authenticated user's Twitter username (case-insensitive)
     - The dynamic_user_id matches the dynamic authenticated user's ID
   - Prevents users from creating profiles for other identities

4. **Supabase authenticated users can delete their own rows**
   - Allows supabase authenticated users to DELETE profiles that match any of:
     - The supabase_user_id matches the supabase authenticated user's ID
     - The email matches the supabase authenticated user's email
     - The x_handle matches the supabase authenticated user's Twitter username (case-insensitive)
   - Prevents users from deleting profiles that don't belong to them

### petitions Table Policies

Row Level Security is enabled on the petitions table with the following policies:

1. **Anyone can view non-deleted petitions**
   - Allows anyone (including anonymous users) to SELECT petitions where deleted_at is NULL
   - Ensures public access to active petitions

2. **Authenticated users can update their own rows**
   - Allows supabase or dynamic authenticated users to UPDATE only petitions they created
   - Uses a subquery to match the creator_id with profiles owned by the current supabase or dynamic user
   - Both USING and WITH CHECK clauses ensure the user can only update their own petitions

3. **Authenticated users can view their own deleted rows**
   - Allows supabase or dynamic authenticated users to SELECT their own petitions even if they're deleted
   - Only applies to supabase or dynamic authenticated users (not anonymous)
   - Helps users view their own deleted content that is hidden from the public

4. **Authenticated users can create petitions linked to their profile**
   - Allows users to INSERT petitions where the creator_id references a profile owned by the supabase or dynamic user
   - Prevents users from creating petitions under someone else's profile

5. **Authenticated users can hard delete their own rows**
   - Allows users to DELETE petitions where the creator_id references a profile owned by the supabase or dynamic user
   - Ensures users can only delete petitions they created
