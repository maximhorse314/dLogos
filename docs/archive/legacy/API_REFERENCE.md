# Backend API Documentation

## API Structure

The dLogos backend is built using Next.js API routes with Supabase as the
database and authentication provider.

### API Versioning

The API is versioned to ensure backward compatibility:

- `pages/api/v1/` - First version of the API (deprecated)
- `pages/api/v2/` - Current version with enhanced functionality

## Standard Response Format

All API endpoints follow this standard response format:

```json
{
  "success": boolean,   // true for successful requests, false for errors
  "error": string|null, // null for successful requests, error message for failures
  "data": object|null   // contains response data for successful requests, null for errors
}
```

### Status Codes

| Code | Description           | Usage                                 |
| ---- | --------------------- | ------------------------------------- |
| 200  | OK                    | Successful request with data returned |
| 201  | Created               | Resource successfully created         |
| 204  | No Content            | Successful request with no data       |
| 400  | Bad Request           | Invalid input parameters              |
| 401  | Unauthorized          | Authentication required or failed     |
| 403  | Forbidden             | User doesn't have permission          |
| 404  | Not Found             | Resource not found                    |
| 405  | Method Not Allowed    | HTTP method not supported             |
| 500  | Internal Server Error | Server-side error                     |

## API Endpoints

### Petition Endpoints

#### List Petitions

```
GET /api/v2/petitions
```

Query parameters:

- `topics` (string, optional): Filter by topics (comma-delimited string, e.g.
  "topic1,topic2,topic3")
- `page` (number, optional): Pagination page number
- `limit` (number, optional): Items per page

Response (200 OK):

```json
{
  "success": true,
  "data": [
    {
      "id": "da7fc7d6-9a2b-423c-abbe-9dc32cdf7def",
      "title": "Tech Leadership Panel Discussion",
      "hook": "Join leading tech executives for an insightful conversation on the future of technology",
      "description": "This panel discussion will bring together leaders from major tech companies to discuss emerging trends, challenges, and opportunities in the technology sector. The conversation will explore AI, privacy concerns, and the future of work in a digital economy.",
      "image_url": "https://{project_id}.supabase.co/storage/v1/object/public/images//genetic.jpg",
      "topics": [
        "technology",
        "leadership",
        "future",
        "innovation",
        "ai"
      ],
      "total_signatures_count": 29,
      "speakers": [
        {
          "id": "ddea865d-f743-49c5-9799-4488a1a8575a",
          "name": "Dr. Sarah Chen",
          "image_url": "https://{project_id}.supabase.co/storage/v1/object/public/images//genetic.jpg",
          "x_handle": "@drsarahchen"
        },
        {
          "id": "893f7b99-1d33-4068-b87b-3ddeba3d0569",
          "name": "Prof. Alex Johnson",
          "image_url": "https://{project_id}.supabase.co/storage/v1/object/public/images//genetic.jpg",
          "x_handle": "@alexjtech"
        },
        {
          "id": "d5637dd1-a65d-458d-b421-0319e318c16e",
          "name": "Elon Marks",
          "image_url": "https://{project_id}.supabase.co/storage/v1/object/public/images//genetic.jpg",
          "x_handle": "@elonmarks"
        }
      ],
      "created_at": "2025-04-05T23:14:13.254226+00:00"
    }
  ]
}
```

---
#### Create Petition
```
POST /api/v2/petitions
```
Request Body:
- `title` (string): Petition title
- `hook` (string): Petition hook
- `description` (string): Petition description
- `image_url` (url, optional): Petition image url
- `goal_amount` (number): Petition target $ amount
- `topics` (array, optional): Petition topics
- `status` (string, optional): Petition status ("active" | "funded" | "expired" | "hidden" | "scheduled")
- `scheduled_at`: (string, optional): Petition scheduled time
- `location`: (url, optional): Petition convo url
- `speakers` (array, optional): Associated speakers
- `beneficiaries` (array, optional): Associated beneficiaries
- `tweets` (array, optional): Associated tweets

```json
{
  "title": "Climate Action Initiative",
  "hook": "Join us in pushing for sustainable environmental policies",
  "description": "This petition aims to advocate for stronger climate policies, including carbon emissions reduction, renewable energy investment, and sustainable urban planning. Together, we can make a difference for future generations.",
  "image_url": "https://example-project.supabase.co/storage/v1/object/public/images/climate-action.jpg",
  "goal_amount": 5000,
  "topics": ["environment", "climate", "sustainability", "policy"],
  "status": "active",
  "scheduled_at": "2023-10-15T18:00:00Z",
  "location": "https://meeting-platform.com/climate-discussion",
  "speakers": [
    {
      "name": "Dr. Emma Roberts",
      "image_url": "https://example-project.supabase.co/storage/v1/object/public/images/emma-roberts.jpg",
      "x_handle": "@emmaroberts"
    },
    {
      "name": "Michael Chen",
      "image_url": "https://example-project.supabase.co/storage/v1/object/public/images/michael-chen.jpg",
      "x_handle": "@michaelchen"
    }
  ],
  "beneficiaries": [
    {
      "name": "Environmental Defense Fund",
      "image_url": "https://example-project.supabase.co/storage/v1/object/public/images/edf-logo.jpg",
      "x_handle": "@envdefensefund"
    }
  ],
  "tweets": [
    {
      "url": "https://twitter.com/emmaroberts/status/1234567890",
      "content": "Excited to lead the discussion on climate action next month. Join us!"
    }
  ]
}
```
Response (200 OK):
- Same as request body
---

#### Get Petition Details

```
GET /api/v2/petitions/[id]
```

Path parameters:

- `id` (uuid): Petition ID

Response (200 OK):

```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "b4f82ca1-7768-4bdf-91c2-c4c326499eb8",
    "title": "Climate Action Initiative",
    "hook": "Join us in pushing for sustainable environmental policies",
    "description": "This petition aims to advocate for stronger climate policies, including carbon emissions reduction, renewable energy investment, and sustainable urban planning. Together, we can make a difference for future generations.",
    "image_url": "https://example-project.supabase.co/storage/v1/object/public/images/climate-action.jpg",
    "goal_amount": 5000,
    "current_amount": 3250,
    "total_signatures_count": 87,
    "topics": ["environment", "climate", "sustainability", "policy"],
    "status": "active",
    "scheduled_at": "2023-10-15T18:00:00Z",
    "location": "https://meeting-platform.com/climate-discussion",
    "speakers": [
      {
        "id": "7d9e8f5a-6c2b-4d3e-9a1f-2b5c8e7d6a4b",
        "name": "Dr. Emma Roberts",
        "image_url": "https://example-project.supabase.co/storage/v1/object/public/images/emma-roberts.jpg",
        "x_handle": "@emmaroberts"
      },
      {
        "id": "3a2b1c4d-5e6f-7g8h-9i0j-1k2l3m4n5o6p",
        "name": "Michael Chen",
        "image_url": "https://example-project.supabase.co/storage/v1/object/public/images/michael-chen.jpg",
        "x_handle": "@michaelchen"
      }
    ],
    "beneficiaries": [
      {
        "id": "9o8i7u6y-5t4r-3e2w-1q0p-9o8i7u6y5t4r",
        "name": "Environmental Defense Fund",
        "image_url": "https://example-project.supabase.co/storage/v1/object/public/images/edf-logo.jpg",
        "x_handle": "@envdefensefund"
      }
    ],
    "tweets": [
      {
        "id": "1q2w3e4r-5t6y-7u8i-9o0p-1a2s3d4f5g6h",
        "url": "https://twitter.com/emmaroberts/status/1234567890",
        "content": "Excited to lead the discussion on climate action next month. Join us!"
      }
    ],
    "created_at": "2023-09-01T10:30:15.123456+00:00",
    "updated_at": "2023-09-05T14:22:43.654321+00:00"
  }
}
```

---
#### Update Petition
```
PUT /api/v2/petitions/[id]

```
Path parameters:
- `id` (uuid): Petition ID

Request Body:
- `title` (string): Petition title
- `hook` (string): Petition hook
- `description` (string): Petition description
- `image_url` (url, optional): Petition image url
- `goal_amount` (number): Petition target $ amount
- `topics` (array, optional): Petition topics
- `status` (string, optional): Petition status ("active" | "funded" | "expired" | "hidden" | "scheduled")
- `scheduled_at`: (string, optional): Petition scheduled time
- `location`: (url, optional): Petition convo url
- `speakers` (array, optional): Associated speakers
- `beneficiaries` (array, optional): Associated beneficiaries
- `tweets` (array, optional): Associated tweets

Response (200 OK):
- Same as petition details api
---

#### Submit Draft Petition Data to dLogos

```
POST /api/v2/submit-petition
```

Request Body:

- `name` (string): Name of the person submitting the petition
- `email` (string): Email address of the submitter
- `speakers` (string): Names of proposed speakers
- `facilitators` (string): Names of proposed facilitators
- `topic` (string): Topic of the petition
- `why` (string): Explanation of why this petition matters

Response (200 OK):

```json
{
  "success": true,
  "error": null,
  "data": {
    "message": "Petition submitted successfully"
  }
}
```

---
#### Schedule Petition
```
PUT /api/v2/petitions/[id]
```
Path parameters:
- `id` (uuid): Petition ID

Request Body:
- `scheduled_at` (string, optional): Petition convo schedule time
- `location` (string, optional): Petition convo url

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "updated": true
  }
}
```
---

### Signature Endpoints

#### Get Petition Signatures

```
GET /api/v2/petitions/[id]/signatures
```

Path parameters:

- `id` (uuid): Petition ID

Query parameters:

- `page` (number, optional): Pagination page number
- `limit` (number, optional): Items per page
- `with_comment` (boolean, optional): Filter signatures with comments

Response (200 OK):

```json
{
  "success": true,
  "error": null,
  "data": {
    "signatures": [{
      "id": "5ba9fc53-36ea-426b-94d8-696afb1f5151",
      "signer_id": "277aef4e-e6db-42ee-8e93-5c3f570d300a",
      "comment": "I fully support this initiative!",
      "is_public": true,
      "display_name": "Noah Kim",
      "created_at": "2025-04-30T22:26:11.513106+00:00",
      "profiles": {
        "id": "277aef4e-e6db-42ee-8e93-5c3f570d300a",
        "x_handle": "@noahgreentech",
        "image_url": "https://randomuser.me/api/portraits/men/27.jpg"
      },
      "signer_image": "https://randomuser.me/api/portraits/men/27.jpg",
      "signer_x_handle": "@noahgreentech"
    }],
    "pagination": {
      "total_count": 160,
      "total_pages": 8,
      "current_page": 1,
      "items_per_page": 20
    }
  }
}
```

---
#### Sign Petition
```
POST /api/v2/petitions/[id]/signatures
```
Request Body:
- `signer_id` (uuid, optional): Signer profile ID
- `amount` (number): Pledge $ amount (must be positive or zero)
- `comment` (string, optional): Signature comment
- `is_public` (boolean, optional): Whether signature is public
- `display_name` (string): Display name for signature

Response (200 OK):
- Same as signature details data
---

#### Get Petition Signature details

```
GET api/v2/petitions/[id]/signatures/[signerId]
```

Path parameters:

- `id` (uuid): Petition ID
- `signerId` (uuid): Signer Profile ID

Response (200 OK):

- Same as signature details data

---
#### Update Petition Signature details
```
PUT api/v2/petitions/[id]/signatures/[signerId]
```
Path parameters:
- `id` (uuid): Petition ID
- `signerId` (uuid): Signer Profile ID

Request Body:
- `comment` (string, optional): Signature comment
- `display_name` (string, optional): Display name to sign with
- `amount` (number, optional): Pledge $ amount (must be positive or zero)
- `signature_id` (uuid, optional): Signature ID

Response (200 OK):
- Same as signature details data
---

#### Feature a signature

```
POST api/v2/signatures/[id]/feature
```

Path parameters:

- `id` (uuid): Signature ID

Response (200 OK):

```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "5ba9fc53-36ea-426b-94d8-696afb1f5151",
    "is_featured": true
  }
}
```

---
#### Get likes details of a signature
```
GET api/v2/signatures/[id]/likes
```
Path parameters:
- `id` (uuid): Signature ID

Request Body:
- `profile_id` (uuid, optional): Profile ID to get liked status

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "total_likes": 377
  }
}
```
---

#### Like a signature

```
POST api/v2/signatures/[id]/likes
```

Path parameters:

- `id` (uuid): Signature ID

Response (200 OK):

```json
{
  "success": true,
  "error": null,
  "data": {
    "like_id": "5ba9fc53-36ea-426b-94d8-696afb1f5151"
  }
}
```

---
#### Unlike a signature
```
DELETE api/v2/signatures/[id]/likes
```
Path parameters:
- `id` (uuid): Signature ID

Response (200 OK):
```json
{}
```
---

### Authentication Endpoints

#### Authenticate users via supabase (Action-Based)

```
POST /api/v2/auth
```

**Authentication Actions:**
1. `shallow_to_deep_twitter`: Shallow logged-in users trying to deep login with Twitter
2. `deep_login_twitter`: New users trying to deep login with Twitter
3. `shallow_login_email`: New users trying to shallow login with email
4. `deep_login_email`: New users trying to deep login with email

**Request Body:**

- `action` (string): Authentication action - one of: `"shallow_to_deep_twitter"`, `"deep_login_twitter"`, `"shallow_login_email"`, `"deep_login_email"`
- `id` (uuid, conditional): Profile ID - **required** for `shallow_to_deep_twitter`
- `email` (string, conditional): User email address - **required** for `deep_login_twitter`, `shallow_login_email`, and `deep_login_email`
- `x_handle` (string, conditional): Twitter handle - **required** for `shallow_to_deep_twitter` and `deep_login_twitter`
- `supabase_user_id` (uuid, conditional): Supabase user ID - **required** for `deep_login_email`, **must be null** for `shallow_login_email`, optional for other actions
- `first_name` (string, optional): User's first name
- `last_name` (string, optional): User's last name
- `image_url` (string, optional): URL to user's profile image

**Authentication Requirements:**
- All actions require valid Supabase authentication (JWT token in Authorization header)
- Twitter actions verify the authenticated user's Twitter handle matches the provided `x_handle`
- Email actions verify the authenticated user's email matches the provided `email`
- Profile ownership is verified for `shallow_to_deep_twitter` action

**Example Request (Shallow to Deep Twitter):**
```json
{
  "action": "shallow_to_deep_twitter",
  "id": "9a75054d-f6d4-4963-8ffe-dde7b795f5a6",
  "x_handle": "@johndoe",
  "supabase_user_id": "31ad67d4-5913-4b35-9353-e1ea2a608e56",
  "first_name": "John",
  "last_name": "Doe",
  "image_url": "https://example.com/avatar.jpg"
}
```

**Example Request (Deep Login Twitter):**
```json
{
  "action": "deep_login_twitter",
  "x_handle": "@johndoe",
  "email": "john@example.com",
  "supabase_user_id": "31ad67d4-5913-4b35-9353-e1ea2a608e56",
  "first_name": "John",
  "last_name": "Doe",
  "image_url": "https://example.com/avatar.jpg"
}
```

**Example Request (Shallow Login Email):**
```json
{
  "action": "shallow_login_email",
  "email": "john@example.com",
  "first_name": "John",
  "last_name": "Doe",
  "image_url": "https://example.com/avatar.jpg"
}
```

**Example Request (Deep Login Email):**
```json
{
  "action": "deep_login_email",
  "email": "john@example.com",
  "supabase_user_id": "31ad67d4-5913-4b35-9353-e1ea2a608e56",
  "first_name": "John",
  "last_name": "Doe",
  "image_url": "https://example.com/avatar.jpg"
}
```

Response (200 OK):

```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "9a75054d-f6d4-4963-8ffe-dde7b795f5a6",
    "supabase_user_id": "31ad67d4-5913-4b35-9353-e1ea2a608e56",
    "dynamic_user_id": null,
    "first_name": null,
    "last_name": null,
    "x_handle": null,
    "email": "example-user@gmail.com",
    "bio": null,
    "image_url": null,
    "website": null,
    "created_at": "2025-05-05T23:10:29.014283+00:00",
    "updated_at": "2025-05-05T23:10:29.014283+00:00",
    "is_public": false,
    "username": null,
    "research": null
  }
}
```

#### Authenticate users via dynamic

```
POST /api/v2/auth/web3
```

Use cases:
1. No logged-in users trying to deep login with wallets
2. Web3 deep logged-in users trying to verify emails

Request Body:

- `id` (uuid, optional): Profile ID
- `email` (string, optional): User email address
- `dynamic_user_id` (uuid): Dynamic user ID

Response (200 OK):

```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "9a75054d-f6d4-4963-8ffe-dde7b795f5a6",
    "supabase_user_id": "31ad67d4-5913-4b35-9353-e1ea2a608e56",
    "dynamic_user_id": null,
    "first_name": null,
    "last_name": null,
    "x_handle": null,
    "email": "example-user@gmail.com",
    "bio": null,
    "image_url": null,
    "website": null,
    "created_at": "2025-05-05T23:10:29.014283+00:00",
    "updated_at": "2025-05-05T23:10:29.014283+00:00",
    "is_public": false,
    "username": null,
    "research": null
  }
}
```

---
#### Generate JWT
```
POST /api/v2/generate-jwt
```
Request Body:
- `email` (string): User email address
- `dynamic_user_id` (string): Dynamic authenticated user id

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
      "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6InhAZ21haWwuY29tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDY0ODYyOTYsImV4cCI6MTc0NjQ5MDQ5Nn0.MSjLTbxgUsXNkJ-aTdPEQg5KzWIjF2cnsZ9O6-1dT-4"
  }
}
```
---

### Profile Endpoints

#### Link twitter

```
PUT /api/v2/profiles
```

Request Body:

- `id` (uuid): Profile ID
- `x_handle` (string): Twitter handle
- `email` (string): Primary email of the Twitter handle on X platform
- `supabase_user_id` (uuid, optional): Supabase user ID
- `image_url` (string, optional): URL to user's profile image

Response (200 OK):

```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "9a75054d-f6d4-4963-8ffe-dde7b795f5a6",
    "supabase_user_id": "31ad67d4-5913-4b35-9353-e1ea2a608e56",
    "dynamic_user_id": null,
    "first_name": null,
    "last_name": null,
    "x_handle": null,
    "email": "example-user@gmail.com",
    "bio": null,
    "image_url": null,
    "website": null,
    "created_at": "2025-05-05T23:10:29.014283+00:00",
    "updated_at": "2025-05-05T23:10:29.014283+00:00",
    "is_public": false,
    "username": null,
    "research": null
  }
}
```

---
#### Claim public profiles
```
POST /api/v2/profiles/claim
```
Request Body:
- `profile_id` (uuid): Profile ID

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "message": "Profile claimed successfully",
    "profile": {
      "id": "9a75054d-f6d4-4963-8ffe-dde7b795f5a6",
    "supabase_user_id": "31ad67d4-5913-4b35-9353-e1ea2a608e56",
    "dynamic_user_id": null,
    "first_name": null,
    "last_name": null,
    "x_handle": null,
    "email": "example-user@gmail.com",
    "bio": null,
    "image_url": null,
    "website": null,
    "created_at": "2025-05-05T23:10:29.014283+00:00",
    "updated_at": "2025-05-05T23:10:29.014283+00:00",
    "is_public": false,
    "username": null,
    "research": null
    }
  }
}
```
---

### [Temporary] Research public profiles with twitter handles

```
POST /api/v2/profiles/research/[profileId]
```

Path parameters:

- `profileId`

Response (200 OK):

```json
{
  "success": true,
  "error": null,
  "data": {
    "research": {
      "background": "Sam Altman is an American entrepreneur, investor, and programmer. He is best known as the CEO of OpenAI, a research organization focused on artificial intelligence. Previously, Sam was the president of Y Combinator, a prestigious start-up accelerator that has backed notable companies like Airbnb, Dropbox, and Stripe.",
      "notable_work": [
        {
          "title": "OpenAI",
          "description": "An AI research and deployment company with a mission to ensure that artificial general intelligence (AGI) benefits all of humanity.",
          "date": "2019-Present",
          "url": "https://www.openai.com/"
        },
        {
          "title": "Y Combinator",
          "description": "Sam Altman served as the president of Y Combinator, where he played a significant role in scaling the accelerator's impact on the startup ecosystem.",
          "date": "2014-2019",
          "url": "https://www.ycombinator.com/"
        }
      ],
      "content_created": [
        {
          "type": "Blog post",
          "title": "Moore's Law for Everything",
          "description": "A post exploring how similar principles to Moore's Law could be applied to different areas of the economy to accelerate progress.",
          "date": "2021-03-16",
          "url": "https://moores.samaltman.com/"
        },
        {
          "type": "Blog post",
          "title": "Hard startups",
          "description": "Sam Altman's thoughts on why building startups is so challenging and what can be done to improve the odds of success.",
          "date": "2018-02-23",
          "url": "http://blog.samaltman.com/hard-startups"
        }
      ],
      "podcast_appearances": [
        {
          "podcast_name": "a16z Podcast",
          "episode_title": "AI and the Future of Humanity",
          "description": "Sam Altman discusses the potential impacts of AI on society and how we can prepare for a future with advanced AI.",
          "date": "2022-07-14",
          "url": "https://a16z.com/2022/07/14/ai-and-the-future-of-humanity/"
        },
        {
          "podcast_name": "Lex Fridman Podcast",
          "episode_title": "Sam Altman: OpenAI",
          "description": "An interview with Sam Altman discussing his work at OpenAI and the ethical considerations of artificial intelligence.",
          "date": "2021-11-18",
          "url": "https://lexfridman.com/sam-altman/"
        }
      ],
      "videos": [
        {
          "platform": "YouTube",
          "title": "Sam Altman – Being a Great CEO",
          "description": "Lecture by Sam Altman on what it takes to be a successful CEO and key lessons from his experiences.",
          "date": "2021-02-11",
          "url": "https://www.youtube.com/watch?v=bLI1AeKAnbA"
        },
        {
          "platform": "YouTube",
          "title": "Conversation with Sam Altman on AI",
          "description": "A deep dive into AI, entrepreneurship, and the future of technology with insights from Sam.",
          "date": "2023-04-05",
          "url": "https://www.youtube.com/watch?v=c9U2qKE5LzU"
        }
      ],
      "social_media_presence": [
        {
          "platform": "Twitter",
          "username": "@sama",
          "url": "https://twitter.com/sama",
          "follower_count": 1340000
        }
      ],
      "recent_work": [
        {
          "title": "GPT-4 Launch",
          "description": "OpenAI launched the next iteration of their AI language model, GPT-4, which includes new improvements in language understanding and generation.",
          "date": "2023-02-23",
          "url": "https://www.openai.com/research/gpt-4"
        },
        {
          "title": "OpenAI Codex",
          "description": "Introduction of OpenAI Codex, a powerful new AI system that can translate natural language to code.",
          "date": "2022-08-10",
          "url": "https://openai.com/research/codex/"
        }
      ]
    },
    "ai_updated_at": "2025-05-05T23:20:16.566Z",
    "is_fresh": true
  }
}
```

### Podcasts

#### List Podcasts
```
GET /api/v2/podcasts
```

**Hybrid API**: Combines Taddy API data with local database for podcast search and listing.

Query parameters:
- `search` (string, optional): Search for podcasts by name
- `slug` (string, optional): Get specific podcast by slug
- `page` (number, optional): Page number (default: 1)
- `limit` (number, optional): Items per page (default: 20)
- `sortBy` (string, optional): Sort order - "popularity", "recent", "alphabetical" (default: "popularity")

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "podcasts": [
      {
        "id": "da7fc7d6-9a2b-423c-abbe-9dc32cdf7def",
        "name": "The Joe Rogan Experience",
        "slug": "the-joe-rogan-experience",
        "description": "The Joe Rogan Experience podcast is a long form conversation hosted by comedian Joe Rogan...",
        "categories": ["Comedy", "Society & Culture"],
        "image_url": "https://example.com/podcast.jpg",
        "total_episodes_count": 2156,
        "itunes_id": 360084272,
        "created_at": "2023-10-15T10:30:00Z",
        "updated_at": "2023-10-15T10:30:00Z",
        "top_nominees": [
          {
            "id": "nom-uuid-1",
            "podcast_id": "da7fc7d6-9a2b-423c-abbe-9dc32cdf7def",
            "nominator_id": "user-uuid-1",
            "x_handle": "@elonmusk",
            "why_nominated": "Would love to hear his insights on technology and space exploration",
            "status": "accepted",
            "vote_count": 3247,
            "nominee_profile": {
              "id": "profile-uuid-1",
              "first_name": "Elon",
              "last_name": "Musk",
              "name": "Elon Musk",
              "x_handle": "@elonmusk",
              "bio": "CEO of Tesla and SpaceX",
              "image_url": "https://example.com/elon.jpg",
              "email": "elon@example.com",
              "created_at": "2023-10-15T10:30:00Z",
              "updated_at": "2023-10-15T10:30:00Z"
            },
            "nominator_profile": {
              "id": "user-uuid-1",
              "first_name": "John",
              "last_name": "Smith",
              "name": "John Smith",
              "x_handle": "@johnsmith",
              "image_url": "https://example.com/avatar.jpg",
              "email": "john@example.com",
              "created_at": "2023-10-15T10:30:00Z",
              "updated_at": "2023-10-15T10:30:00Z"
            },
            "votes": [
              {
                "id": "vote-uuid-1",
                "voter_id": "user-uuid-2",
                "voter_first_name": "John",
                "voter_last_name": "Smith",
                "voter_x_handle": "@johnsmith",
                "voter_image_url": "https://example.com/john.jpg",
                "created_at": "2023-10-15T11:00:00Z"
              }
            ],
            "created_at": "2023-10-15T10:30:00Z",
            "updated_at": "2023-10-15T10:30:00Z"
          }
        ],
        "followers_count": 15420
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 100
    }
  }
}
```

---

#### Get Podcast by Slug
```
GET /api/v2/podcasts?slug=[slug]
```

Returns single podcast with episodes data populated.

Query parameters:
- `slug` (string, required): Podcast slug

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "podcast": {
      "id": "da7fc7d6-9a2b-423c-abbe-9dc32cdf7def",
      "name": "The Joe Rogan Experience",
      "slug": "the-joe-rogan-experience",
      "description": "Long form conversations...",
      "categories": ["Comedy", "Society & Culture"],
      "image_url": "https://example.com/podcast.jpg",
      "total_episodes_count": 2156,
      "itunes_id": 360084272,
      "created_at": "2023-10-15T10:30:00Z",
      "updated_at": "2023-10-15T10:30:00Z",
      "top_nominees": [...],
      "followers_count": 15420,
      "episodes": [
        {
          "id": "episode-uuid",
          "podcast_id": "da7fc7d6-9a2b-423c-abbe-9dc32cdf7def",
          "name": "Episode Title",
          "description": "Episode description",
          "date_published": 1640995200,
          "duration": 3600,
          "audio_url": "https://example.com/audio.mp3",
          "image_url": "https://example.com/episode.jpg",
          "created_at": "2024-01-20T12:00:00Z",
          "updated_at": "2024-01-20T12:00:00Z"
        }
      ]
    }
  }
}
```

---

#### Get Podcast Nominations
```
GET /api/v2/podcasts/[id]/nominations
```

Path parameters:
- `id` (uuid): Podcast UUID

Query parameters:
- `page` (number, optional): Page number (default: 1)
- `limit` (number, optional): Items per page (default: 20)
- `status` (string, optional): Filter by status - "appeared" or "accepted"

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "nominations": [
      {
        "id": "nom-uuid-1",
        "podcast_id": "da7fc7d6-9a2b-423c-abbe-9dc32cdf7def",
        "nominator_id": "user-uuid-1",
        "x_handle": "@elonmusk",
        "why_nominated": "Would love to hear his insights on technology and space exploration",
        "status": "accepted",
        "vote_count": 247,
        "nominee_profile": {
          "id": "profile-uuid-1",
          "first_name": "Elon",
          "last_name": "Musk",
          "name": "Elon Musk",
          "x_handle": "@elonmusk",
          "bio": "CEO of Tesla and SpaceX",
          "image_url": "https://example.com/elon.jpg",
          "email": "elon@example.com",
          "created_at": "2023-10-15T10:30:00Z",
          "updated_at": "2023-10-15T10:30:00Z"
        },
        "nominator_profile": {
          "id": "user-uuid-1",
          "first_name": "John",
          "last_name": "Smith",
          "name": "John Smith",
          "x_handle": "@johnsmith",
          "image_url": "https://example.com/avatar.jpg",
          "email": "john@example.com",
          "created_at": "2023-10-15T10:30:00Z",
          "updated_at": "2023-10-15T10:30:00Z"
        },
        "votes": [...],
        "created_at": "2023-10-15T10:30:00Z",
        "updated_at": "2023-10-15T10:30:00Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 50
    }
  }
}
```

---

#### Create Podcast Nomination
```
POST /api/v2/podcasts/[id]/nominations
```

Path parameters:
- `id` (uuid): Podcast UUID

Request Body:
```json
{
  "x_handle": "@elonmusk",
  "why_nominated": "Would love to hear his insights on technology and space exploration",
  "status": "accepted"
}
```

Response (201 Created):
```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "nom-uuid-1",
    "podcast_id": "da7fc7d6-9a2b-423c-abbe-9dc32cdf7def",
    "nominator_id": "user-uuid-1",
    "x_handle": "@elonmusk",
    "why_nominated": "Would love to hear his insights on technology and space exploration",
    "status": "accepted",
    "created_at": "2023-10-15T10:30:00Z",
    "updated_at": "2023-10-15T10:30:00Z"
  }
}
```

---

#### Vote on Podcast Nomination
```
POST /api/v2/podcast-nomination/[id]/votes
```

Path parameters:
- `id` (uuid): Nomination UUID

Response (201 Created):
```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "vote-uuid-1",
    "nomination_id": "nom-uuid-1",
    "voter_id": "user-uuid-2",
    "created_at": "2023-10-15T11:00:00Z"
  }
}
```

---

#### Remove Vote from Nomination
```
DELETE /api/v2/podcast-nomination/[id]/votes
```

Path parameters:
- `id` (uuid): Nomination UUID

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "message": "Vote removed successfully"
  }
}
```

---

#### Update Vote Comment
```
PUT /api/v2/podcast-nomination/[id]/votes
```

Path parameters:
- `id` (uuid): Nomination UUID

Request Body:
```json
{
  "comment": "I think this guest would bring incredible insights about AI and the future of technology. Their experience leading major tech companies would provide valuable perspectives."
}
```

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "vote-uuid-123",
    "nomination_id": "nomination-uuid-456",
    "voter_id": "user-uuid-789",
    "comment": "I think this guest would bring incredible insights about AI and the future of technology. Their experience leading major tech companies would provide valuable perspectives.",
    "created_at": "2024-01-27T10:30:00Z",
    "updated_at": "2024-01-27T10:35:00Z"
  }
}
```

**Requirements:**
- User must be authenticated
- User must have already voted for the nomination
- Comment is optional and can be up to 1000 characters

---

#### Get Recent Nominations
```
GET /api/v2/podcast-nomination
```

Query parameters:
- `limit` (number, optional): Items per page (default: 18, max: 100)

Response (200 OK):
```json
{
  "success": true,
  "error": null,
  "data": [
    {
      "id": "nom-uuid-1",
      "podcast_id": "da7fc7d6-9a2b-423c-abbe-9dc32cdf7def",
      "nominator_id": "user-uuid-1",
      "x_handle": "@elonmusk",
      "why_nominated": "Would love to hear his insights on technology and space exploration",
      "status": "accepted",
      "vote_count": 247,
      "nominee_profile": {
        "id": "profile-uuid-1",
        "first_name": "Elon",
        "last_name": "Musk",
        "name": "Elon Musk",
        "x_handle": "@elonmusk",
        "bio": "CEO of Tesla and SpaceX",
        "image_url": "https://example.com/elon.jpg",
        "email": "elon@example.com",
        "created_at": "2023-10-15T10:30:00Z",
        "updated_at": "2023-10-15T10:30:00Z"
      },
      "nominator_profile": {
        "id": "user-uuid-1",
        "first_name": "John",
        "last_name": "Smith",
        "name": "John Smith",
        "x_handle": "@johnsmith",
        "image_url": "https://example.com/avatar.jpg",
        "email": "john@example.com",
        "created_at": "2023-10-15T10:30:00Z",
        "updated_at": "2023-10-15T10:30:00Z"
      },
      "nominator_name": "John Smith",
      "nominator_x_handle": "@johnsmith",
      "nominator_image_url": "https://example.com/avatar.jpg",
      "podcast_name": "The Joe Rogan Experience",
      "podcast_slug": "the-joe-rogan-experience",
      "podcast_image_url": "https://example.com/podcast.jpg",
      "created_at": "2023-10-15T10:30:00Z",
      "updated_at": "2023-10-15T10:30:00Z"
    }
  ]
}
```

---

#### Favorite/Unfavorite Podcast
```
POST /api/v2/podcasts/[id]/favorites
DELETE /api/v2/podcasts/[id]/favorites
```

Path parameters:
- `id` (uuid): Podcast UUID

Response (201 Created / 200 OK):
```json
{
  "success": true,
  "error": null,
  "data": {
    "id": "fav-uuid-1",
    "podcast_id": "da7fc7d6-9a2b-423c-abbe-9dc32cdf7def",
    "profile_id": "user-uuid-1",
    "created_at": "2023-10-15T11:00:00Z"
  }
}
```

---

#### Get User's Favorite Podcasts
```
GET /api/v2/podcast-favorites/[userId]
```

Path parameters:
- `userId` (uuid): User profile UUID

Query parameters:
- `page`
