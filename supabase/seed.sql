-- Disable triggers to prevent unwanted side effects during seeding
ALTER TABLE profiles DISABLE TRIGGER handle_x_profile_lookup_trigger;
ALTER TABLE profiles DISABLE TRIGGER update_profiles_username_trigger;
ALTER TABLE petitions DISABLE TRIGGER trigger_set_petition_slug;
ALTER TABLE petitions DISABLE TRIGGER trigger_update_petition_slug;

-- First, clear all existing data from related tables
-- Delete in order to respect foreign key constraints
DELETE FROM feedbacks;
DELETE FROM petition_signatures;
DELETE FROM petition_backers;
DELETE FROM petition_beneficiaries;
DELETE FROM petition_speakers;
DELETE FROM speaker_favorites;
DELETE FROM tweets;
DELETE FROM petitions;
-- Delete podcast-related tables in correct order
DELETE FROM podcast_nomination_votes;
DELETE FROM podcast_favorites;
DELETE FROM podcast_episodes;
DELETE FROM podcasts;
DELETE FROM profiles;
-- reserved_profiles was dropped in migration 20260610100016; seed data moved to profiles.

-- Insert reserved speaker profiles (formerly in reserved_profiles).
-- ON CONFLICT DO NOTHING: the profiles block below duplicates some handles.
INSERT INTO profiles (first_name, last_name, x_handle, bio, image_url, x_follower_count, profile_type, node_type)
VALUES
    ('Elon', 'Musk', '@elonmusk', 'CEO of Tesla and SpaceX, founder of The Boring Company and Neuralink.', 'https://pbs.twimg.com/profile_images/1893803697185910784/Na5lOWi5.jpg', 215000000, 'reserved', 'kol'),
    ('Melinda', 'French Gates', '@melindagates', 'Philanthropist, businesswoman, author, & advocate for women & girls. Founder of @pivotalventures. Co-founder of the @gatesfoundation. Proud Mom & Nonna ❤️', 'https://pbs.twimg.com/profile_images/1884422543748022272/bPcXYlkB.jpg', 2449362, 'reserved', 'kol'),
    ('Shiro', 'Honda', '@shirohonda64301', 'Creator of Ethereum, writer and co-founder of Bitcoin Magazine.', 'https://pbs.twimg.com/profile_images/1911933759483486208/ZOkGq2E9.jpg', 8500, 'reserved', 'kol'),
    ('Sam', 'Altman', '@sama', 'CEO of OpenAI and former president of Y Combinator.', 'https://pbs.twimg.com/profile_images/1904933748015255552/k43GMz63.jpg', 3400000, 'reserved', 'kol'),
    ('Ankit', 'Bhatia', '@0xankit', 'Web3 Developer and Blockchain Enthusiast', 'https://pbs.twimg.com/profile_images/1879204843795218433/LiLL-ElL.jpg', 7200, 'reserved', 'kol'),
    ('Tyler', 'Winklevoss', '@tyler', 'Co-Founder @gemini Co-Founder @winklevosscap Vocals @marsjunction', 'https://pbs.twimg.com/profile_images/1924482946796269568/E1HKFmRx.jpg', 560000, 'reserved', 'kol'),
    ('Marc', 'Goodwin', '@marcgoodwin', 'Christian. Husband. Father. Lead Pastor @christscovenant || Alumnus of @SBTS @tayloru and @LCHSBears || Ever, only, all for Christ. || John 3:30', 'https://pbs.twimg.com/profile_images/1795854473861984257/UTPjooOG.jpg', 3200, 'reserved', 'kol'),
    ('Christopher', 'Nolan Art & Updates', '@nolananalyst', 'Fan account | Not affiliated with him.', 'https://pbs.twimg.com/profile_images/1642532370933862401/Gt4KwVBc.jpg', 45000, 'reserved', 'kol'),
    ('Neil', 'deGrasse Tyson', '@neiltyson', 'Astrophysicist', 'https://pbs.twimg.com/profile_images/1900290803118784513/njBhuOP0.jpg', 14200000, 'reserved', 'kol'),
    ('Dr.', 'Rhonda Patrick', '@foundmyfitness', 'Ph.D in biomedical science interested in nutrition, brain & aging. Host of FoundMyFitness podcast', 'https://pbs.twimg.com/profile_images/378800000337802458/2e011235cfb192d6197888c6760be92f.png', 850000, 'reserved', 'kol'),
    ('Joeri', 'Billast | The Web3 CMO', '@joeribillast', 'Helping Web3 Brands Scale with AI Visibility & Story', 'https://pbs.twimg.com/profile_images/1705528266017128448/GOwEvNjq.jpg', 8900, 'reserved', 'kol'),
    ('Alex', 'Jones', '@realalexjones', 'Please support our sponsors', 'https://pbs.twimg.com/profile_images/798632247762948096/ycGYVWvr.jpg', 2800000, 'reserved', 'kol'),
    ('Chris', 'DiBona', '@cdibona', '@rusi_org fellow, Open Source Dude, Writer, Skiier, Dad and Husband.', 'https://pbs.twimg.com/profile_images/859437530722316288/lxpe6Na2.jpg', 4500, 'reserved', 'kol'),
    ('Sam', 'Harris', '@samharris', 'Actor, Singer, Author, Citizen, Activist, Dad, Husband, other stuff.', 'https://pbs.twimg.com/profile_images/1570140006488100864/fWt5bcrB.jpg', 1200000, 'reserved', 'kol'),
    ('Maria', 'Popova', '@themarginalian', 'Reader. Writer. Creator of The Marginalian. Author of #Figuring.', 'https://pbs.twimg.com/profile_images/577255253852065794/qGnSwsBR.jpg', 750000, 'reserved', 'kol'),
    ('Lera', 'Boroditsky', '@leraboroditsky', 'Scientist. Professor. Trying to figure out how humans get so smart.', 'https://pbs.twimg.com/profile_images/978764028607516672/BbevR5HM.jpg', 85000, 'reserved', 'kol'),
    ('Alex', 'Hormozi', '@alexhormozi', 'Day Job: I invest and scale companies. Co-Owner, Skool.', 'https://pbs.twimg.com/profile_images/1617408747080667136/C88UDPNZ.jpg', 1500000, 'reserved', 'kol'),
    ('Tia', 'Kennedy', '@kiinewkwe', 'Decolonial Educator - Youth Advocate - Afroindigenous - racial justice = climate justice', 'https://pbs.twimg.com/profile_images/1485049027339116551/OgvXrN9O.jpg', 6800, 'reserved', 'kol'),
    ('Emily', 'Oster', '@profemilyoster', 'Data-Driven Pregnancy and Parenting. Economist @BrownUniversity. Author #ExpectingBetter.', 'https://pbs.twimg.com/profile_images/1554531631611973633/C6C_FaFU.jpg', 420000, 'reserved', 'kol'),
    ('Shaka', 'Senghor', '@shakasenghor', 'New York Times bestselling author', 'https://pbs.twimg.com/profile_images/1726273709248499712/rPkD2G-L.jpg', 95000, 'reserved', 'kol'),
    ('Ibram', 'X. Kendi', '@ibramxk', 'Historian • National Award Winner • 10 NYT Bestsellers • MacArthur Fellow.', 'https://pbs.twimg.com/profile_images/1823412182547091456/3aMf6rT3.jpg', 680000, 'reserved', 'kol'),
    ('Natalie', 'Foster', '@nataliefoster', '@EconomicSecProj President and @AspenFutureWork Senior Fellow. Author "The Guarantee"', 'https://pbs.twimg.com/profile_images/1657487214211923968/KuTLLE4x.jpg', 32000, 'reserved', 'kol'),
    ('LeBron', 'James', '@kingjames', 'EST. AKRON - ST.V/M Class of ''03 #IPROMISE', 'https://pbs.twimg.com/profile_images/1904731639910965248/6bcSSJnG.jpg', 52300000, 'reserved', 'kol'),
    ('Janet', 'Mock', '@janetmock', 'writer. director. storyteller. author of "Redefining Realness" & "Surpassing Certainty" #girlslikeus', 'https://pbs.twimg.com/profile_images/1487099179415572484/PT-5lb0Q.jpg', 425000, 'reserved', 'kol'),
    ('Ken', 'Burns', '@kenburns', 'Making documentary films for almost 50 years.', 'https://pbs.twimg.com/profile_images/728330310669242370/Sed4NQR9.jpg', 180000, 'reserved', 'kol'),
    ('Nardwuar', '', '@nardwuar', 'The Human Serviette', 'https://pbs.twimg.com/profile_images/84369142/maybe_.jpg', 315000, 'reserved', 'kol'),
    ('Kendrick', 'Lamar', '@kendricklamar', '@pglang', 'https://pbs.twimg.com/profile_images/1103764272654442496/wcNdeqop.jpg', 18700000, 'reserved', 'kol')
ON CONFLICT (x_handle) DO NOTHING;

-- Insert sample profiles first
WITH inserted_profiles AS (
    INSERT INTO profiles (supabase_user_id, dynamic_user_id, first_name, last_name, email, bio, image_url, x_handle, is_public, username, node_type)
    VALUES 
        (
            NULL,
            NULL, 
            'Shiro+23', 
            'Honda+23', 
            'bettarhero+23@gmail.com', 
            'Community advocate', 
            'man.png', 
            '@shirohonda',
            TRUE,
            'shirohonda',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Ankit+23', 
            'Bhatia+23', 
            'ankitbhatia95+23@gmail.com', 
            'Urban planner', 
            'man.png', 
            '@ankitbhatia',
            FALSE,
            'ankitbhatia',
            'fan'
        ),
        (
            NULL,
            NULL,
            'David', 
            'Sinclair', 
            NULL, 
            'Harvard professor of genetics, longevity researcher, and author of "Lifespan: Why We Age and Why We Don''t Have To"', 
            'man.png', 
            '@davidasinclair',
            TRUE,
            'davidasinclair',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Emma', 
            'Johnson', 
            'emma.johnson@example.com', 
            'Software engineer specializing in AI/ML applications', 
            'man.png', 
            '@emmajtech',
            TRUE,
            'emmajohnson',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Michael', 
            'Chen', 
            'michael.chen@example.com', 
            'Environmental scientist focused on climate change solutions', 
            'man.png', 
            '@michaelclimatescience',
            TRUE,
            'michaelchen',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Sophia', 
            'Rodriguez', 
            'sophia.r@example.com', 
            'Digital artist and graphic designer with a passion for social impact', 
            'man.png', 
            '@sophiartist',
            TRUE,
            'sophiar',
            'kol'
        ),
        (
            NULL,
            NULL,
            'James', 
            'Wilson', 
            'j.wilson@example.com', 
            'Healthcare policy advisor and public health advocate', 
            'man.png', 
            '@jwilsonhealth',
            FALSE,
            'jwilsonhealth',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Aisha', 
            'Patel', 
            'aisha.patel@example.com', 
            'Education technology entrepreneur and former teacher', 
            'man.png', 
            '@aishaedutech',
            TRUE,
            'aishapatel',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Noah', 
            'Kim', 
            NULL, 
            'Renewable energy consultant specializing in solar implementation', 
            'man.png', 
            '@noahgreentech',
            TRUE,
            'noahkim',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Olivia', 
            'Martinez', 
            'o.martinez@example.com', 
            'Marine biologist researching ocean conservation', 
            'man.png', 
            '@oliviaocean',
            TRUE,
            'oliviamartinez',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Ethan', 
            'Williams', 
            'ethan.w@example.com', 
            'Urban agriculture specialist and community garden organizer', 
            'man.png', 
            '@ethangreencity',
            FALSE,
            'ethangreencity',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Zoe', 
            'Singh', 
            'zoe.singh@example.com', 
            'Mental health counselor and mindfulness coach', 
            'man.png', 
            '@zoehealing',
            TRUE,
            'zoesingh',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Benjamin', 
            'Garcia', 
            NULL, 
            'Sustainable architecture researcher and green building consultant', 
            'man.png', 
            '@benjaminbuilt',
            TRUE,
            'benjamingarcia',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Mia', 
            'Thompson', 
            'mia.t@example.com', 
            'Food security advocate and nutrition policy expert', 
            'man.png', 
            '@miafoodjustice',
            FALSE,
            'miafoodjustice',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Daniel', 
            'Lee', 
            'daniel.lee@example.com', 
            'Blockchain developer focused on sustainable finance applications', 
            'man.png', 
            '@danielblockchain',
            TRUE,
            'daniellee',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Isabella', 
            'Brown', 
            'isabella.brown@example.com', 
            'Wildlife photographer and conservation storyteller', 
            'man.png', 
            '@isabellawild',
            TRUE,
            'isabellabrown',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Lucas', 
            'Taylor', 
            NULL, 
            'Affordable housing advocate and urban policy researcher', 
            'man.png', 
            '@lucastaylor',
            TRUE,
            'lucastaylor',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Harper', 
            'Anderson', 
            'harper.a@example.com', 
            'Accessibility specialist and disability rights activist', 
            'man.png', 
            '@harperaccess',
            FALSE,
            'harperaccess',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Alexander', 
            'Nguyen', 
            'alex.nguyen@example.com', 
            'Transportation engineer developing sustainable mobility solutions', 
            'man.png', 
            '@alexmobility',
            TRUE,
            'alexandernguyen',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Avery', 
            'Jackson', 
            'avery.j@example.com', 
            'Social entrepreneur focused on ethical fashion and sustainable textiles', 
            'man.png', 
            '@averysustainable',
            TRUE,
            'averyjackson',
            'kol'
        ),
        (
            NULL,
            NULL,
            'William', 
            'Miller', 
            NULL, 
            'Cybersecurity expert specializing in critical infrastructure protection', 
            'man.png', 
            '@williamsecurity',
            TRUE,
            'williammiller',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Abigail', 
            'Davis', 
            'abigail.d@example.com', 
            'Indigenous rights advocate and cultural preservation specialist', 
            'man.png', 
            '@abigailrights',
            FALSE,
            'abigailrights',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Logan', 
            'White', 
            'logan.white@example.com', 
            'Water systems engineer working on drought resilience technologies', 
            'man.png', 
            '@loganwater',
            TRUE,
            'loganwhite',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Charlotte', 
            'Smith', 
            'charlotte.s@example.com', 
            'Climate justice organizer and environmental policy analyst', 
            'man.png', 
            '@charlotteclimate',
            TRUE,
            'charlottesmith',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Henry', 
            'Jones', 
            NULL, 
            'Circular economy researcher and zero waste consultant', 
            'man.png', 
            '@henryzero',
            TRUE,
            'henryjones',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Amelia', 
            'Lopez', 
            'amelia.l@example.com', 
            'Community health worker and public health educator', 
            'man.png', 
            '@ameliahealth',
            FALSE,
            'ameliahealth',
            'fan'
        ),
        (
            NULL,
            NULL,
            'Sebastian', 
            'Thomas', 
            'sebastian.t@example.com', 
            'Agroecology specialist and regenerative farming advocate', 
            'man.png', 
            '@sebastianfarm',
            TRUE,
            'sebastianthomas',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Grace', 
            'Clark', 
            'grace.clark@example.com', 
            'Renewable energy policy expert and clean energy transition consultant', 
            'man.png', 
            '@gracecleanenergy',
            TRUE,
            'graceclark',
            'kol'
        ),
        (
            NULL,
            NULL,
            'Elijah', 
            'Walker', 
            NULL, 
            'Air quality researcher and environmental justice advocate', 
            'man.png', 
            '@elijahair',
            TRUE,
            'elijahwalker',
            'fan'
        )
    RETURNING id, first_name, last_name
),

-- Insert sample petitions using the profile IDs
inserted_petitions AS (
    INSERT INTO petitions (title, hook, description, image_url, current_amount, goal_amount, creator_id, status, created_at, updated_at, deleted_at, topics, scheduled_at, location, featured_index)
    SELECT 
        'Gavin Newsom Calls Out JD Vance: Get Them to Debate', 
        'Newsom just challenged JD Vance to a debate on X. Could this be the first faceoff in a 2028 presidential war?',
        'Gavin Newsom just challenged JD Vance to a debate on X. Could this be the first faceoff in a 2028 presidential war? Sign to bring this ideological clash to life—before it becomes our future ballot.', 
        'https://fcohnidutbnilldvhkxw.supabase.co/storage/v1/object/public/Images/Branded%20Cover%20Photos%20for%20Petitions/Gavin%20Newsom%20JD%20Vance%20Presentation.svg', 
        0.00, 
        50000.00,
        id, 
        'crowdfunding',
        NOW() - INTERVAL '5 days',
        NOW() - INTERVAL '1 day',
        NULL::TIMESTAMP WITH TIME ZONE,
        ARRAY['politics', '2028 election', 'debate', 'presidential'],
        NULL::TIMESTAMP WITH TIME ZONE,
        NULL,
        0
    FROM inserted_profiles WHERE first_name = 'Shiro+23'
    UNION ALL
    SELECT 
        'Urge OKC Fan T-Shirt Guy Juan Guerra to go on Pardon My Take!', 
        'One courtside seat, one stubborn fan, one last chance. Juan Guerra has become a living meme.',
        'One courtside seat, one stubborn fan, one last chance. Juan Guerra—the Thunder die-hard who refuses the free playoff T-shirt—has become a living meme. Big Cat and PFT are begging (and getting blocked) for a sit-down. Game 7 tips tonight... It''s time to make this historic conversation happen 🏀', 
        'https://dlogos.xyz/_next/image?url=https%3A%2F%2Ffcohnidutbnilldvhkxw.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2FImages%2FBranded%2520Cover%2520Photos%2520for%2520Petitions%2FPardon%2520My%2520Take%2520x%2520OKC%2520Fan.png&w=828&q=75', 
        0.00, 
        25000.00,
        id, 
        'crowdfunding',
        NOW() - INTERVAL '3 days',
        NOW() - INTERVAL '1 day',
        NULL::TIMESTAMP WITH TIME ZONE,
        ARRAY['nba', 'basketball', 'sports', 'podcasts'],
        NULL::TIMESTAMP WITH TIME ZONE,
        NULL,
        0
    FROM inserted_profiles WHERE first_name = 'Ankit+23'
    UNION ALL
    SELECT 
        'The Fallout: Elon Musk and Donald Trump Should Talk', 
        'Elon and Trump, once close allies, now seem to be becoming nemeses.',
        'Elon and Trump, once close allies, now seem to be becoming nemeses. Whose podcast should they go on to speak to each other? The American people deserve to see this conversation happen.', 
        'https://dlogos.xyz/_next/image?url=https%3A%2F%2Ffcohnidutbnilldvhkxw.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2FImages%2FBranded%2520Cover%2520Photos%2520for%2520Petitions%2FTrump%2520x%2520Elon.png&w=828&q=75',
        0.00, 
        100000.00,
        id, 
        'funded',
        NOW() - INTERVAL '12 days',
        NOW() - INTERVAL '2 days',
        NULL::TIMESTAMP WITH TIME ZONE,
        ARRAY['national debt', 'politics', 'technology', 'economy'],
        NULL::TIMESTAMP WITH TIME ZONE,
        NULL,
        0
    FROM inserted_profiles WHERE first_name = 'David'
    UNION ALL
    SELECT 
        'It''s Time for Charlie Kirk and Dean Withers to Debate', 
        'Two of the most talked-about voices on opposite sides of the political aisle.',
        'Two of the most talked-about voices on opposite sides of the political aisle. Millions follow them. Their worldviews couldn''t be more different. Charlie Kirk x Dean Withers—this is the clash people have been waiting for.', 
        'https://dlogos.xyz/_next/image?url=https%3A%2F%2Ffcohnidutbnilldvhkxw.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2FImages%2FBranded%2520Cover%2520Photos%2520for%2520Petitions%2FCharlie%2520Kirk%2520x%2520Dean%2520Withers%25202.png&w=828&q=75', 
        0.00, 
        75000.00,
        id, 
        'crowdfunding',
        NOW() - INTERVAL '8 days',
        NOW() - INTERVAL '1 day',
        NULL::TIMESTAMP WITH TIME ZONE,
        ARRAY['politics', 'republicans', 'debate', 'ideology'],
        NULL::TIMESTAMP WITH TIME ZONE,
        NULL,
        2
    FROM inserted_profiles WHERE first_name = 'Emma'
    UNION ALL
    SELECT 
        'RFK Jr. and Nicole Shanahan Need to Talk (About Casey Means)', 
        'Nicole Shanahan just accused RFK Jr. of taking orders from the shadows—and slammed his Surgeon General pick.',
        'Nicole Shanahan just accused RFK Jr. of taking orders from the shadows—and slammed his Surgeon General pick as possibly a "Manchurian asset." What''s really going on with the MAHA movement? The public deserves to see them speak face to face.', 
        'https://dlogos.xyz/_next/image?url=https%3A%2F%2Ffcohnidutbnilldvhkxw.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2FImages%2FBranded%2520Cover%2520Photos%2520for%2520Petitions%2FRFK%2520Jr%2520x%2520Nicole%2520Shanahan%2520x%2520Casey%2520Means.png&w=828&q=50',
        0.00, 
        60000.00,
        id, 
        'active',
        NOW() - INTERVAL '6 days',
        NOW() - INTERVAL '1 day',
        NULL::TIMESTAMP WITH TIME ZONE,
        ARRAY['public health', 'maha', 'politics', 'healthcare'],
        NULL::TIMESTAMP WITH TIME ZONE,
        NULL,
        0
    FROM inserted_profiles WHERE first_name = 'Michael'
    UNION ALL
    SELECT 
        'Get Mayor Eric Adams and Candidate Jim Walden to Debate!', 
        'Two Independents, one city, zero primary debates. Jim Walden just called out Eric Adams.',
        'Two Independents, one city, zero primary debates. Jim Walden just called out Eric Adams—will the Mayor show up? New York City deserves to see these candidates face off on the issues that matter.', 
        'https://dlogos.xyz/_next/image?url=https%3A%2F%2Ffcohnidutbnilldvhkxw.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2FImages%2FBranded%2520Cover%2520Photos%2520for%2520Petitions%2FJim%2520Walden%2520x%2520Eric%2520Adams%2520-%2520Web%2520Thumbnail.png&w=828&q=50',
        0.00, 
        100000.00,
        id, 
        'active',
        NOW() - INTERVAL '15 days',
        NOW() - INTERVAL '3 days',
        NULL::TIMESTAMP WITH TIME ZONE,
        ARRAY['debate', 'new york city', 'politics', 'local government'],
        NOW() + INTERVAL '21 days',
        'https://zoom.us/j/nycmayordebate',
        0
    FROM inserted_profiles WHERE first_name = 'Sophia'
    UNION ALL
    SELECT 
        'Let''s Get Lily Tang Williams on the Joe Rogan Experience!', 
        'She survived Mao''s Cultural Revolution. Now she''s sounding the alarm about creeping authoritarianism in America.',
        'She survived Mao''s Cultural Revolution. Now she''s sounding the alarm about creeping authoritarianism in America—and wants to share her warning on the world''s biggest podcast. The American people need to hear her story.', 
        'https://dlogos.xyz/_next/image?url=https%3A%2F%2Ffcohnidutbnilldvhkxw.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2FImages%2FBranded%2520Cover%2520Photos%2520for%2520Petitions%2FLily%2520Tang%2520Williams%2520x%2520Joe%2520Rogan.png&w=828&q=50',
        0.00, 
        150000.00,
        id, 
        'crowdfunding',
        NOW() - INTERVAL '20 days',
        NOW() - INTERVAL '4 days',
        NULL::TIMESTAMP WITH TIME ZONE,
        ARRAY['freedom of speech', 'history', 'authoritarianism', 'podcasts'],
        NULL::TIMESTAMP WITH TIME ZONE,
        NULL,
        3
    FROM inserted_profiles WHERE first_name = 'James'
    UNION ALL
    SELECT 
        'Urge Bryan Johnson and Paul Saladino to Discuss their Beef & the Future of Human Health', 
        'Bloodwork. TRT. Seed oils. Steak. When the Carnivore King called out Blueprint''s biohacker-in-chief, the internet took sides.',
        'Bloodwork. TRT. Seed oils. Steak. When the Carnivore King called out Blueprint''s biohacker-in-chief, the internet took sides. Now it''s time to settle it—in dialogue, not just DMs. The future of human optimization is at stake.', 
        'https://dlogos.xyz/_next/image?url=https%3A%2F%2Ffcohnidutbnilldvhkxw.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2FImages%2FBranded%2520Cover%2520Photos%2520for%2520Petitions%2FBryan%2520Johnson%2520x%2520Paul%2520Saladino.png&w=828&q=50',
        0.00, 
        40000.00,
        id, 
        'active',
        NOW() - INTERVAL '7 days',
        NOW() - INTERVAL '2 days',
        NULL::TIMESTAMP WITH TIME ZONE,
        ARRAY['biohacking', 'nutrition', 'health', 'longevity'],
        NULL::TIMESTAMP WITH TIME ZONE,
        NULL,
        1
    FROM inserted_profiles WHERE first_name = 'Aisha'
    UNION ALL
    SELECT 
        'The Future of Books Belongs to Readers', 
        'Authors and readers united: It''s time to reshape how books are published, distributed, and discovered.',
        'The publishing industry is broken. Authors struggle while gatekeepers profit. Readers pay more for less. Amelie Lasker and J.A. Konrath are leading a revolution to put power back in the hands of creators and readers. Join the movement to transform how books reach the world.', 
        'https://dlogos.xyz/_next/image?url=https%3A%2F%2Ffcohnidutbnilldvhkxw.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2FImages%2FBranded%2520Cover%2520Photos%2520for%2520Petitions%2FAmelie%2520x%2520Konrath.png&w=828&q=50',
        0.00, 
        80000.00,
        id, 
        'active',
        NOW() - INTERVAL '18 days',
        NOW() - INTERVAL '3 days',
        NULL::TIMESTAMP WITH TIME ZONE,
        ARRAY['publishing', 'books', 'authors', 'literature', 'technology'],
        NULL::TIMESTAMP WITH TIME ZONE,
        NULL,
        0
    FROM inserted_profiles WHERE first_name = 'Noah'
    RETURNING id, title, deleted_at
)

-- Insert petition speakers
, inserted_speakers AS (
    INSERT INTO petition_speakers (petition_id, name, bio, image_url, relevance, x_handle, has_responded, created_at, updated_at)
    SELECT 
        id,
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN 'Gavin Newsom'
            WHEN title LIKE '%Juan Guerra%' THEN 'Big Cat'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN 'Elon Musk'
            WHEN title LIKE '%Charlie Kirk%' THEN 'Charlie Kirk'
            WHEN title LIKE '%RFK Jr%' THEN 'Robert F. Kennedy Jr.'
            WHEN title LIKE '%Eric Adams%' THEN 'Mayor Eric Adams'
            WHEN title LIKE '%Lily Tang Williams%' THEN 'Joe Rogan'
            WHEN title LIKE '%Bryan Johnson%' THEN 'Bryan Johnson'
            WHEN title LIKE '%Future of Books%' THEN 'Amelie Lasker'
            ELSE 'Speaker'
        END,
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN 'Governor of California, Democratic political leader'
            WHEN title LIKE '%Juan Guerra%' THEN 'Host of Pardon My Take podcast, Barstool Sports personality'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN 'CEO of Tesla and SpaceX, Owner of X (formerly Twitter)'
            WHEN title LIKE '%Charlie Kirk%' THEN 'Founder and President of Turning Point USA'
            WHEN title LIKE '%RFK Jr%' THEN 'Environmental lawyer, author, and political activist'
            WHEN title LIKE '%Eric Adams%' THEN 'Mayor of New York City, former NYPD captain'
            WHEN title LIKE '%Lily Tang Williams%' THEN 'Host of The Joe Rogan Experience, comedian and podcast pioneer'
            WHEN title LIKE '%Bryan Johnson%' THEN 'Founder of Blueprint, longevity and biohacking entrepreneur'
            WHEN title LIKE '%Future of Books%' THEN 'Author and publishing industry advocate'
            ELSE 'Public figure and thought leader'
        END,
        'https://nlwezarmekvpiyifvudk.supabase.co/storage/v1/object/public/images//genetic.jpg',
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN 'Leading progressive voice positioning for 2028 presidential run'
            WHEN title LIKE '%Juan Guerra%' THEN 'Perfect platform to reach sports fans and create viral content'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN 'Most influential tech leader with direct access to political discourse'
            WHEN title LIKE '%Charlie Kirk%' THEN 'Major conservative voice with millions of young followers'
            WHEN title LIKE '%RFK Jr%' THEN 'Independent political figure with unique healthcare perspectives'
            WHEN title LIKE '%Eric Adams%' THEN 'Key figure in NYC politics representing moderate Democratic views'
            WHEN title LIKE '%Lily Tang Williams%' THEN 'Ultimate platform for long-form political and social discourse'
            WHEN title LIKE '%Bryan Johnson%' THEN 'Pioneer in human longevity and biohacking optimization'
            WHEN title LIKE '%Future of Books%' THEN 'Driving innovation in how books reach readers'
            ELSE 'Brings valuable perspective to the conversation'
        END,
        LOWER(CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN '@gavinnewsom'
            WHEN title LIKE '%Juan Guerra%' THEN '@bigcat'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN '@elonmusk'
            WHEN title LIKE '%Charlie Kirk%' THEN '@charliekirk11'
            WHEN title LIKE '%RFK Jr%' THEN '@robertfkennedyjr'
            WHEN title LIKE '%Eric Adams%' THEN '@ericadamsnyc'
            WHEN title LIKE '%Lily Tang Williams%' THEN '@joerogan'
            WHEN title LIKE '%Bryan Johnson%' THEN '@bryanjohnson_'
            WHEN title LIKE '%Future of Books%' THEN '@amelielasker'
            ELSE '@speaker'
        END),
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN FALSE -- Not responded yet
            WHEN title LIKE '%Juan Guerra%' THEN FALSE -- Getting blocked
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN TRUE -- Interested
            WHEN title LIKE '%Charlie Kirk%' THEN TRUE -- Responded
            WHEN title LIKE '%RFK Jr%' THEN FALSE -- Not responded
            WHEN title LIKE '%Eric Adams%' THEN FALSE -- Avoiding debates
            WHEN title LIKE '%Lily Tang Williams%' THEN TRUE -- Open to guests
            WHEN title LIKE '%Bryan Johnson%' THEN TRUE -- Responded
            WHEN title LIKE '%Future of Books%' THEN TRUE -- Responded
            ELSE FALSE -- Not responded
        END,
        NOW() - (random() * interval '30 days'),
        NOW() - (random() * interval '15 days')
    FROM inserted_petitions
    UNION ALL
    -- Add second speakers for each petition
    SELECT 
        id,
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN 'JD Vance'
            WHEN title LIKE '%Juan Guerra%' THEN 'PFT Commenter'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN 'Donald J. Trump'
            WHEN title LIKE '%Charlie Kirk%' THEN 'Dean Withers'
            WHEN title LIKE '%RFK Jr%' THEN 'Nicole Shanahan'
            WHEN title LIKE '%Eric Adams%' THEN 'Jim Walden'
            WHEN title LIKE '%Lily Tang Williams%' THEN 'Lily Tang Williams'
            WHEN title LIKE '%Bryan Johnson%' THEN 'Paul Saladino'
            WHEN title LIKE '%Future of Books%' THEN 'J.A. Konrath'
            ELSE 'Second Speaker'
        END,
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN 'Vice President of the United States, former Senator from Ohio'
            WHEN title LIKE '%Juan Guerra%' THEN 'Co-host of Pardon My Take, Barstool Sports personality'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN '45th and 47th President of the United States'
            WHEN title LIKE '%Charlie Kirk%' THEN 'Political commentator and social media personality'
            WHEN title LIKE '%RFK Jr%' THEN 'Attorney and former VP candidate, tech entrepreneur'
            WHEN title LIKE '%Eric Adams%' THEN 'Independent candidate for NYC Mayor, former federal prosecutor'
            WHEN title LIKE '%Lily Tang Williams%' THEN 'Author, political activist, and survivor of Mao''s Cultural Revolution'
            WHEN title LIKE '%Bryan Johnson%' THEN 'The Carnivore MD, advocate for animal-based nutrition'
            WHEN title LIKE '%Future of Books%' THEN 'Bestselling author and self-publishing pioneer'
            ELSE 'Co-speaker for the conversation'
        END,
        'https://nlwezarmekvpiyifvudk.supabase.co/storage/v1/object/public/images//genetic.jpg',
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN 'Key voice in conservative movement and Trump administration'
            WHEN title LIKE '%Juan Guerra%' THEN 'Perfect comedic foil and interview partner for viral moments'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN 'Former close ally with significant political influence'
            WHEN title LIKE '%Charlie Kirk%' THEN 'Represents the progressive counter to conservative viewpoints'
            WHEN title LIKE '%RFK Jr%' THEN 'Direct involvement in MAHA movement and recent public criticism'
            WHEN title LIKE '%Eric Adams%' THEN 'Fresh independent voice challenging the incumbent'
            WHEN title LIKE '%Lily Tang Williams%' THEN 'Perfect guest with incredible personal story of surviving authoritarianism'
            WHEN title LIKE '%Bryan Johnson%' THEN 'Leading voice in carnivore/animal-based nutrition movement'
            WHEN title LIKE '%Future of Books%' THEN 'Pioneer in independent publishing revolution'
            ELSE 'Essential voice for complete conversation'
        END,
        LOWER(CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN '@jdvance1'
            WHEN title LIKE '%Juan Guerra%' THEN '@pftcommenter'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN '@realdonaldtrump'
            WHEN title LIKE '%Charlie Kirk%' THEN '@deanwithers'
            WHEN title LIKE '%RFK Jr%' THEN '@nicoleshanahan'
            WHEN title LIKE '%Eric Adams%' THEN '@jimwaldennyc'
            WHEN title LIKE '%Lily Tang Williams%' THEN '@lilytangwilliams'
            WHEN title LIKE '%Bryan Johnson%' THEN '@paulsaladinomd'
            WHEN title LIKE '%Future of Books%' THEN '@jakonrath'
            ELSE '@secondspeaker'
        END),
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN FALSE -- Avoiding the debate
            WHEN title LIKE '%Juan Guerra%' THEN FALSE -- Not responsive
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN FALSE -- Complicated relationship
            WHEN title LIKE '%Charlie Kirk%' THEN FALSE -- Hasn't responded
            WHEN title LIKE '%RFK Jr%' THEN FALSE -- Tensions high
            WHEN title LIKE '%Eric Adams%' THEN TRUE -- Ready to debate
            WHEN title LIKE '%Lily Tang Williams%' THEN TRUE -- Wants to share her story
            WHEN title LIKE '%Bryan Johnson%' THEN TRUE -- Ready to discuss
            WHEN title LIKE '%Future of Books%' THEN TRUE -- Ready to collaborate
            ELSE FALSE -- Not responded
        END,
        NOW() - (random() * interval '30 days'),
        NOW() - (random() * interval '15 days')
    FROM inserted_petitions
)

-- Insert petition beneficiaries
, inserted_beneficiaries AS (
    INSERT INTO petition_beneficiaries (petition_id, name, description, image_url, x_handle)
    SELECT 
        id,
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN 'American Political Discourse'
            WHEN title LIKE '%Juan Guerra%' THEN 'Sports Media Entertainment'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN 'Public Transparency Initiative'
            WHEN title LIKE '%Charlie Kirk%' THEN 'Youth Political Engagement'
            WHEN title LIKE '%RFK Jr%' THEN 'MAHA Movement Clarity'
            WHEN title LIKE '%Eric Adams%' THEN 'NYC Voters Coalition'
            WHEN title LIKE '%Lily Tang Williams%' THEN 'Freedom of Speech Foundation'
            WHEN title LIKE '%Bryan Johnson%' THEN 'Human Longevity Research'
            WHEN title LIKE '%Future of Books%' THEN 'Independent Authors Alliance'
            ELSE 'Public Interest Group'
        END,
        CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN 'Promoting healthy democratic debate and political discourse in America'
            WHEN title LIKE '%Juan Guerra%' THEN 'Creating entertaining sports content that brings joy to millions of fans'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN 'Ensuring transparency in political and business relationships'
            WHEN title LIKE '%Charlie Kirk%' THEN 'Encouraging young Americans to engage with different political perspectives'
            WHEN title LIKE '%RFK Jr%' THEN 'Bringing clarity to the Make America Healthy Again movement'
            WHEN title LIKE '%Eric Adams%' THEN 'Empowering NYC voters with transparent candidate debates'
            WHEN title LIKE '%Lily Tang Williams%' THEN 'Protecting and promoting free speech and constitutional rights'
            WHEN title LIKE '%Bryan Johnson%' THEN 'Advancing scientific understanding of human health optimization'
            WHEN title LIKE '%Future of Books%' THEN 'Supporting independent authors and democratizing publishing'
            ELSE 'Serving the public interest through meaningful dialogue'
        END,
        'https://nlwezarmekvpiyifvudk.supabase.co/storage/v1/object/public/images//genetic.jpg',
        LOWER(CASE 
            WHEN title LIKE '%Gavin Newsom%' THEN '@politicaldiscourse'
            WHEN title LIKE '%Juan Guerra%' THEN '@sportsentertainment'
            WHEN title LIKE '%Elon Musk and Donald Trump%' THEN '@transparency'
            WHEN title LIKE '%Charlie Kirk%' THEN '@youthpolitics'
            WHEN title LIKE '%RFK Jr%' THEN '@mahamovement'
            WHEN title LIKE '%Eric Adams%' THEN '@nycvoters'
            WHEN title LIKE '%Lily Tang Williams%' THEN '@freespeechfound'
            WHEN title LIKE '%Bryan Johnson%' THEN '@longevityresearch'
            WHEN title LIKE '%Future of Books%' THEN '@indieauthors'
            ELSE '@publicinterest'
        END)
    FROM inserted_petitions
)

-- Insert petition backers
, inserted_backers AS (
    INSERT INTO petition_backers (petition_id, backer_id, amount, session_id, status, is_public, created_at)
    SELECT 
        p.id,
        prof.id, -- Reference to profiles table
        CASE 
            -- Generate more realistic pledge amounts based on petition popularity
            WHEN p.title LIKE '%Elon Musk and Donald Trump%' THEN 
                CASE 
                    WHEN random() < 0.2 THEN 2000.00
                    WHEN random() < 0.4 THEN 1000.00
                    WHEN random() < 0.6 THEN 500.00
                    WHEN random() < 0.8 THEN 250.00
                    ELSE 100.00
                END
            WHEN p.title LIKE '%Eric Adams%' OR p.title LIKE '%Lily Tang Williams%' THEN
                CASE 
                    WHEN random() < 0.2 THEN 1500.00
                    WHEN random() < 0.4 THEN 750.00
                    WHEN random() < 0.6 THEN 400.00
                    WHEN random() < 0.8 THEN 200.00
                    ELSE 100.00
                END
            WHEN p.title LIKE '%Future of Books%' OR p.title LIKE '%Charlie Kirk%' OR p.title LIKE '%RFK Jr%' THEN
                CASE 
                    WHEN random() < 0.2 THEN 800.00
                    WHEN random() < 0.4 THEN 400.00
                    WHEN random() < 0.6 THEN 200.00
                    WHEN random() < 0.8 THEN 100.00
                    ELSE 50.00
                END
            ELSE -- Lower tier petitions
                CASE 
                    WHEN random() < 0.2 THEN 500.00
                    WHEN random() < 0.4 THEN 250.00
                    WHEN random() < 0.6 THEN 125.00
                    WHEN random() < 0.8 THEN 75.00
                    ELSE 25.00
                END
        END,
        'sess_' || substr(md5(random()::text), 1, 10), -- Generate session ID
        CASE 
            WHEN random() < 0.85 THEN 'confirmed' -- Higher confirmation rate
            WHEN random() < 0.95 THEN 'pending'
            ELSE 'failed'
        END,
        CASE 
            WHEN random() < 0.8 THEN true -- 80% public
            ELSE false -- 20% private
        END,
        NOW() - (random() * interval '30 days')
    FROM inserted_petitions p
    CROSS JOIN LATERAL (
        -- Generate different number of backers based on petition title
        SELECT prof.id
        FROM (
            SELECT id
            FROM inserted_profiles 
            WHERE first_name IS NOT NULL 
            ORDER BY id
        ) prof
        CROSS JOIN generate_series(1, 
            CASE 
                WHEN p.title LIKE '%Elon Musk and Donald Trump%' THEN 29 -- Use all available profiles
                WHEN p.title LIKE '%Eric Adams%' OR p.title LIKE '%Lily Tang Williams%' THEN 25
                WHEN p.title LIKE '%Future of Books%' OR p.title LIKE '%Charlie Kirk%' OR p.title LIKE '%RFK Jr%' THEN 20
                WHEN p.title LIKE '%Bryan Johnson%' OR p.title LIKE '%Gavin Newsom%' THEN 15
                ELSE 10 -- Lower tier petitions
            END
        ) backers_count
        WHERE backers_count <= 29 -- Limit to available profiles
        LIMIT CASE 
            WHEN p.title LIKE '%Elon Musk and Donald Trump%' THEN 29
            WHEN p.title LIKE '%Eric Adams%' OR p.title LIKE '%Lily Tang Williams%' THEN 25
            WHEN p.title LIKE '%Future of Books%' OR p.title LIKE '%Charlie Kirk%' OR p.title LIKE '%RFK Jr%' THEN 20
            WHEN p.title LIKE '%Bryan Johnson%' OR p.title LIKE '%Gavin Newsom%' THEN 15
            ELSE 10
        END
    ) prof
    RETURNING id, petition_id, backer_id, amount, status
)

-- Insert petition signatures with references to profiles (respecting unique constraint)
, inserted_signatures AS (
    INSERT INTO petition_signatures (petition_id, signer_id, amount, comment, display_name, created_at, updated_at, is_public, notify_event, invite_code)
    SELECT 
        p.id as petition_id,
        prof.id as signer_id,
        CASE 
            WHEN random() < 0.5 THEN 50.00
            WHEN random() < 0.8 THEN 100.00
            WHEN random() < 0.9 THEN 250.00
            ELSE 500.00
        END as amount,
        CASE 
            WHEN random() < 0.5 THEN 'I fully support this initiative!'
            WHEN random() < 0.8 THEN 'This is so important for our community.'
            ELSE 'Count me in to help this cause.'
        END as comment,
        prof.first_name || ' ' || prof.last_name as display_name,
        NOW() - (random() * interval '45 days') as created_at,
        NOW() - (random() * interval '30 days') as updated_at,
        CASE 
            WHEN random() < 0.8 THEN true -- 80% of signatures are public
            ELSE false -- 20% are private
        END as is_public,
        CASE 
            WHEN random() < 0.7 THEN true -- 70% opt in for notifications
            ELSE false -- 30% opt out
        END as notify_event,
        -- Generate unique invite codes in A1B2C3 format
        CASE 
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 1 THEN 'A1B2C3'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 2 THEN 'D4E5F6'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 3 THEN 'G7H8I9'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 4 THEN 'J0K1L2'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 5 THEN 'M3N4O5'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 6 THEN 'P6Q7R8'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 7 THEN 'S9T0U1'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 8 THEN 'V2W3X4'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 9 THEN 'Y5Z6A7'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 10 THEN 'B8C9D0'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 11 THEN 'E1F2G3'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 12 THEN 'H4I5J6'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 13 THEN 'K7L8M9'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 14 THEN 'N0O1P2'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 15 THEN 'Q3R4S5'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 16 THEN 'T6U7V8'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 17 THEN 'W9X0Y1'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 18 THEN 'Z2A3B4'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 19 THEN 'C5D6E7'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 20 THEN 'F8G9H0'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 21 THEN 'I1J2K3'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 22 THEN 'L4M5N6'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 23 THEN 'O7P8Q9'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 24 THEN 'R0S1T2'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 25 THEN 'U3V4W5'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 26 THEN 'X6Y7Z8'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 27 THEN 'A9B0C1'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 28 THEN 'D2E3F4'
            WHEN ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY prof.id) = 29 THEN 'G5H6I7'
            ELSE 'J8K9L0'
        END as invite_code
    FROM inserted_petitions p
    CROSS JOIN (
        -- Get the actual inserted profile IDs from the inserted_profiles CTE
        SELECT id, first_name, last_name
        FROM inserted_profiles 
        WHERE first_name IS NOT NULL 
        AND last_name IS NOT NULL
        ORDER BY id
        LIMIT 15  -- Limit to prevent too many signatures per petition
    ) prof
    WHERE p.deleted_at IS NULL  -- Only active petitions
    RETURNING id, petition_id, signer_id, invite_code, display_name
)

-- Insert sample petition referrals to demonstrate the leaderboard feature
, inserted_referrals AS (
    INSERT INTO petition_referrals (petition_id, referrer_signature_id, referred_signature_id, referrer_invite_code)
    WITH ranked_signatures AS (
        SELECT 
            id as signature_id,
            petition_id,
            invite_code,
            signer_id,
            display_name,
            ROW_NUMBER() OVER (PARTITION BY petition_id ORDER BY id) as signature_rank
        FROM inserted_signatures
        WHERE invite_code IS NOT NULL
    ),
    referral_pairs AS (
        -- Create simpler referral relationships
        SELECT 
            r.petition_id,
            r.signature_id as referrer_signature_id,
            t.signature_id as referred_signature_id,
            r.invite_code as referrer_invite_code,
            r.signature_rank as referrer_rank,
            t.signature_rank as referred_rank
        FROM ranked_signatures r
        JOIN ranked_signatures t ON r.petition_id = t.petition_id 
        WHERE 
            -- Ensure we don't self-refer
            r.signature_id != t.signature_id
            -- Simple chain: each signature refers to exactly the next one
            AND t.signature_rank = r.signature_rank + 1
            AND r.signature_rank <= 10  -- First 10 signatures can refer
    )
    SELECT DISTINCT
        petition_id,
        referrer_signature_id,
        referred_signature_id,
        referrer_invite_code
    FROM referral_pairs
    ORDER BY petition_id, referrer_signature_id, referred_signature_id
    RETURNING id
)

-- Insert tweets related to petitions
, inserted_tweets AS (
    INSERT INTO tweets (petition_id, tweet_id, username, content, created_at)
    SELECT 
        p.id,
        '13' || floor(random() * 100000000000)::text, -- Random tweet_id
        CASE 
            WHEN p.title LIKE '%Gavin Newsom%' THEN '@politicalwatcher' || floor(random() * 100)::text
            WHEN p.title LIKE '%Juan Guerra%' THEN '@sportsbarstool' || floor(random() * 100)::text
            WHEN p.title LIKE '%Elon Musk%' THEN '@techobserver' || floor(random() * 100)::text
            WHEN p.title LIKE '%Charlie Kirk%' THEN '@politicalvoice' || floor(random() * 100)::text
            WHEN p.title LIKE '%RFK Jr%' THEN '@healthactivist' || floor(random() * 100)::text
            WHEN p.title LIKE '%Eric Adams%' THEN '@nycpolitics' || floor(random() * 100)::text
            WHEN p.title LIKE '%Lily Tang Williams%' THEN '@freedomfighter' || floor(random() * 100)::text
            WHEN p.title LIKE '%Bryan Johnson%' THEN '@biohacker' || floor(random() * 100)::text
            WHEN p.title LIKE '%Future of Books%' THEN '@bookworm' || floor(random() * 100)::text
            ELSE '@supporter' || floor(random() * 1000)::text
        END,
        CASE 
            WHEN p.title LIKE '%Gavin Newsom%' THEN 'The 2028 race is already heating up! @GavinNewsom vs @JDVance1 would be epic. This petition could make it happen 🔥 #2028Election #DebateNow'
            WHEN p.title LIKE '%Juan Guerra%' THEN 'Juan Guerra is a LEGEND! The Thunder T-shirt guy deserves his moment on @PardonMyTake. Big Cat and PFT need to make this happen! 🏀 #ThunderUp #PMT'
            WHEN p.title LIKE '%Elon Musk%' THEN 'The fallout between @elonmusk and Trump is wild. They need to hash this out publicly. America deserves transparency from our leaders! #ElonVsTrump'
            WHEN p.title LIKE '%Charlie Kirk%' THEN 'Charlie Kirk vs Dean Withers would be the political debate of the decade. Two completely different worldviews. LET THEM FIGHT! 🥊 #PoliticalDebate'
            WHEN p.title LIKE '%RFK Jr%' THEN 'What''s really happening with the MAHA movement? RFK Jr and Nicole Shanahan need to address this Casey Means controversy publicly! #MAHA #Transparency'
            WHEN p.title LIKE '%Eric Adams%' THEN 'NYC deserves real debates! @ericadamsnyc vs Jim Walden - let the people hear from both candidates. Democracy requires transparency! #NYCMayor'
            WHEN p.title LIKE '%Lily Tang Williams%' THEN 'Lily Tang Williams survived Mao''s Cultural Revolution and is warning us about authoritarianism. @joerogan NEEDS to have her on! #FreeSpeech'
            WHEN p.title LIKE '%Bryan Johnson%' THEN 'The Bryan Johnson vs Paul Saladino beef is everything! Biohacking vs carnivore diet - who''s right about human optimization? 🥩⚗️ #Biohacking'
            WHEN p.title LIKE '%Future of Books%' THEN 'The publishing industry IS broken. Authors deserve better! @amelielasker and @jakonrath are leading the revolution. Support indie authors! 📚'
            ELSE 'This petition could change everything. The conversation we need to have! #ImportantVoices'
        END,
        NOW() - (random() * interval '30 days')
    FROM inserted_petitions p, generate_series(1, 3)
    RETURNING id
)



-- Insert sample podcasts
, inserted_podcasts AS (
    INSERT INTO podcasts (
        id, name, slug, description, categories, image_url, total_episodes_count, 
        itunes_id, spotify_rank, featured_index, website_url, author,
        feed_last_updated_time, link, last_http_status, is_dead, content_type, 
        feed_url, original_feed_url, owner, newest_episode_pub_at, language, 
        oldest_episode_pub_at, pi_popularity_score, pi_priority_score, 
        pi_update_frequency, pi_chash, host
    )
    VALUES 
        (
            '23bc333e-295a-48d9-b873-0e3d5e882f95'::uuid,
            'The Joe Rogan Experience',
            'the-joe-rogan-experience-684639a4',
            '<p>The official podcast of comedian Joe Rogan.</p>',
            ARRAY['comedy'],
            'https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress',
            1000,
            360084272,
            1,
            1,
            'https://open.spotify.com/show/4rOoJ6Egrf8K2IrywzwOMk',
            '{"name": "Joe Rogan"}',
            1760827005,
            '',
            200,
            false,
            'application/rss+xml; charset=utf-8',
            'https://feeds.megaphone.fm/GLT1412515089',
            'https://joeroganexp.joerogan.libsynpro.com/rss',
            '{"name": "Joe Rogan"}',
            '2025-09-26 17:00:00+00',
            'en',
            '2020-05-21 00:00:00+00',
            9,
            5,
            1,
            '2149e6e2af1fb0dd07c5410c06007331',
            'megaphone.fm'
        ),
        (
            '01a5212a-a06d-4dce-bceb-898220e5336c'::uuid,
            'The Tucker Carlson Show',
            'the-tucker-carlson-show-9f8e7d6c',
            'The Tucker Carlson Show is your beacon of free speech and honest reporting.',
            ARRAY['News', 'Politics'],
            'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ed/4a/a4/ed4aa47c-dbe6-d055-233c-58d8eef48457/mza_16730401749162715650.jpg/640x640bb.png',
            241,
            1719657632,
            2,
            0,
            'https://tuckercarlson.com',
            '{"name": "Tucker Carlson", "email": "tucker@tuckercarlson.com"}',
            1759644452,
            'https://tuckercarlson.com',
            200,
            false,
            'application/rss+xml',
            'https://feeds.megaphone.fm/tuckercarlsonshow',
            'https://feeds.megaphone.fm/tuckercarlsonshow',
            '{"name": "Tucker Carlson", "email": "tucker@tuckercarlson.com"}',
            '2025-09-29 13:17:45.06526+00',
            'en',
            '2023-09-30 13:17:45.06526+00',
            8,
            5,
            6,
            '57a1fd585f2034b5bc00f26697dce23b993f631806f9141a49ca6176a153647d',
            'Tucker Carlson'
        ),
        (
            'cb8d858a-3ef4-4645-8942-67e55c0927f2'::uuid,
            'The Daily',
            'the-daily-5c4d3e2f',
            'This is what the news should sound like. The biggest stories of our time, told by the best journalists in the world. Hosted by Michael Barbaro, Rachel Abrams and Natalie Kitroeff. Twenty minutes a day, five days a week, ready by 6 a.m. Subscribe today at nytimes.com/podcasts or on Apple Podcasts and Spotify. You can also subscribe via your favorite podcast app here https://www.nytimes.com/activate-access/audio?source=podcatcher. For more podcasts and narrated articles, download The New York Times app at nytimes.com/app.',
            ARRAY['news', 'daily'],
            'https://image.simplecastcdn.com/images/7f2f4c05-9c2f-4deb-82b7-b538062bc22d/73549bf1-94b3-40ff-8aeb-b4054848ec1b/3000x3000/the-daily-album-art-original.jpg?aid=rss_feed',
            1000,
            1200361736,
            3,
            2,
            'https://nytimes.com/podcasts/the-daily',
            '{"name": "The New York Times"}',
            1760781764,
            'https://www.nytimes.com/the-daily',
            200,
            false,
            'application/xml',
            'https://feeds.simplecast.com/54nAGcIl',
            'http://rss.art19.com/the-daily',
            '{"name": "The New York Times"}',
            '2025-09-27 10:00:00+00',
            'en',
            '2022-09-19 09:50:00+00',
            9,
            5,
            1,
            '99589fe63331bef29f7ad59e35171719',
            'simplecast.com'
        ),
        (
            '8a48dd07-8b6d-4b3c-9c7c-a82ffdeb5c3d'::uuid,
            'This Past Weekend w/ Theo Von',
            'this-past-weekend-w-theo-von-7e9f1a2b',
            '<p>What happened this past weekend. And sometimes what happened on other days.</p>',
            ARRAY['comedy'],
            'https://megaphone.imgix.net/podcasts/77b32ce4-b2db-11ed-9447-83efd7382a7a/image/image.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress',
            498,
            1190981360,
            4,
            3,
            'https://theovon.com',
            '{"name": "Theo Von"}',
            1760824427,
            'https://art19.com/shows/this-past-weekend',
            200,
            false,
            'application/xml; charset=utf-8',
            'https://feeds.megaphone.fm/thispastweekend',
            'https://rss.art19.com/this-past-weekend',
            '{"name": "Theo Von"}',
            '2025-09-27 09:05:00+00',
            'en',
            '2016-12-19 18:51:00+00',
            9,
            5,
            1,
            '1bb491f55f98f7a76ab64e5f402c7473',
            'megaphone.fm'
        ),
        (
            'fc3c8bb1-1b2a-4619-a029-8866610ae292'::uuid,
            'Crime Junkie',
            'crime-junkie-3d8c7f1e',
            'Does hearing about a true crime case always leave you scouring the internet for the truth behind the story? Dive into your next mystery with Crime Junkie. Every Monday, join your host Ashley Flowers as she unravels all the details of infamous and underreported true crime cases with her best friend Brit Prawat. From cold cases to missing persons and heroes in our community who seek justice, Crime Junkie is your destination for theories and stories you won''t hear anywhere else. Whether you''re a seasoned true crime enthusiast or new to the genre, you''ll find yourself on the edge of your seat awaiting a new episode every Monday.If you can never get enough true crime... Congratulations, you''ve found your people. Follow to join a community of Crime Junkies! Crime Junkie is presented by audiochuck Media Company.',
            ARRAY['true crime'],
            'https://image.simplecastcdn.com/images/a1a87b67-2865-4234-a087-b342aa30c358/ae42d51b-df99-4b19-bb3f-09f25598bcdd/3000x3000/crimejunkie-logo-registered.jpg?aid=rss_feed',
            461,
            1322200189,
            5,
            0,
            'https://crimejunkiepodcast.com',
            '{"name": "audiochuck"}',
            1759596025,
            'https://audiochuck.com',
            200,
            false,
            'application/xml',
            'https://feeds.simplecast.com/qm_9xx0g',
            'https://feeds.megaphone.fm/ADL9840290619',
            '{"name": "audiochuck"}',
            '2025-09-22 07:00:00+00',
            'en',
            '2017-12-18 00:01:00+00',
            9,
            5,
            3,
            'b8420ffacefdb2c30ba0313930229b5a',
            'simplecast.com'
        ),
        (
            '4e883d98-43d1-4ac7-8de8-4afc13244393'::uuid,
            'Up First from NPR',
            'up-first-from-npr-6b5a9e8d',
            'NPR''s Up First is the news you need to start your day. The three biggest stories of the day, with reporting and analysis from NPR News — in 10 minutes. Available weekdays at 6:30 a.m. ET, with hosts Leila Fadel, Steve Inskeep, Michel Martin and A Martinez. Also available on Saturdays at 9 a.m. ET, with Ayesha Rascoe and Scott Simon. On Sundays, hear a longer exploration behind the headlines with Ayesha Rascoe on "The Sunday Story," available by 8 a.m. ET. Subscribe and listen, then support your local NPR station at donate.npr.org.<br><br><em>Support NPR''s reporting by subscribing to Up First+ and unlock sponsor-free listening. Learn more at plus.npr.org/upfirst</em>',
            ARRAY['news', 'daily'],
            'https://media.npr.org/assets/img/2022/09/23/up-first_tile_npr-network-01_sq-9581cb7789a0e9f693d45b7d9f8a63c370423e2a.jpg?s=1400&c=66&f=jpg',
            499,
            1222114325,
            6,
            0,
            'https://npr.org/podcasts/510318/up-first',
            '{"name": "NPR"}',
            1760828399,
            'https://www.npr.org/podcasts/510318/up-first',
            200,
            false,
            'text/xml;charset=UTF-8',
            'https://feeds.npr.org/510318/podcast.xml',
            'https://feeds.npr.org/510318/podcast.xml',
            '{"name": "NPR"}',
            '2025-10-18 12:39:57+00',
            'en-us',
            '2024-06-28 10:05:30+00',
            9,
            5,
            1,
            '062f3b98d7c141fb35154ee2fc263204',
            'npr.org'
        ),
        (
            'ccd308a6-2c1e-4d97-9cd5-c2dbc2e737df'::uuid,
            'Armchair Expert with Dax Shepard',
            'armchair-expert-with-dax-shepard-2f9c4a7e',
            '<p>Hi, I''m Dax Shepard, and I love talking to people. I am endlessly fascinated by the messiness of being human, and I find people who are vulnerable and honest about their struggles and shortcomings to be incredibly sexy. I invite you to join me as I explore other people''s stories. We will celebrate, above all, the challenges and setbacks that ultimately lead to growth and betterment. What qualifies me for such an endeavor? More than a decade of sobriety, a degree in Anthropology and four years of improv training. I will attempt to discover human "truths" without any laboratory work, clinical trials or data collection. I will be, in the great tradition of 16th-century scientists, an Armchair Expert.</p><p>Follow Armchair Expert on the Wondery App or wherever you get your podcasts. Watch new content on YouTube or listen to Armchair Expert early and ad-free by joining Wondery+ in the Wondery App, Apple Podcasts, or Spotify. Start your free trial by visiting <a href="http://wondery.com/l',
            ARRAY['comedy', 'tv', 'film', 'music'],
            'https://content.production.cdn.art19.com/images/d6/39/3e/7c/d6393e7c-2c94-4bf8-ace5-22c075450625/5462340d2d523ce16f25efbd2b425f6ecdbdaa718e8222c7da564ce73eaaeca491e30d8a10cf99e9d351bdb65daad1681b4e54f264672188be0469655bad9155.jpeg',
            939,
            1345682353,
            8,
            0,
            'https://armchairexpertpod.com',
            '{"name": "Armchair Umbrella"}',
            1759515769,
            'https://wondery.com/shows/armchair-expert-with-dax-shepard/',
            200,
            false,
            'application/xml',
            'https://rss.art19.com/armchair-expert',
            'https://feeds.simplecast.com/qf4XXrnI',
            '{"name": "Armchair Expert | Wondery"}',
            '2025-09-26 07:35:00+00',
            'en',
            '2018-02-06 21:00:00+00',
            9,
            5,
            1,
            'c5456c563c51ded6baa8f65947d62e1c',
            'art19.com'
        ),
        (
            '064e0bdf-1015-4bda-ba75-739099ee7ba8'::uuid,
            'Shawn Ryan Show',
            'shawn-ryan-show-8d1e5f9a',
            '<p>The "Shawn Ryan Show" is hosted by Shawn Ryan, former U.S. Navy SEAL, CIA Contractor, and Founder of Vigilance Elite. We tell REAL stories about REAL people from all walks of life. We discuss the ups and downs, wins and losses, successes and struggles, the good and bad in a respectful but candid way with our guest. We''re better than entertainment, we''re the REAL thing. Please enjoy the show.</p>',
            ARRAY['society', 'culture', 'philosophy'],
            'https://megaphone.imgix.net/podcasts/c8f5c08a-65ec-11ed-9372-0ba8e8e7be01/image/db5ccecdf2c7562d03db681d37d4c9b1.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress',
            292,
            1492492083,
            9,
            0,
            'https://shawnryanshow.com',
            '{"name": "Shawn Ryan"}',
            1759612790,
            'shawnryanshow.com',
            200,
            false,
            'application/rss+xml; charset=utf-8',
            'https://feeds.megaphone.fm/WWO7410387571',
            'https://feeds.buzzsprout.com/776699.rss',
            '{"name": "Shawn Ryan Show"}',
            '2025-09-25 10:00:00+00',
            'en-us',
            '2019-12-20 16:00:00+00',
            9,
            -1,
            2,
            '85c0309b94830731cd30dd6fa6c24987',
            'megaphone.fm'
        ),
        (
            'd997d84d-dec0-4125-a06a-6ea557b1cc0d'::uuid,
            'Call Her Daddy',
            'call-her-daddy-4c7b2a6f',
            'The most-listened to podcast by women, Alex Cooper''s Call Her Daddy has been creating conversation since 2018. From deep, honest discussions to laugh-out-loud moments, Cooper cuts through the BS with exciting guests and bold topics. New episodes drop every Wednesday, with throwback episodes every Friday. Want more? Join the Daddy Gang @callherdaddy.',
            ARRAY['comedy'],
            'https://image.simplecastcdn.com/images/8436e3c1-2479-4466-ac48-fa58259960bb/332db50f-ffde-4cac-9096-536fc9b28683/3000x3000/sxm-cover-call-her-daddy-r2025-3000x3000-final.jpg?aid=rss_feed',
            510,
            1418960261,
            10,
            0,
            'https://callherdaddy.com',
            '{"name": "Alex Cooper"}',
            1759617879,
            'https://iamunwell.com/',
            200,
            false,
            'application/xml; charset=utf-8',
            'https://feeds.simplecast.com/mKn_QmLS',
            'https://mcsorleys.barstoolsports.com/feed/call-her-daddy',
            '{"name": "Alex Cooper"}',
            '2025-09-26 07:00:00+00',
            'en',
            '2018-10-03 13:10:00+00',
            9,
            5,
            1,
            '110daab663f860fb2969c365696c07bc',
            'simplecast.com'
        ),
        (
            '0f8c7db4-0222-4d04-a9ed-93294d6e0e55'::uuid,
            'The Journal.',
            'the-journal-9a3e7c1d',
            '<p>The most important stories about money, business and power. Hosted by Ryan Knutson and Jessica Mendoza. The Journal is a co-production of Spotify and The Wall Street Journal.</p><p><br></p><p>Get show merch here: <a href="https://wsjshop.com/collections/clothing">https://wsjshop.com/collections/clothing</a></p>',
            ARRAY['news'],
            'https://megaphone.imgix.net/podcasts/b84f9932-8174-11e9-bbd8-7f261513f0c9/image/d84a4f4d55158df9d14f6f2d4b219a28.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress',
            300,
            1469394914,
            14,
            0,
            'https://wsj.com/podcasts/the-journal',
            '{"name": "The Wall Street Journal & Spotify Studios"}',
            1759611797,
            'https://www.wsj.com/podcasts/the-journal',
            200,
            false,
            'application/xml; charset=utf-8',
            'https://video-api.wsj.com/podcast/rss/wsj/the-journal',
            'https://video-api.wsj.com/podcast/rss/wsj/the-journal',
            '{"name": "The Wall Street Journal"}',
            '2025-09-26 20:00:00+00',
            'en',
            '2024-09-05 20:00:00+00',
            9,
            5,
            1,
            '1eabb6a6dd4ad643164cc0b85593fe31',
            'wsj.com'
        ),
        (
            '4e5eee8b-284d-4cfd-8b0d-1ffa188d9c8e'::uuid,
            'The Mel Robbins Podcast',
            'the-mel-robbins-podcast-6f2d8e4a',
            'You can change your life and Mel Robbins will show you how. The Mel Robbins Podcast is the #1 podcast on the globe for a reason: Mel''s simple, research-backed advice has changed millions of people''s lives, and in every episode, she''s giving you all her hard-fought secrets, science-backed tools, and deeply personal stories, so you can change yours too. If you''re a new listener, you''re in the right place. Every episode will empower you to create a better life and help you take a step toward the life you want. Want more? Follow along at @melrobbinsSubscribe to SiriusXM Podcasts+ to listen to new episodes of The Mel Robbins Podcast ad-free.Start a free trial now on Apple Podcasts or by visiting siriusxm.com/podcastsplus.',
            ARRAY['education', 'self improvement', 'health', 'fitness', 'mental', 'society', 'culture'],
            'https://image.simplecastcdn.com/images/8436e3c1-2479-4466-ac48-fa58259960bb/7723b0c5-0da6-4cbc-b482-26e1e19ffddd/3000x3000/sxm-cover-melrobbins-r2025-3000x3000-final-white.jpg?aid=rss_feed',
            329,
            1646101002,
            15,
            0,
            'https://melrobbins.com',
            '{"name": "Mel Robbins"}',
            1759531030,
            'https://www.siriusxm.com',
            200,
            false,
            '',
            'https://feeds.simplecast.com/UCwaTX1J',
            'https://feeds.simplecast.com/UCwaTX1J',
            '{"name": "SiriusXM Podcasts"}',
            '2025-09-25 04:05:00+00',
            'en',
            '2022-09-20 16:00:00+00',
            9,
            5,
            1,
            '5a5ba6a73ece5b4ed31ff69202c00596',
            'simplecast.com'
        ),
        (
            'bd88cddb-fc9a-486d-9816-317af838d390'::uuid,
            'Pardon My Take',
            'pardon-my-take-1b8c5d7f',
            '<p><p>On "Pardon My Take," Big Cat & PFT Commenter deliver the loudest and most correct sports takes in the history of the spoken word. Daily topics, guests, and an inability to tell what the hosts might be doing will make this your new favorite sports talk show. This is a podcast that will without a doubt change your life for the better- guaranteed, or your money back. *Pretend a reggaeton air horn is going off right now* PMT.</p></p><br /><p>You can find every episode of this show on Apple Podcasts, Spotify or YouTube. Prime Members can listen ad-free on Amazon Music. For more, visit <a href="https://barstool.link/pardon-my-take">barstool.link/pardon-my-take</a></p>',
            ARRAY['sports', 'football'],
            'https://chumley.barstoolsports.com/union/2024/02/21/PMT-DK.994e7478.jpg?crop=3000%3A3000%2Csmart',
            910,
            1089022756,
            23,
            0,
            'https://barstoolsports.com/shows/pardon-my-take',
            '{"name": "Barstool Sports"}',
            1760813749,
            'https://www.barstoolsports.com/shows/pardon-my-take',
            200,
            false,
            'application/xml; charset=utf-8',
            'https://mcsorleys.barstoolsports.com/feed/pardon-my-take',
            'https://mcsorleys.barstoolsports.com/feed/pardon-my-take',
            '{"name": "Barstool Sports"}',
            '2025-09-26 05:48:00+00',
            '',
            '2019-09-27 07:49:00+00',
            9,
            5,
            1,
            'cd6c43eaef9497a597cc4004284321aa',
            'barstoolsports.com'
        ),
        (
            '71359a91-ca31-4225-b2f3-03eb9471e661'::uuid,
            'Bad Friends',
            'bad-friends-3e7a9c2b',
            '<p>Andrew Santino and Bobby Lee present BAD FRIENDS. New episodes every Monday!</p><p><br></p><p>FOLLOW BAD FRIENDS!</p><p>https://www.instagram.com/badfriendspod</p><p>https://patreon.com/badfriends</p><p>https://www.tiktok.com/@badfriendspodofficial</p><p>http://www.badfriendspod.com</p><p><br></p><p>Andrew Santino:</p><p>https://www.instagram.com/cheetosantino</p><p>https://twitter.com/CheetoSantino</p><p>https://www.youtube.com/andrewsantinowhiskeyginger</p><p><br></p><p>Bobby Lee:</p><p>https://www.instagram.com/bobbyleelive</p><p>https://twitter.com/bobbyleelive</p><p>http://bit.ly/SubscribeToTigerBelly</p><p><br></p><p>A 7EQUIS production:</p><p>www.7equis.com</p><p>https://www.instagram.com/7equis</p>',
            ARRAY['comedy', 'stand-up'],
            'https://megaphone.imgix.net/podcasts/7ff4ef6e-e6b7-11ec-a598-dbd652a3d5be/image/709d771dd0b04ce8.jpeg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress',
            295,
            1496265971,
            16,
            0,
            'https://badfriendspod.com',
            '{"name": "Bobby Lee & Andrew Santino"}',
            1759616835,
            'https://www.badfriendspod.com',
            200,
            false,
            'application/rss+xml; charset=utf-8',
            'https://feeds.megaphone.fm/TPC1602991613',
            'https://feeds.simplecast.com/Oo9LX5FI',
            '{"name": "Bobby Lee & Andrew Santino"}',
            '2025-09-26 16:00:00+00',
            'en-us',
            '2020-02-17 08:05:00+00',
            9,
            5,
            2,
            '7754dd9a326eb0654054c1e87b3da29b',
            'megaphone.fm'
        ),
        (
            '9761ea6c-217f-4fae-97b3-84faa3dcdd00'::uuid,
            'NPR News Now',
            'npr-news-now-5d9f1e8c',
            'The latest news in five minutes. Updated hourly.',
            ARRAY['news', 'daily'],
            'https://media.npr.org/assets/img/2023/03/01/npr-news-now_square.png?s=1400&c=66',
            4,
            121493675,
            17,
            0,
            'https://npr.org/podcasts/500005/npr-news-now',
            '{"name": "NPR"}',
            1760813784,
            'https://www.npr.org/podcasts/500005/npr-news-now',
            200,
            false,
            'text/xml;charset=UTF-8',
            'https://feeds.npr.org/500005/podcast.xml',
            'https://feeds.npr.org/500005/podcast.xml',
            '{"name": "NPR"}',
            '2025-10-18 18:00:00+00',
            'en-us',
            '2023-11-30 20:30:51+00',
            9,
            5,
            1,
            '13ec9d32dce6f2dedc60cb64acf1a227',
            'npr.org'
        ),
        (
            '9f2603e9-3f4d-4de3-8e21-a6eba06b1bbb'::uuid,
            'Smosh Reads Reddit Stories',
            'smosh-reads-reddit-stories-7c2f4a6e',
            '',
            ARRAY['comedy', 'society', 'culture', 'relationships'],
            'https://audioboom.com/i/42378935.jpg',
            127,
            1697425543,
            18,
            0,
            'https://smosh.com',
            '{"name": "Smosh"}',
            1759638791,
            'https://audioboom.com/channels/5148149',
            200,
            false,
            '',
            'https://audioboom.com/channels/5148149.rss',
            'https://feeds.megaphone.fm/smoshreadsredditstories',
            '{"name": ""}',
            '2025-09-27 17:00:00+00',
            'en',
            '2022-11-24 18:00:00+00',
            9,
            5,
            2,
            '90b515878b92e755a3653fd52ceeefc3',
            'audioboom.com'
        ),
        (
            'dcb8c0f0-d492-4b76-9478-c483a5940e2d'::uuid,
            'The Tim Dillon Show',
            'the-tim-dillon-show-4e8b1c9d',
            '',
            ARRAY['comedy', 'news', 'commentary'],
            'https://audioboom.com/i/40034741/s=1400x1400/el=1/rt=fill.jpg',
            321,
            1135137367,
            20,
            0,
            'https://timdilloncomedy.com',
            '{"name": "The Tim Dillon Show"}',
            1760830323,
            'http://timdilloncomedy.com',
            200,
            false,
            'application/xml; charset=utf-8',
            'https://audioboom.com/channels/5093219.rss',
            'https://rss.art19.com/tim-dillon-is-going-to-hell',
            '{"name": "Audioboom"}',
            '2025-09-27 18:00:00+00',
            'en-us',
            '2019-04-28 04:00:00+00',
            9,
            5,
            2,
            '330e23b2ff4964a9a0dd98cb93389712',
            'audioboom.com'
        ),
        (
            '6d7deb11-15ad-4728-94f5-676cc44326df'::uuid,
            'Morbid',
            'morbid-8f3a7d1c',
            'It''s a lighthearted nightmare in here, weirdos! Morbid is a true crime, creepy history and all things spooky podcast hosted by an autopsy technician and a hairstylist. Join us for a heavy dose of research with a dash of comedy thrown in for flavor.Subscribe to SiriusXM Podcasts+ to listen to new episodes of Morbid ad-free.Start a free trial now on Apple Podcasts or by visiting siriusxm.com/podcastsplus.',
            ARRAY['comedy', 'true crime'],
            'https://image.simplecastcdn.com/images/3c9c3c2a-a53f-40bd-9d24-bdb387b03fb1/63cc4f36-fd5e-4f32-82e3-a2185ea81abf/3000x3000/sxm-cover-morbid-3000x3000-final.jpg?aid=rss_feed',
            772,
            1379959217,
            21,
            0,
            'https://morbidpodcast.com',
            '{"name": "Ash Kelley & Alaina Urquhart"}',
            1759558148,
            'https://morbid-53aa329e.simplecast.com',
            200,
            false,
            'application/rss+xml; charset=utf-8',
            'https://feeds.simplecast.com/ohmVlJZQ',
            'https://audioboom.com/channels/4997220.rss',
            '{"name": "Ash Kelley & Alaina Urquhart"}',
            '2025-09-25 07:00:00+00',
            'en',
            '2018-05-01 21:18:29+00',
            9,
            5,
            1,
            '79a062360c2111f4c82cdadd9088d165',
            'simplecast.com'
        ),
        (
            '99157d6b-a144-445a-a731-b6c84c417486'::uuid,
            'Dateline NBC',
            'dateline-nbc-2a9c5e7f',
            'Current and classic episodes, featuring compelling true-crime mysteries, powerful documentaries and in-depth investigations.   Follow now to get the latest episodes of Dateline NBC completely free, or subscribe to Dateline Premium for ad-free listening and exclusive bonus content: DatelinePremium.com',
            ARRAY['news', 'society', 'culture', 'true crime'],
            'https://image.simplecastcdn.com/images/ae183fe2-c634-458a-93dd-5770f0676f77/b010809a-c311-425c-9325-2235c21e6939/3000x3000/7f0421f73d2ce0ca272e392c937e1a301285d44fe7c6d710c2844d80c0c7bb1a3e9838ac03ee80fc64199891cb9d5c6e9d4490f5081fb379c0ab2317f2cadf14.jpeg?aid=rss_feed',
            695,
            1464919521,
            22,
            0,
            'https://nbc.com/dateline',
            '{"name": "NBC News"}',
            1759619794,
            'https://www.nbcnews.com/dateline',
            200,
            false,
            'application/xml',
            'https://podcastfeeds.nbcnews.com/dateline-nbc',
            'https://podcastfeeds.nbcnews.com/dateline-nbc',
            '{"name": "NBC News"}',
            '2025-09-25 11:16:03+00',
            'en',
            '2019-05-21 22:09:00+00',
            9,
            5,
            1,
            'f746aeaca45a2f235bbef48eb4a48295',
            'nbcnews.com'
        ),
        (
            'd9368195-465a-4862-ac87-1de1c580f262'::uuid,
            'PBD Podcast',
            'pbd-podcast-6d1f8b4e',
            'The PBD Podcast, hosted by Patrick Bet-David, delivers engaging conversations on business, entrepreneurship, current events, politics, and sports. Live every Monday, Wednesday, and Friday at 9:00 AM EST with the Home Team and special guests, the show brings real-time reactions and dynamic discussions from the VAULT inside Valuetainment''s Fort Lauderdale studio. Every Tuesday and Thursday at 9:00 AM EST, tune in for exclusive interviews with top entrepreneurs, leaders, and newsmakers from around the world.',
            ARRAY['business'],
            'https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/7893453/7893453-1741013854606-58d9598ad5825.jpg',
            722,
            1526697745,
            25,
            0,
            'https://valuetainment.com',
            '{"name": "PBD Podcast"}',
            1759609682,
            'http://www.patrickbetdavid.com',
            200,
            false,
            'application/rss+xml; charset=utf-8',
            'https://anchor.fm/s/2fa50a94/podcast/rss',
            'https://anchor.fm/s/2fa50a94/podcast/rss',
            '{"name": "PBD Podcast"}',
            '2025-09-26 15:56:22+00',
            'en-us',
            '2020-08-05 13:54:16+00',
            9,
            5,
            1,
            '354cc642110e79533ca29c2cece7fa53',
            'anchor.fm'
        ),
        (
            '5e04ca0a-abe4-4a5c-b0e7-e374bb8498c1'::uuid,
            'The Bill Simmons Podcast',
            'the-bill-simmons-podcast-9e7c3a8d',
            '<p>HBO and The Ringer''s Bill Simmons hosts the most downloaded sports podcast of all time, with a rotating crew of celebrities, athletes, and media staples, as well as mainstays like Cousin Sal, Joe House, and a slew of other friends and family members who always happen to be suspiciously available.</p>',
            ARRAY['sports'],
            'https://megaphone.imgix.net/podcasts/ca047470-781a-11ea-9a10-cfa05a5eeb3b/image/adeaf1874b5905e45cdda5b8a8c218f9.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress',
            1000,
            1043699613,
            26,
            0,
            'https://theringer.com/bill-simmons-podcast',
            '{"name": "The Ringer"}',
            1760815373,
            'https://www.theringer.com',
            200,
            false,
            'application/xml; charset=utf-8',
            'https://feeds.megaphone.fm/the-bill-simmons-podcast',
            'https://feeds.megaphone.fm/the-bill-simmons-podcast',
            '{"name": "The Ringer"}',
            '2025-09-26 01:53:00+00',
            'en',
            '2019-02-04 07:08:05+00',
            9,
            5,
            1,
            'b5edab02767a56f4cf7b5b7dc39c8f66',
            'megaphone.fm'
        )
    RETURNING id, name, slug, image_url
)

-- Insert podcast nomination votes (merged table - each vote is a nomination)
, inserted_nomination_votes AS (
    INSERT INTO podcast_nomination_votes (podcast_id, voter_id, x_handle, comment, image_url)
    SELECT 
        p.id,
        prof.id,
        CASE 
            -- The Joe Rogan Experience nominations
            WHEN p.name = 'The Joe Rogan Experience' AND prof.first_name = 'Shiro+23' THEN '@elonmusk'
            WHEN p.name = 'The Joe Rogan Experience' AND prof.first_name = 'Ankit+23' THEN '@sama'
            
            -- The Tucker Carlson Show nominations
            WHEN p.name = 'The Tucker Carlson Show' AND prof.first_name = 'Shiro+23' THEN '@realalexjones'
            WHEN p.name = 'The Tucker Carlson Show' AND prof.first_name = 'Ankit+23' THEN '@kenburns'
            
            -- The Daily nominations  
            WHEN p.name = 'The Daily' AND prof.first_name = 'Shiro+23' THEN '@samharris'
            WHEN p.name = 'The Daily' AND prof.first_name = 'Ankit+23' THEN '@profemilyoster'
            
            -- This Past Weekend w/ Theo Von nominations
            WHEN p.name = 'This Past Weekend w/ Theo Von' AND prof.first_name = 'Shiro+23' THEN '@melindagates'
            WHEN p.name = 'This Past Weekend w/ Theo Von' AND prof.first_name = 'Ankit+23' THEN '@cdibona'
            
            -- Crime Junkie nominations
            WHEN p.name = 'Crime Junkie' AND prof.first_name = 'Shiro+23' THEN '@ibramxk'
            WHEN p.name = 'Crime Junkie' AND prof.first_name = 'Ankit+23' THEN '@shakasenghor'
            
            -- Up First from NPR nominations
            WHEN p.name = 'Up First from NPR' AND prof.first_name = 'Shiro+23' THEN '@neiltyson'
            WHEN p.name = 'Up First from NPR' AND prof.first_name = 'Ankit+23' THEN '@themarginalian'
            
            -- Armchair Expert with Dax Shepard nominations
            WHEN p.name = 'Armchair Expert with Dax Shepard' AND prof.first_name = 'Shiro+23' THEN '@foundmyfitness'
            WHEN p.name = 'Armchair Expert with Dax Shepard' AND prof.first_name = 'Ankit+23' THEN '@joeribillast'
            
            -- Shawn Ryan Show nominations
            WHEN p.name = 'Shawn Ryan Show' AND prof.first_name = 'Shiro+23' THEN '@alexhormozi'
            WHEN p.name = 'Shawn Ryan Show' AND prof.first_name = 'Ankit+23' THEN '@nataliefoster'
            
            -- Call Her Daddy nominations
            WHEN p.name = 'Call Her Daddy' AND prof.first_name = 'Shiro+23' THEN '@janetmock'
            WHEN p.name = 'Call Her Daddy' AND prof.first_name = 'Ankit+23' THEN '@kiinewkwe'
            
            -- The Journal. nominations
            WHEN p.name = 'The Journal.' AND prof.first_name = 'Shiro+23' THEN '@shirohonda64301'
            WHEN p.name = 'The Journal.' AND prof.first_name = 'Ankit+23' THEN '@0xankit'
            
            -- The Mel Robbins Podcast nominations
            WHEN p.name = 'The Mel Robbins Podcast' AND prof.first_name = 'Shiro+23' THEN '@kiinewkwe'
            WHEN p.name = 'The Mel Robbins Podcast' AND prof.first_name = 'Ankit+23' THEN '@profemilyoster'
            
            -- Pardon My Take nominations
            WHEN p.name = 'Pardon My Take' AND prof.first_name = 'Shiro+23' THEN '@kendricklamar'
            WHEN p.name = 'Pardon My Take' AND prof.first_name = 'Ankit+23' THEN '@shirohonda64301'
            
            -- Bad Friends nominations
            WHEN p.name = 'Bad Friends' AND prof.first_name = 'Shiro+23' THEN '@samharris'
            WHEN p.name = 'Bad Friends' AND prof.first_name = 'Ankit+23' THEN '@nolananalyst'
            
            -- NPR News Now nominations
            WHEN p.name = 'NPR News Now' AND prof.first_name = 'Shiro+23' THEN '@themarginalian'
            WHEN p.name = 'NPR News Now' AND prof.first_name = 'Ankit+23' THEN '@tyler'
            
            -- Smosh Reads Reddit Stories nominations
            WHEN p.name = 'Smosh Reads Reddit Stories' AND prof.first_name = 'Shiro+23' THEN '@nardwuar'
            WHEN p.name = 'Smosh Reads Reddit Stories' AND prof.first_name = 'Ankit+23' THEN '@marcgoodwin'
            
            -- The Tim Dillon Show nominations
            WHEN p.name = 'The Tim Dillon Show' AND prof.first_name = 'Shiro+23' THEN '@neiltyson'
            WHEN p.name = 'The Tim Dillon Show' AND prof.first_name = 'Ankit+23' THEN '@kingjames'
            
            -- Morbid nominations
            WHEN p.name = 'Morbid' AND prof.first_name = 'Shiro+23' THEN '@elonmusk'
            WHEN p.name = 'Morbid' AND prof.first_name = 'Ankit+23' THEN '@sama'
            
            -- Dateline NBC nominations
            WHEN p.name = 'Dateline NBC' AND prof.first_name = 'Shiro+23' THEN '@leraboroditsky'
            WHEN p.name = 'Dateline NBC' AND prof.first_name = 'Ankit+23' THEN '@janetmock'
            
            -- PBD Podcast nominations
            WHEN p.name = 'PBD Podcast' AND prof.first_name = 'Shiro+23' THEN '@kendricklamar'
            WHEN p.name = 'PBD Podcast' AND prof.first_name = 'Ankit+23' THEN '@0xankit'
            
            -- The Bill Simmons Podcast nominations
            WHEN p.name = 'The Bill Simmons Podcast' AND prof.first_name = 'Shiro+23' THEN '@kiinewkwe'
            WHEN p.name = 'The Bill Simmons Podcast' AND prof.first_name = 'Ankit+23' THEN '@nataliefoster'
        END,
        CASE 
            -- The Joe Rogan Experience nominations
            WHEN p.name = 'The Joe Rogan Experience' AND prof.first_name = 'Shiro+23' THEN 'Elon Musk always delivers fascinating conversations about innovation, space exploration, and technology. His unique perspective on multiple industries would make for an engaging discussion.'
            WHEN p.name = 'The Joe Rogan Experience' AND prof.first_name = 'Ankit+23' THEN 'Sam Altman would bring incredible insights about AI development and the future of technology. His experience leading OpenAI makes him perfect for discussing the implications of artificial intelligence.'
            
            -- The Tucker Carlson Show nominations
            WHEN p.name = 'The Tucker Carlson Show' AND prof.first_name = 'Shiro+23' THEN 'Alex Jones brings a unique controversial perspective that would create compelling dialogue about media, free speech, and political discourse.'
            WHEN p.name = 'The Tucker Carlson Show' AND prof.first_name = 'Ankit+23' THEN 'LeBron James would provide a powerful voice on social issues, athlete activism, and the intersection of sports and politics.'
            
            -- The Daily nominations
            WHEN p.name = 'The Daily' AND prof.first_name = 'Shiro+23' THEN 'Sam Harris brings philosophical depth and critical thinking skills that would enhance discussions about current events and their deeper implications.'
            WHEN p.name = 'The Daily' AND prof.first_name = 'Ankit+23' THEN 'Emily Oster''s data-driven approach to complex social issues would provide valuable analytical perspective on news stories.'
            
            -- This Past Weekend w/ Theo Von nominations
            WHEN p.name = 'This Past Weekend w/ Theo Von' AND prof.first_name = 'Shiro+23' THEN 'Melinda Gates would bring insights on philanthropy, global health, and social impact that would create meaningful conversations.'
            WHEN p.name = 'This Past Weekend w/ Theo Von' AND prof.first_name = 'Ankit+23' THEN 'Chris DiBona''s open source expertise and tech industry experience would create engaging discussions about innovation and technology culture.'
            
            -- Crime Junkie nominations
            WHEN p.name = 'Crime Junkie' AND prof.first_name = 'Shiro+23' THEN 'Ibram X. Kendi''s research on social justice could provide important perspectives on systemic issues in criminal justice and how they relate to true crime stories.'
            WHEN p.name = 'Crime Junkie' AND prof.first_name = 'Ankit+23' THEN 'Shaka Senghor''s personal experience with the criminal justice system would bring powerful firsthand insights to true crime discussions.'
            
            -- Up First from NPR nominations
            WHEN p.name = 'Up First from NPR' AND prof.first_name = 'Shiro+23' THEN 'Neil deGrasse Tyson would bring scientific literacy and clear communication skills to help explain complex news stories.'
            WHEN p.name = 'Up First from NPR' AND prof.first_name = 'Ankit+23' THEN 'Maria Popova''s ability to connect diverse ideas and synthesize information would enhance news analysis and commentary.'
            
            -- Armchair Expert with Dax Shepard nominations
            WHEN p.name = 'Armchair Expert with Dax Shepard' AND prof.first_name = 'Shiro+23' THEN 'Dr. Rhonda Patrick''s research on nutrition, brain health, and longevity would create fascinating discussions about wellness and personal optimization.'
            WHEN p.name = 'Armchair Expert with Dax Shepard' AND prof.first_name = 'Ankit+23' THEN 'Joeri Billast''s Web3 and marketing expertise would bring modern technology perspectives to discussions about entrepreneurship and digital transformation.'
            
            -- Shawn Ryan Show nominations
            WHEN p.name = 'Shawn Ryan Show' AND prof.first_name = 'Shiro+23' THEN 'Alex Hormozi''s business insights and entrepreneurship journey would resonate with the show''s focus on real stories of success and perseverance.'
            WHEN p.name = 'Shawn Ryan Show' AND prof.first_name = 'Ankit+23' THEN 'Natalie Foster''s economic policy expertise would provide valuable perspectives on economic security and the future of work.'
            
            -- Call Her Daddy nominations
            WHEN p.name = 'Call Her Daddy' AND prof.first_name = 'Shiro+23' THEN 'Janet Mock''s storytelling expertise and advocacy work would bring powerful personal narratives about identity, relationships, and empowerment.'
            WHEN p.name = 'Call Her Daddy' AND prof.first_name = 'Ankit+23' THEN 'Tia Kennedy''s advocacy work and indigenous perspectives would bring important voices to conversations about identity and empowerment.'
            
            -- The Journal. nominations
            WHEN p.name = 'The Journal.' AND prof.first_name = 'Shiro+23' THEN 'Shiro Honda''s blockchain and technology expertise would provide cutting-edge perspectives on fintech and the future of business.'
            WHEN p.name = 'The Journal.' AND prof.first_name = 'Ankit+23' THEN 'Ankit''s Web3 expertise would enhance discussions about cryptocurrency, decentralized finance, and the future of financial markets.'
            
            -- The Mel Robbins Podcast nominations
            WHEN p.name = 'The Mel Robbins Podcast' AND prof.first_name = 'Shiro+23' THEN 'Tia Kennedy''s advocacy work and perspectives on decolonial education would create meaningful conversations about identity and empowerment.'
            WHEN p.name = 'The Mel Robbins Podcast' AND prof.first_name = 'Ankit+23' THEN 'Emily Oster''s data-driven approach to life decisions would provide valuable insights into making better choices for personal development.'
            
            -- Pardon My Take nominations
            WHEN p.name = 'Pardon My Take' AND prof.first_name = 'Shiro+23' THEN 'Kendrick Lamar''s artistic genius and cultural influence would create fascinating conversations about sports, culture, and creative expression.'
            WHEN p.name = 'Pardon My Take' AND prof.first_name = 'Ankit+23' THEN 'Shiro Honda''s unique perspectives on technology and culture would bring interesting discussions about how innovation impacts sports.'
            
            -- Bad Friends nominations
            WHEN p.name = 'Bad Friends' AND prof.first_name = 'Shiro+23' THEN 'Sam Harris brings philosophical depth and thoughtfulness that would create interesting contrasts with comedy while discussing consciousness and human behavior.'
            WHEN p.name = 'Bad Friends' AND prof.first_name = 'Ankit+23' THEN 'Christopher Nolan''s film expertise would bring unique cinematic perspectives and storytelling insights to comedic conversations.'
            
            -- NPR News Now nominations
            WHEN p.name = 'NPR News Now' AND prof.first_name = 'Shiro+23' THEN 'Maria Popova''s ability to connect diverse ideas and synthesize information would enhance news analysis and provide deeper context to current events.'
            WHEN p.name = 'NPR News Now' AND prof.first_name = 'Ankit+23' THEN 'Tyler Winklevoss''s entrepreneurship and cryptocurrency experience would provide valuable perspectives on business and technology news.'
            
            -- Smosh Reads Reddit Stories nominations
            WHEN p.name = 'Smosh Reads Reddit Stories' AND prof.first_name = 'Shiro+23' THEN 'Nardwuar''s unique interview style and vast knowledge of pop culture would bring entertaining insights to Reddit story discussions.'
            WHEN p.name = 'Smosh Reads Reddit Stories' AND prof.first_name = 'Ankit+23' THEN 'Marc Goodwin''s pastoral perspective would add interesting moral and philosophical dimensions to discussions about internet stories.'
            
            -- The Tim Dillon Show nominations
            WHEN p.name = 'The Tim Dillon Show' AND prof.first_name = 'Shiro+23' THEN 'Neil deGrasse Tyson would bring scientific literacy and communication skills that would create entertaining and educational comedic discussions.'
            WHEN p.name = 'The Tim Dillon Show' AND prof.first_name = 'Ankit+23' THEN 'LeBron James'' influence in sports and activism would provide entertaining discussions about celebrity, wealth, and social issues.'
            
            -- Morbid nominations
            WHEN p.name = 'Morbid' AND prof.first_name = 'Shiro+23' THEN 'Elon Musk''s unconventional thinking and wide-ranging interests could provide unique perspectives on the psychology of innovation and extreme behavior.'
            WHEN p.name = 'Morbid' AND prof.first_name = 'Ankit+23' THEN 'Sam Altman''s insights on AI and technology could add interesting discussions about how technology relates to crime investigation and prevention.'
            
            -- Dateline NBC nominations
            WHEN p.name = 'Dateline NBC' AND prof.first_name = 'Shiro+23' THEN 'Lera Boroditsky''s cognitive science research could provide insights into the psychology of criminal behavior and how language shapes our understanding of crime.'
            WHEN p.name = 'Dateline NBC' AND prof.first_name = 'Ankit+23' THEN 'Janet Mock''s storytelling expertise would bring powerful narrative perspectives to the documentary format of crime investigations.'
            
            -- PBD Podcast nominations
            WHEN p.name = 'PBD Podcast' AND prof.first_name = 'Shiro+23' THEN 'Kendrick Lamar''s artistic vision and cultural influence would create compelling discussions about creativity, business, and cultural impact.'
            WHEN p.name = 'PBD Podcast' AND prof.first_name = 'Ankit+23' THEN 'Ankit''s Web3 expertise would create engaging discussions about the future of finance, entrepreneurship, and decentralized technologies.'
            
            -- The Bill Simmons Podcast nominations
            WHEN p.name = 'The Bill Simmons Podcast' AND prof.first_name = 'Shiro+23' THEN 'Tia Kennedy''s advocacy work would bring important perspectives on social justice and how it intersects with sports culture.'
            WHEN p.name = 'The Bill Simmons Podcast' AND prof.first_name = 'Ankit+23' THEN 'Natalie Foster''s economic policy expertise would enhance discussions about sports economics and the business of athletics.'
            
            ELSE 'Would bring valuable insights and perspective to the show based on their unique background and expertise.'
        END,
        NULL  -- image_url - will be generated by AI later
    FROM (
        SELECT id, name 
        FROM inserted_podcasts
    ) p
    CROSS JOIN (
        SELECT id, first_name, last_name
        FROM inserted_profiles 
        WHERE first_name IN ('Shiro+23', 'Ankit+23')
        ORDER BY first_name  -- This ensures consistent ordering: Ankit+23, then Shiro+23
        LIMIT 2  -- 2 nominations per podcast (each creates a vote)
    ) prof
    RETURNING id, podcast_id, voter_id, x_handle, comment
)

-- Insert additional votes for existing nominations
, inserted_additional_votes AS (
    INSERT INTO podcast_nomination_votes (podcast_id, voter_id, x_handle)
    SELECT DISTINCT
        pnv.podcast_id,
        prof.id,
        pnv.x_handle
    FROM inserted_nomination_votes pnv
    CROSS JOIN (
        SELECT id
        FROM inserted_profiles 
        WHERE first_name IS NOT NULL 
        ORDER BY id
        LIMIT 8  -- Up to 8 additional voters per nomination
    ) prof
    WHERE prof.id != pnv.voter_id  -- Don't let the original nominator vote again
    AND random() < 0.6  -- 60% chance each profile votes for each nomination
    -- WHERE predicate matches the partial unique index idx_podcast_nom_votes_unique_voter
    -- installed by migration 20260112000001; without it Postgres can't pick the index and
    -- raises SQLSTATE 42P10 during seeding.
    ON CONFLICT (podcast_id, x_handle, voter_id) WHERE voter_id IS NOT NULL DO NOTHING
    RETURNING id, podcast_id, voter_id, x_handle
)

-- Insert podcast favorites
, inserted_favorites AS (
    INSERT INTO podcast_favorites (podcast_id, profile_id)
    SELECT 
        p.id,
        prof.id
    FROM (
        SELECT id 
        FROM inserted_podcasts
    ) p
    CROSS JOIN (
        SELECT id
        FROM inserted_profiles 
        WHERE first_name IS NOT NULL 
        ORDER BY id
        LIMIT 12  -- Up to 12 profiles can favorite each podcast
    ) prof
    WHERE random() < 0.4  -- 40% chance each profile favorites each podcast
    RETURNING id, podcast_id, profile_id
)

-- Insert speaker favorites
, inserted_speaker_favorites AS (
		INSERT INTO speaker_favorites (profile_id, x_handle, comment)
		SELECT 
				prof.id,
				speaker_handle,
				comment_text
		FROM (
				-- Create specific combinations of profiles favoriting speakers
				SELECT id, first_name FROM inserted_profiles WHERE first_name IS NOT NULL
		) prof
		CROSS JOIN (
				VALUES 
					-- Popular speakers from petition_speakers
					('@elonmusk', 'Love his innovation and forward-thinking approach to technology!'),
					('@joerogan', 'The Joe Rogan Experience is the best podcast platform for long-form conversations.'),
					('@bryanjohnson_', 'Biohacking and longevity research is fascinating. Bryan is a pioneer in this space.'),
					('@charliekirk11', 'Great conservative voice for young Americans.'),
					('@sama', 'Sam Altman''s insights on AI and the future are invaluable.'),
					('@robertfkennedyjr', 'Important perspective on health and environmental issues.'),
					('@gavinnewsom', 'Progressive leadership we need for the future.'),
					('@bigcat', 'Hilarious sports commentary and perfect interviewing style.'),
					('@realdonaldtrump', 'Bold leadership and America First policies.'),
					('@amelielasker', 'Fighting for independent authors and democratizing publishing.'),
					-- Popular speakers from reserved_profiles  
					('@neiltyson', 'Neil deGrasse Tyson makes science accessible and exciting for everyone.'),
					('@foundmyfitness', 'Dr. Rhonda Patrick''s research on nutrition and health is groundbreaking.'),
					('@alexhormozi', 'Business insights and entrepreneurship knowledge are top-notch.'),
					('@kingjames', 'Not just a basketball legend, but a role model and community leader.'),
					('@kendricklamar', 'Artistic genius who uses music to address important social issues.'),
					('@janetmock', 'Powerful storytelling and advocacy for marginalized communities.'),
					('@kenburns', 'Documentary filmmaking that preserves and illuminates American history.'),
					('@nardwuar', 'Unique interview style that brings out the best in every guest.'),
					('@themarginalian', 'Maria Popova''s work connecting literature, science, and philosophy is brilliant.'),
					('@samharris', 'Thoughtful analysis of complex philosophical and social issues.')
		) AS speaker_data(speaker_handle, comment_text)
		WHERE 
				-- Only create favorites for certain profile combinations to make it realistic
				(
						-- Tech-focused profiles favor tech speakers
						(prof.first_name IN ('Emma', 'Daniel', 'Ankit+23') AND speaker_handle IN ('@elonmusk', '@sama', '@bryanjohnson_'))
						OR
						-- Health/science profiles favor health/science speakers
						(prof.first_name IN ('David', 'Zoe', 'Olivia', 'Michael') AND speaker_handle IN ('@foundmyfitness', '@neiltyson', '@bryanjohnson_'))
						OR
						-- Entertainment/media profiles favor entertainment speakers
						(prof.first_name IN ('Sophia', 'Isabella', 'Noah') AND speaker_handle IN ('@joerogan', '@bigcat', '@nardwuar', '@kendricklamar'))
						OR
						-- Political/social profiles favor political speakers
						(prof.first_name IN ('James', 'Aisha', 'Harper', 'Charlotte') AND speaker_handle IN ('@charliekirk11', '@gavinnewsom', '@robertfkennedyjr', '@samharris'))
						OR
						-- Business/entrepreneurship profiles favor business speakers
						(prof.first_name IN ('Avery', 'Lucas', 'Sebastian') AND speaker_handle IN ('@alexhormozi', '@amelielasker', '@realdonaldtrump'))
						OR
						-- General favorites that anyone might have
						(speaker_handle IN ('@kingjames', '@janetmock', '@kenburns', '@themarginalian') AND random() < 0.3)
				)
		AND random() < 0.7  -- 70% chance of creating the favorite if conditions match
		RETURNING id, profile_id, x_handle
)


-- Add media content to petitions
, update_media AS (
    UPDATE petitions
    SET media = CASE 
        WHEN title = 'Gavin Newsom Calls Out JD Vance: Get Them to Debate' THEN 
            jsonb_build_array(
                jsonb_build_object(
                    'type', 'twitter',
                    'url', 'https://x.com/GavinNewsom/status/1926381625316642906',
                    'index', 0,
                    'title', 'Gavin Newsom''s Challenge',
                    'description', 'Governor Newsom calling out JD Vance for a debate'
                ),
                jsonb_build_object(
                    'type', 'youtube',
                    'url', 'https://www.youtube.com/watch?v=political-debate-2028',
                    'index', 1,
                    'title', '2028 Presidential Preview',
                    'description', 'Early look at potential 2028 presidential matchups'
                )
            )
        WHEN title = 'Urge OKC Fan T-Shirt Guy Juan Guerra to go on Pardon My Take!' THEN
            jsonb_build_array(
                jsonb_build_object(
                    'type', 'twitter',
                    'url', 'https://x.com/PardonMyTake/status/1926381625316642906',
                    'index', 0,
                    'title', 'PMT Begging Juan Guerra',
                    'description', 'Big Cat and PFT desperately trying to get Juan Guerra on the pod'
                ),
                jsonb_build_object(
                    'type', 'youtube',
                    'url', 'https://www.youtube.com/watch?v=juan-guerra-compilation',
                    'index', 1,
                    'title', 'Juan Guerra T-Shirt Moments',
                    'description', 'Every time the OKC fan refused the free playoff shirt'
                )
            )
        WHEN title = 'The Fallout: Elon Musk and Donald Trump Should Talk' THEN
            jsonb_build_array(
                jsonb_build_object(
                    'type', 'twitter',
                    'url', 'https://x.com/elonmusk/status/1926381625316642906',
                    'index', 0,
                    'title', 'Elon''s Perspective',
                    'description', 'Elon Musk''s take on political relationships and business'
                ),
                jsonb_build_object(
                    'type', 'youtube',
                    'url', 'https://www.youtube.com/watch?v=elon-trump-analysis',
                    'index', 1,
                    'title', 'The Elon-Trump Relationship',
                    'description', 'Deep dive into the evolving dynamic between tech and politics'
                )
            )
        ELSE media
    END
    WHERE title IN ('Gavin Newsom Calls Out JD Vance: Get Them to Debate', 'Urge OKC Fan T-Shirt Guy Juan Guerra to go on Pardon My Take!', 'The Fallout: Elon Musk and Donald Trump Should Talk')
    RETURNING id
)

-- Show summary of what was created
SELECT 
    'Profiles' as table_name,
    COUNT(*) as record_count
FROM profiles
UNION ALL
SELECT 
    'Petitions (total)' as table_name,
    COUNT(*) as record_count
FROM petitions
UNION ALL
SELECT 
    'Petitions (active)' as table_name,
    COUNT(*) as record_count
FROM petitions
WHERE deleted_at IS NULL
UNION ALL
SELECT 
    'Petition Signatures' as table_name,
    COUNT(*) as record_count
FROM petition_signatures
UNION ALL
SELECT 
    'Petition Referrals' as table_name,
    COUNT(*) as record_count
FROM petition_referrals
UNION ALL
SELECT 
    'Petition Backers' as table_name,
    COUNT(*) as record_count
FROM petition_backers
UNION ALL
SELECT 
    'Petition Backers (confirmed)' as table_name,
    COUNT(*) as record_count
FROM petition_backers
WHERE status = 'confirmed'
UNION ALL
SELECT 
    'Podcasts' as table_name,
    COUNT(*) as record_count
FROM podcasts
UNION ALL
SELECT 
    'Podcast Episodes' as table_name,
    COUNT(*) as record_count
FROM podcast_episodes
UNION ALL
SELECT 
    'Podcast Nomination Votes' as table_name,
    COUNT(*) as record_count
FROM podcast_nomination_votes
UNION ALL
SELECT 
    'Unique Nominations (podcast + x_handle)' as table_name,
    COUNT(DISTINCT (podcast_id, x_handle)) as record_count
FROM podcast_nomination_votes
UNION ALL
SELECT 
    'Podcast Favorites' as table_name,
    COUNT(*) as record_count
FROM podcast_favorites
UNION ALL
SELECT 
    'Speaker Favorites' as table_name,
    COUNT(*) as record_count
FROM speaker_favorites
ORDER BY table_name;

-- Update current amounts for petitions based on confirmed backers
-- This must be done AFTER all the backer data is inserted
UPDATE petitions 
SET current_amount = (
    SELECT COALESCE(SUM(pb.amount), 0)
    FROM petition_backers pb
    WHERE pb.petition_id = petitions.id
    AND pb.status = 'confirmed'
);

-- Verify the update worked
SELECT 
    p.title,
    p.current_amount,
    COUNT(pb.id) as total_backers,
    COUNT(CASE WHEN pb.status = 'confirmed' THEN 1 END) as confirmed_backers,
    SUM(CASE WHEN pb.status = 'confirmed' THEN pb.amount ELSE 0 END) as calculated_amount
FROM petitions p 
LEFT JOIN petition_backers pb ON p.id = pb.petition_id 
GROUP BY p.id, p.title, p.current_amount 
ORDER BY p.current_amount DESC;

-- Add additional media content to specific petitions
UPDATE petitions
SET media = jsonb_build_array(
    jsonb_build_object(
        'type', 'twitter',
        'url', 'https://x.com/GavinNewsom/status/1926381625316642906',
        'index', 0,
        'title', 'Gavin Newsom''s Challenge Tweet',
        'description', 'Governor Newsom calling out JD Vance for a debate on X'
    ),
    jsonb_build_object(
        'type', 'youtube',
        'url', 'https://www.youtube.com/watch?v=64lXQP6cs5M',
        'index', 1,
        'title', 'Political Debate Analysis',
        'description', 'Experts discuss the implications of a Newsom vs Vance debate'
    )
)
WHERE title = 'Gavin Newsom Calls Out JD Vance: Get Them to Debate';

UPDATE petitions
SET media = jsonb_build_array(
    jsonb_build_object(
        'type', 'twitter',
        'url', 'https://x.com/PardonMyTake/status/1926381625316642906',
        'index', 0,
        'title', 'Big Cat and PFT''s Plea',
        'description', 'Pardon My Take hosts begging Juan Guerra for an interview'
    ),
    jsonb_build_object(
        'type', 'youtube',
        'url', 'https://www.youtube.com/watch?v=juanguerra',
        'index', 1,
        'title', 'Juan Guerra T-Shirt Compilation',
        'description', 'Every time Juan Guerra refused the free T-shirt'
    )
)
WHERE title = 'Urge OKC Fan T-Shirt Guy Juan Guerra to go on Pardon My Take!';

UPDATE petitions
SET media = jsonb_build_array(
    jsonb_build_object(
        'type', 'twitter',
        'url', 'https://x.com/elonmusk/status/1926381625316642906',
        'index', 0,
        'title', 'Elon''s Latest Statement',
        'description', 'Elon Musk''s perspective on his relationship with Trump'
    ),
    jsonb_build_object(
        'type', 'youtube',
        'url', 'https://www.youtube.com/watch?v=elontrumpfallout',
        'index', 1,
        'title', 'The Elon-Trump Fallout Explained',
        'description', 'Analysis of the deteriorating relationship between two power figures'
    )
)
WHERE title = 'The Fallout: Elon Musk and Donald Trump Should Talk';

-- Re-enable triggers after seeding is complete
ALTER TABLE profiles ENABLE TRIGGER handle_x_profile_lookup_trigger;
ALTER TABLE profiles ENABLE TRIGGER update_profiles_username_trigger;
ALTER TABLE petitions ENABLE TRIGGER trigger_set_petition_slug;
ALTER TABLE petitions ENABLE TRIGGER trigger_update_petition_slug;
