-- Add is_public column to profiles table
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT FALSE;

-- Add username column to profiles table for customizable profile URLs
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS username VARCHAR(255) UNIQUE;

-- Add research JSONB column to profiles table for storing research data
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS research JSONB;

-- Create index on username for faster lookups
CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles(username);

-- Create index on is_public for faster lookups
CREATE INDEX IF NOT EXISTS idx_profiles_is_public ON profiles(is_public);

-- Create index on x_handle for faster lookups
CREATE INDEX IF NOT EXISTS idx_profiles_x_handle ON profiles(x_handle);

-- Add relationship between petition_speakers and profiles
ALTER TABLE petition_speakers ADD COLUMN IF NOT EXISTS profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL;
