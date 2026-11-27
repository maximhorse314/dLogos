# System Architecture

## Overview

dLogos follows a modern web application architecture based on Next.js, utilizing server-side rendering and API routes for a comprehensive petition platform.

## Architecture Diagram

```
┌─────────────────────────────────────────────┐
│                    Client                   │
│   (Next.js, React, TailwindCSS, shadcn/ui)  │
└───────────────────┬─────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────┐
│              Next.js Server                 │
│                                             │
│  ┌─────────────┐         ┌──────────────┐   │
│  │    Pages    │         │  API Routes  │   │
│  └─────────────┘         └──────────────┘   │
└───────────────────┬─────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────┐
│               Data Layer                    │
│                                             │
│  ┌─────────────┐         ┌──────────────┐   │
│  │  Supabase   │         │  Validation  │   │
│  │   Client    │         │   Schemas    │   │
│  └─────────────┘         └──────────────┘   │
└───────────────────┬─────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────┐
│              Supabase Backend               │
│                                             │
│  ┌─────────────┐         ┌──────────────┐   │
│  │  PostgreSQL │         │     Auth     │   │
│  │  Database   │         │    Service   │   │
│  └─────────────┘         └──────────────┘   │
└─────────────────────────────────────────────┘
```

## Core Technologies

- **Frontend**:
  - React for component-based UI
  - Next.js for server-side rendering and routing
  - TailwindCSS for utility-first styling
  - shadcn/ui for UI component library

- **Backend**:
  - Next.js API routes for serverless functions
  - Supabase for database, authentication, and storage
  - TypeScript for type safety

- **Data Validation**:
  - Zod for schema validation

## Key Design Patterns

### 1. Component-Based Architecture

UI elements are broken down into reusable components, organized by feature and function. This promotes code reuse and maintainability.

### 2. Server-Side Rendering (SSR)

Next.js provides server-side rendering capabilities, improving:
- SEO performance
- Initial page load speed
- Content security

### 3. API-First Design

Backend functionality is exposed through consistent API endpoints that follow standardized response formats.

### 4. Separation of Concerns

The application separates:
- UI Components (presentation layer)
- API Routes (service layer)
- Data Access (data layer)

## Authentication Flow

Refer to `./features/AUTHENTICATION.md`

## Petition Creation Flow
Gated by @dlogos.xyz accounts for now

1. User fills out petition details
2. Client-side validation with Zod
3. API request to create petition
4. Server-side validation
5. Database transaction to create petition and related entities
6. Response with created petition data

## Signature Flow

1. User initiates petition signing
2. Authentication check (if not deep or shallow login, collect user information and trigger shallow login)
3. Signature submission to API
4. Validation and duplicate check
5. Database transaction to record signature
6. Update petition signature count
7. Return success response

## Profiles Flow

### Overview

The platform manages user profiles with a distinction between public profiles and user-claimed profiles.

### Public Profiles

- Public profiles are stored in the `profiles` and `reserved_profiles` tables
- These profiles represent potential users who haven't yet claimed their account
- Each public profile can have a Twitter handle association

### Profile Claiming

- Deep logged in users can claim public profiles
- Claiming is based on matching Twitter handles
- When a user claims a profile:
  - The public profile data is merged with the user's account
  - The profile is removed from the public profiles pool

### Profile Management

- Deep logged in users can update their profile information:
  - First name and last name
  - Avatar/profile picture
  - Bio and other personal details
  - Social media links
- Users can link or unlink Twitter accounts
  - Users can unlink a Twitter account but must maintain at least one verification method

### Security Considerations

- Profile claiming requires deep authentication
- Twitter handle verification ensures users can only claim profiles that match their identity
- Changes to profile information are logged for security audit purposes

## Data Model

The application's core data model revolves around:

- **Petition**:
```js
export interface Petition {
  id: string;
  title: string;
  hook?: string;
  description: string;
  image_url: string;
  current_amount: number;
  goal_amount: number;  
  creator_id: string;
  creator_name?: string;
  creator_image?: string;
  creator_handle?: string;
  status: "active" | "funded" | "expired" | "hidden";
  topics?: string[];
  tweets?: Tweet[];
  speakers?: PetitionSpeaker[];
  backers?: PetitionBacker[];
  beneficiaries?: PetitionBeneficiary[];
  signatures?: PetitionSignature[];
  featured_signatures?: PetitionSignature[];
  creator?: Profile;
  total_signatures_count?: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
  scheduled_at?: string;
  location?: string;
}
```
- **Signature**:
```js
export interface PetitionSignature {
  id: string;
  petition_id: string;
  signer_id: string;
  signer_name?: string;
  signer_image?: string;
  signer_x_handle?: string;
  amount: number;
  comment?: string;
  display_name?: string;
  is_public: boolean;
  notify_event?: boolean;
  is_featured: boolean;
  created_at: string;
  updated_at: string;
}
```
- **Profile**:
```js
export interface Profile {
  id: string;
  supabase_user_id: string;
  dynamic_user_id?: string;
  first_name?: string;
  last_name?: string;
  x_handle?: string;
  email?: string;
  bio?: string;
  image_url?: string;
  website?: string;
  created_at: string;
  updated_at: string;
  is_public?: boolean;
  reserved_x_handle?: string;
  username?: string;
  bio_source?: "manual" | "ai";
  ai_research?: any;
  ai_updated_at?: string;
  research?: any;
}
```
- **Speaker**:
```js
export interface PetitionSpeaker {
  id: string;
  petition_id?: string;
  name: string;
  bio: string;
  image_url?: string;
  background?: string;
  relevance?: string;
  x_handle?: string;
  has_responded?: boolean;
}
```
- **Beneficiary**:
```js
export interface PetitionBeneficiary {
  id: string;
  petition_id?: string;
  name: string;
  description: string;
  image_url?: string;
  x_handle?: string;
  quote?: string; // S-TODO-1: check the schema
}
```
- **Baker**:
```js
export interface PetitionBacker {
  id: string;
  petition_id?: string;
  name: string;
  email: string;
  amount: number;
  comment?: string;
  created_at: string;
  x_handle?: string;
}
```
- **Tweet**:
```js
export interface Tweet {
  id: string;
  petition_id: string;
  tweet_id: string;
  username: string;
  content: string;
  created_at: string;
}
```

## Performance Considerations

- Static site generation for static pages
- Server-side rendering for dynamic content
- Client-side data fetching for interactive elements
- Pagination for large data sets
- Optimized image loading
- Component-level code splitting 
