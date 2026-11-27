-- Create reserved_profiles table to store information about reserved profiles
CREATE TABLE IF NOT EXISTS reserved_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    first_name VARCHAR(255),
    last_name VARCHAR(255),
    x_handle VARCHAR(255) UNIQUE,
    bio TEXT,
    image_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ai_research JSONB,
    ai_updated_at TIMESTAMP WITH TIME ZONE
);

-- Create index on x_handle for faster lookups
CREATE INDEX IF NOT EXISTS idx_reserved_profiles_x_handle ON reserved_profiles(x_handle);
