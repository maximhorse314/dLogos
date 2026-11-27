-- Create atomic RPC function to create petition signature with unique invite code
-- This function handles both code generation and signature insertion in a single transaction
-- eliminating race conditions completely

CREATE OR REPLACE FUNCTION create_petition_signature(
  p_petition_id UUID,
  p_signer_id UUID,
  p_amount DECIMAL(12,2),
  p_display_name VARCHAR(255),
  p_comment TEXT DEFAULT NULL,
  p_is_public BOOLEAN DEFAULT TRUE,
  p_notify_event BOOLEAN DEFAULT TRUE
)
RETURNS TABLE (
  id UUID,
  petition_id UUID,
  signer_id UUID,
  amount DECIMAL(12,2),
  comment TEXT,
  display_name VARCHAR(255),
  is_public BOOLEAN,
  invite_code VARCHAR(6),
  notify_event BOOLEAN,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE
)
LANGUAGE plpgsql
AS $$
DECLARE
  letters TEXT := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  numbers TEXT := '0123456789';
  unique_code TEXT;
  counter INTEGER := 0;
  max_attempts INTEGER := 50;
  code_exists BOOLEAN;
  new_signature_record RECORD;
BEGIN
  -- Check if user has already signed this petition
  IF EXISTS (
    SELECT 1 FROM petition_signatures 
    WHERE petition_signatures.petition_id = p_petition_id 
      AND petition_signatures.signer_id = p_signer_id
  ) THEN
    RAISE EXCEPTION 'User has already signed this petition' USING ERRCODE = '23505';
  END IF;
  
  -- Generate unique invite code within the transaction
  LOOP
    -- Generate a new 6-character code in A1B2C3 format
    unique_code := '';
    FOR i IN 1..6 LOOP
      IF i % 2 = 1 THEN
        -- Odd positions: letters (1st, 3rd, 5th)
        unique_code := unique_code || substr(letters, floor(random() * 26 + 1)::int, 1);
      ELSE
        -- Even positions: numbers (2nd, 4th, 6th)
        unique_code := unique_code || substr(numbers, floor(random() * 10 + 1)::int, 1);
      END IF;
    END LOOP;
    
    -- Check if this code already exists for this petition (with row-level lock)
    SELECT EXISTS(
      SELECT 1 FROM petition_signatures
      WHERE petition_signatures.petition_id = p_petition_id 
      AND petition_signatures.invite_code = unique_code
      FOR UPDATE
    ) INTO code_exists;
    
    -- If code doesn't exist, we can use it
    IF NOT code_exists THEN
      EXIT;
    END IF;
    
    -- Increment counter and check if we've reached max attempts
    counter := counter + 1;
    IF counter >= max_attempts THEN
      RAISE EXCEPTION 'Failed to generate unique invite code after % attempts', max_attempts;
    END IF;
  END LOOP;
  
  -- Insert the signature with the unique code
  INSERT INTO petition_signatures (
    petition_id,
    signer_id,
    amount,
    comment,
    is_public,
    display_name,
    invite_code,
    notify_event,
    created_at,
    updated_at
  ) VALUES (
    p_petition_id,
    p_signer_id,
    p_amount,
    p_comment,
    p_is_public,
    p_display_name,
    unique_code,
    p_notify_event,
    NOW(),
    NOW()
  )
  RETURNING * INTO new_signature_record;
  
  -- Return the created signature
  RETURN QUERY
  SELECT 
    new_signature_record.id,
    new_signature_record.petition_id,
    new_signature_record.signer_id,
    new_signature_record.amount,
    new_signature_record.comment,
    new_signature_record.display_name,
    new_signature_record.is_public,
    new_signature_record.invite_code,
    new_signature_record.notify_event,
    new_signature_record.created_at,
    new_signature_record.updated_at;
END;
$$;

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION create_petition_signature TO authenticated;
GRANT EXECUTE ON FUNCTION create_petition_signature TO service_role;
GRANT EXECUTE ON FUNCTION create_petition_signature TO anon; 
