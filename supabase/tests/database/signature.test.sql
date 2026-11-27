-- Begin transaction to allow rollback at end
BEGIN;

-- Plan the tests
SELECT plan(4);

-- Test 1: Create a test profile for our petition creator and signer
INSERT INTO public.profiles (id, first_name, last_name, email)
VALUES 
  ('11111111-1111-1111-1111-111111111111', 'Test', 'Creator', 'creator@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'Test', 'Signer', 'signer@example.com');

-- Test 2: Verify profiles were created
SELECT ok(
  EXISTS(SELECT 1 FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111'),
  'Creator profile should exist'
);

-- Test 3: Create a new petition
INSERT INTO public.petitions (
  id, 
  title, 
  hook, 
  description, 
  image_url, 
  goal_amount, 
  creator_id,
  status
)
VALUES (
  '33333333-3333-3333-3333-333333333333',
  'Test Petition',
  'This is a test petition hook',
  'This is a detailed description of the test petition',
  'https://example.com/image.jpg',
  1000.00,
  '11111111-1111-1111-1111-111111111111',
  'active'
);

-- Test 4: Verify petition was created
SELECT ok(
  EXISTS(SELECT 1 FROM public.petitions WHERE id = '33333333-3333-3333-3333-333333333333'),
  'Petition should exist'
);

-- Test 5: Create a new signature with empty comment
INSERT INTO public.petition_signatures (
  id,
  petition_id,
  signer_id,
  amount,
  comment,
  display_name,
  is_public
)
VALUES (
  '44444444-4444-4444-4444-444444444444',
  '33333333-3333-3333-3333-333333333333',
  '22222222-2222-2222-2222-222222222222',
  50.00,
  NULL,
  'Test Signer',
  true
);

-- Test 6: Verify signature was created with empty comment
SELECT is(
  (SELECT comment FROM public.petition_signatures WHERE id = '44444444-4444-4444-4444-444444444444'),
  NULL,
  'Signature should have NULL comment'
);

-- Test 7: Update the signature with a comment
UPDATE public.petition_signatures
SET comment = 'This is a test comment'
WHERE id = '44444444-4444-4444-4444-444444444444';

-- Test 8: Verify signature was updated with comment
SELECT is(
  (SELECT comment FROM public.petition_signatures WHERE id = '44444444-4444-4444-4444-444444444444'),
  'This is a test comment',
  'Signature should have updated comment'
);

-- Finish the test plan
SELECT * FROM finish();

-- Roll back the transaction
ROLLBACK;
