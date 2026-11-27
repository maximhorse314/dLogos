"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import Button from "@/components/ui/atoms/button/Button";
import { Loader2 } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";

// Aliased: this module also constructs a DOM `new Image()` for preloading.
import NextImage from "next/image";
type Item = {
  person: string;
  personImage: string;
  podcast: string;
  podcastImage: string;
  podcastSlug: string;
  podcastId: string;
  podcastName: string;
  personHandle: string;
};

// Rotation cadence in milliseconds
const ROTATION_INTERVAL_MS = 2500;

// Testnet/Development data - Hardcoded podcast IDs from testnet database
const TESTNET_ITEMS: Item[] = [
  {
    person: "Drake",
    personImage: "/faces/drake.PNG",
    podcast: "The Joe Rogan Experience",
    podcastName: "The Joe Rogan Experience",
    podcastImage: "/podcasts/the_joe_rogan_experience.webp",
    podcastSlug: "the-joe-rogan-experience-684639a4",
    podcastId: "23bc333e-295a-48d9-b873-0e3d5e882f95",
    personHandle: "drake"
  },
  {
    person: "Beyoncé",
    personImage: "/faces/beyonce.jpg",
    podcast: "Call Her Daddy",
    podcastName: "Call Her Daddy",
    podcastImage: "/podcasts/call_her_daddy.jpg",
    podcastSlug: "call-her-daddy-4c7b2a6f",
    podcastId: "d997d84d-dec0-4125-a06a-6ea557b1cc0d",
    personHandle: "beyonce"
  },
  {
    person: "Bill Belichick",
    personImage: "/faces/bill.jpg",
    podcast: "Pardon My Take",
    podcastName: "Pardon My Take",
    podcastImage: "/podcasts/pardon_my_take.webp",
    podcastSlug: "pardon-my-take-1b8c5d7f",
    podcastId: "bd88cddb-fc9a-486d-9816-317af838d390",
    personHandle: "belichick_b"
  },
  {
    person: "Will Smith",
    personImage: "/faces/will.jpg",
    podcast: "Armchair Expert",
    podcastName: "Armchair Expert with Dax Shepard",
    podcastImage: "/podcasts/arm_chair_expert.webp",
    podcastSlug: "armchair-expert-with-dax-shepard-2f9c4a7e",
    podcastId: "ccd308a6-2c1e-4d97-9cd5-c2dbc2e737df",
    personHandle: "willsmith2real"
  },
  {
    person: "Bryan Johnson",
    personImage: "/faces/bryan.jpg",
    podcast: "The Daily",
    podcastName: "The Daily",
    podcastImage: "/podcasts/the_daily.webp",
    podcastSlug: "the-daily-5c4d3e2f",
    podcastId: "cb8d858a-3ef4-4645-8942-67e55c0927f2",
    personHandle: "bryan_johnson"
  },
  {
    person: "Howard Lutnick",
    personImage: "/faces/howard.jpg",
    podcast: "This Past Weekend",
    podcastName: "This Past Weekend w/ Theo Von",
    podcastImage: "/podcasts/this_past_weekend.webp",
    podcastSlug: "this-past-weekend-w-theo-von-7e9f1a2b",
    podcastId: "8a48dd07-8b6d-4b3c-9c7c-a82ffdeb5c3d",
    personHandle: "howardlutnick"
  },
  {
    person: "Ibram X. Kendi",
    personImage: "/faces/ibrahim.jpg",
    podcast: "The Joe Rogan Experience",
    podcastName: "The Joe Rogan Experience",
    podcastImage: "/podcasts/the_joe_rogan_experience.webp",
    podcastSlug: "the-joe-rogan-experience-684639a4",
    podcastId: "23bc333e-295a-48d9-b873-0e3d5e882f95",
    personHandle: "ibramxk"
  },
  {
    person: "Tommy Vietor",
    personImage: "/faces/tommy.jpg",
    podcast: "Pardon My Take",
    podcastName: "Pardon My Take",
    podcastImage: "/podcasts/pardon_my_take.webp",
    podcastSlug: "pardon-my-take-1b8c5d7f",
    podcastId: "bd88cddb-fc9a-486d-9816-317af838d390",
    personHandle: "tvietor08"
  },
];

// Production data from seed.sql - Famous guests (reserved_profiles)
const PRODUCTION_GUESTS = [
  { name: "Elon Musk", handle: "@elonmusk", image: "https://pbs.twimg.com/profile_images/1893803697185910784/Na5lOWi5.jpg" },
  { name: "Melinda French Gates", handle: "@melindagates", image: "https://pbs.twimg.com/profile_images/1884422543748022272/bPcXYlkB.jpg" },
  { name: "Sam Altman", handle: "@sama", image: "https://pbs.twimg.com/profile_images/1904933748015255552/k43GMz63.jpg" },
  { name: "Tyler Winklevoss", handle: "@tyler", image: "https://pbs.twimg.com/profile_images/1924482946796269568/E1HKFmRx.jpg" },
  { name: "Neil deGrasse Tyson", handle: "@neiltyson", image: "https://pbs.twimg.com/profile_images/1900290803118784513/njBhuOP0.jpg" },
  { name: "Dr. Rhonda Patrick", handle: "@foundmyfitness", image: "https://pbs.twimg.com/profile_images/378800000337802458/2e011235cfb192d6197888c6760be92f.png" },
  { name: "Alex Hormozi", handle: "@alexhormozi", image: "https://pbs.twimg.com/profile_images/1617408747080667136/C88UDPNZ.jpg" },
  { name: "LeBron James", handle: "@kingjames", image: "https://pbs.twimg.com/profile_images/1904731639910965248/6bcSSJnG.jpg" },
  { name: "Kendrick Lamar", handle: "@kendricklamar", image: "https://pbs.twimg.com/profile_images/1103764272654442496/wcNdeqop.jpg" },
];

// Production data from dlogos.xyz/api/v2/podcasts - ACTUAL production slugs and IDs
const PRODUCTION_PODCASTS = [
  { name: "The Joe Rogan Experience", slug: "the-joe-rogan-experience-684639a4", id: "23bc333e-295a-48d9-b873-0e3d5e882f95", image: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress" },
  { name: "The Tucker Carlson Show", slug: "the-tucker-carlson-show-cd0e8b6f", id: "b0e47931-213c-4ec8-ad9b-954fb9937475", image: "https://megaphone.imgix.net/podcasts/d49d875e-88b1-11ee-bf49-4fc1a951b0d3/image/ffa3607b1efa2f98145bfc877e1313b9.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress" },
  { name: "The Daily", slug: "the-daily-a12f141d", id: "cb8d858a-3ef4-4645-8942-67e55c0927f2", image: "https://image.simplecastcdn.com/images/7f2f4c05-9c2f-4deb-82b7-b538062bc22d/73549bf1-94b3-40ff-8aeb-b4054848ec1b/3000x3000/the-daily-album-art-original.jpg?aid=rss_feed" },
  { name: "This Past Weekend w/ Theo Von", slug: "this-past-weekend-w-theo-von-a03c56f0", id: "b577d40c-f492-4fdb-923c-0f8ea278774d", image: "https://megaphone.imgix.net/podcasts/77b32ce4-b2db-11ed-9447-83efd7382a7a/image/image.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress" },
  { name: "Crime Junkie", slug: "crime-junkie-3b635585", id: "fc3c8bb1-1b2a-4619-a029-8866610ae292", image: "https://image.simplecastcdn.com/images/a1a87b67-2865-4234-a087-b342aa30c358/ae42d51b-df99-4b19-bb3f-09f25598bcdd/3000x3000/crimejunkie-logo-registered.jpg?aid=rss_feed" },
  { name: "Up First from NPR", slug: "up-first-from-npr-20544d6c", id: "4e883d98-43d1-4ac7-8de8-4afc13244393", image: "/api/v2/image-proxy?url=https%3A%2F%2Fmedia.npr.org%2Fassets%2Fimg%2F2022%2F09%2F23%2Fup-first_tile_npr-network-01_sq-9581cb7789a0e9f693d45b7d9f8a63c370423e2a.jpg%3Fs%3D1400%26c%3D66%26f%3Djpg" },
  { name: "Armchair Expert with Dax Shepard", slug: "armchair-expert-with-dax-shepard-07c29e40", id: "e0e63133-3d4e-418d-b6e4-9c39ba2df8e8", image: "https://content.production.cdn.art19.com/images/d6/39/3e/7c/d6393e7c-2c94-4bf8-ace5-22c075450625/5462340d2d523ce16f25efbd2b425f6ecdbdaa718e8222c7da564ce73eaaeca491e30d8a10cf99e9d351bdb65daad1681b4e54f264672188be0469655bad9155.jpeg" },
  { name: "Shawn Ryan Show", slug: "shawn-ryan-show-7940235c", id: "064e0bdf-1015-4bda-ba75-739099ee7ba8", image: "https://megaphone.imgix.net/podcasts/c8f5c08a-65ec-11ed-9372-0ba8e8e7be01/image/db5ccecdf2c7562d03db681d37d4c9b1.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress" },
  { name: "Call Her Daddy", slug: "call-her-daddy-60984bec", id: "d997d84d-dec0-4125-a06a-6ea557b1cc0d", image: "https://image.simplecastcdn.com/images/8436e3c1-2479-4466-ac48-fa58259960bb/332db50f-ffde-4cac-9096-536fc9b28683/3000x3000/sxm-cover-call-her-daddy-r2025-3000x3000-final.jpg?aid=rss_feed" },
  { name: "The Journal.", slug: "the-journal-ce358978", id: "0267f857-65dd-4214-9f9e-2e7f34aa5d1f", image: "https://megaphone.imgix.net/podcasts/b84f9932-8174-11e9-bbd8-7f261513f0c9/image/d84a4f4d55158df9d14f6f2d4b219a28.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress" },
  { name: "The Mel Robbins Podcast", slug: "the-mel-robbins-podcast-5cf3a15d", id: "4e5eee8b-284d-4cfd-8b0d-1ffa188d9c8e", image: "https://image.simplecastcdn.com/images/8436e3c1-2479-4466-ac48-fa58259960bb/7723b0c5-0da6-4cbc-b482-26e1e19ffddd/3000x3000/sxm-cover-melrobbins-r2025-3000x3000-final-white.jpg?aid=rss_feed" },
  { name: "Bad Friends", slug: "bad-friends-0b6380b6", id: "7848b6c8-5656-4c6d-95bf-217ab6d7facb", image: "https://megaphone.imgix.net/podcasts/7ff4ef6e-e6b7-11ec-a598-dbd652a3d5be/image/709d771dd0b04ce8.jpeg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress" },
  { name: "NPR News Now", slug: "npr-news-now-b41aede7", id: "6f4c630a-a464-4d4f-98c5-f444ab859e15", image: "/api/v2/image-proxy?url=https%3A%2F%2Fmedia.npr.org%2Fassets%2Fimg%2F2023%2F03%2F01%2Fnpr-news-now_square.png%3Fs%3D1400%26c%3D66" },
  { name: "Dateline NBC", slug: "dateline-nbc-7a3bebda", id: "99157d6b-a144-445a-a731-b6c84c417486", image: "https://image.simplecastcdn.com/images/ae183fe2-c634-458a-93dd-5770f0676f77/b010809a-c311-425c-9325-2235c21e6939/3000x3000/7f0421f73d2ce0ca272e392c937e1a301285d44fe7c6d710c2844d80c0c7bb1a3e9838ac03ee80fc64199891cb9d5c6e9d4490f5081fb379c0ab2317f2cadf14.jpeg?aid=rss_feed" },
];

// Production combined data - Combine guests with podcasts to create hero items
const PRODUCTION_ITEMS: Item[] = [
  {
    person: PRODUCTION_GUESTS[0].name,
    personImage: PRODUCTION_GUESTS[0].image,
    podcast: PRODUCTION_PODCASTS[0].name,
    podcastName: PRODUCTION_PODCASTS[0].name,
    podcastImage: PRODUCTION_PODCASTS[0].image,
    podcastSlug: PRODUCTION_PODCASTS[0].slug,
    podcastId: PRODUCTION_PODCASTS[0].id,
    personHandle: PRODUCTION_GUESTS[0].handle.replace("@", ""),
  },
  {
    person: PRODUCTION_GUESTS[1].name,
    personImage: PRODUCTION_GUESTS[1].image,
    podcast: PRODUCTION_PODCASTS[1].name,
    podcastName: PRODUCTION_PODCASTS[1].name,
    podcastImage: PRODUCTION_PODCASTS[1].image,
    podcastSlug: PRODUCTION_PODCASTS[1].slug,
    podcastId: PRODUCTION_PODCASTS[1].id,
    personHandle: PRODUCTION_GUESTS[1].handle.replace("@", ""),
  },
  {
    person: PRODUCTION_GUESTS[2].name,
    personImage: PRODUCTION_GUESTS[2].image,
    podcast: PRODUCTION_PODCASTS[2].name,
    podcastName: PRODUCTION_PODCASTS[2].name,
    podcastImage: PRODUCTION_PODCASTS[2].image,
    podcastSlug: PRODUCTION_PODCASTS[2].slug,
    podcastId: PRODUCTION_PODCASTS[2].id,
    personHandle: PRODUCTION_GUESTS[2].handle.replace("@", ""),
  },
  {
    person: PRODUCTION_GUESTS[3].name,
    personImage: PRODUCTION_GUESTS[3].image,
    podcast: PRODUCTION_PODCASTS[3].name,
    podcastName: PRODUCTION_PODCASTS[3].name,
    podcastImage: PRODUCTION_PODCASTS[3].image,
    podcastSlug: PRODUCTION_PODCASTS[3].slug,
    podcastId: PRODUCTION_PODCASTS[3].id,
    personHandle: PRODUCTION_GUESTS[3].handle.replace("@", ""),
  },
  {
    person: PRODUCTION_GUESTS[4].name,
    personImage: PRODUCTION_GUESTS[4].image,
    podcast: PRODUCTION_PODCASTS[4].name,
    podcastName: PRODUCTION_PODCASTS[4].name,
    podcastImage: PRODUCTION_PODCASTS[4].image,
    podcastSlug: PRODUCTION_PODCASTS[4].slug,
    podcastId: PRODUCTION_PODCASTS[4].id,
    personHandle: PRODUCTION_GUESTS[4].handle.replace("@", ""),
  },
  {
    person: PRODUCTION_GUESTS[5].name,
    personImage: PRODUCTION_GUESTS[5].image,
    podcast: PRODUCTION_PODCASTS[5].name,
    podcastName: PRODUCTION_PODCASTS[5].name,
    podcastImage: PRODUCTION_PODCASTS[5].image,
    podcastSlug: PRODUCTION_PODCASTS[5].slug,
    podcastId: PRODUCTION_PODCASTS[5].id,
    personHandle: PRODUCTION_GUESTS[5].handle.replace("@", ""),
  },
  {
    person: PRODUCTION_GUESTS[6].name,
    personImage: PRODUCTION_GUESTS[6].image,
    podcast: PRODUCTION_PODCASTS[6].name,
    podcastName: PRODUCTION_PODCASTS[6].name,
    podcastImage: PRODUCTION_PODCASTS[6].image,
    podcastSlug: PRODUCTION_PODCASTS[6].slug,
    podcastId: PRODUCTION_PODCASTS[6].id,
    personHandle: PRODUCTION_GUESTS[6].handle.replace("@", ""),
  },
  {
    person: PRODUCTION_GUESTS[7].name,
    personImage: PRODUCTION_GUESTS[7].image,
    podcast: PRODUCTION_PODCASTS[7].name,
    podcastName: PRODUCTION_PODCASTS[7].name,
    podcastImage: PRODUCTION_PODCASTS[7].image,
    podcastSlug: PRODUCTION_PODCASTS[7].slug,
    podcastId: PRODUCTION_PODCASTS[7].id,
    personHandle: PRODUCTION_GUESTS[7].handle.replace("@", ""),
  },
  {
    person: PRODUCTION_GUESTS[8].name,
    personImage: PRODUCTION_GUESTS[8].image,
    podcast: PRODUCTION_PODCASTS[8].name,
    podcastName: PRODUCTION_PODCASTS[8].name,
    podcastImage: PRODUCTION_PODCASTS[8].image,
    podcastSlug: PRODUCTION_PODCASTS[8].slug,
    podcastId: PRODUCTION_PODCASTS[8].id,
    personHandle: PRODUCTION_GUESTS[8].handle.replace("@", ""),
  },
];

// Returns a shuffled copy without mutating the original
function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const PodcastHero = forwardRef<HTMLDivElement, {}>(function PodcastHero(_, ref) {
  const router = useRouter();
  const engage = useNominateFlow();
  const [isProduction, setIsProduction] = useState(false);
  const [index, setIndex] = useState(0);
  const [isMounted, setIsMounted] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Select items based on environment - production or testnet
  const HERO_ITEMS = isProduction ? PRODUCTION_ITEMS : TESTNET_ITEMS;
  const [items, setItems] = useState<Item[]>(HERO_ITEMS);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);

  useEffect(() => {
    setIsMounted(true);
  }, [router]);

  useEffect(() => {
    if (!isMounted) return;

    let cancelled = false;

    const preloadImage = (src: string) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = src;
      });

    const setup = async () => {
      // Shuffle only on the client
      const shuffled = shuffle(HERO_ITEMS);
      if (cancelled) return;
      setItems(shuffled);

      const currentIdx = 0;
      const nextIdx = (currentIdx + 1) % shuffled.length;

      // Preload current and next images before starting interval
      await Promise.all([
        preloadImage(shuffled[currentIdx].personImage),
        preloadImage(shuffled[currentIdx].podcastImage),
        preloadImage(shuffled[nextIdx].personImage),
        preloadImage(shuffled[nextIdx].podcastImage),
      ]);

      if (cancelled) return;
      // Begin rotation with synchronized text and images
      intervalRef.current = setInterval(
        () => setIndex((i) => (i + 1) % shuffled.length),
        ROTATION_INTERVAL_MS,
      );
    };

    setup();

    return () => {
      cancelled = true;
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isMounted, isProduction]);

  const current = items[index] ?? HERO_ITEMS[0];

  const handleGuestClick = () => {
    if (current?.personHandle) {
      router.push(`/${current.personHandle}`);
    }
  };

  const handlePodcastClick = () => {
    if (current?.podcastSlug) {
      router.push(`/podcasts/${current.podcastSlug}`);
    }
  };

  const handleVoteNow = () => {
    if (!current) return;

    // Seed the engage modal so the user lands on vote → comment with the
    // hero's guest + podcast already selected, rather than re-picking.
    const speakerName = current.person?.trim() ?? "";
    const [firstName, ...rest] = speakerName.split(" ");
    const lastName = rest.join(" ") || undefined;

    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      initialSpeaker: current.personHandle
        ? ({
            x_handle: `@${current.personHandle.replace(/^@/, "")}`,
            first_name: firstName || speakerName,
            last_name: lastName,
            image_url: current.personImage,
          } as any)
        : null,
      initialPodcast: current.podcastId
        ? ({
            id: current.podcastId,
            name: current.podcastName,
            slug: current.podcastSlug,
            image_url: current.podcastImage,
          } as any)
        : null,
    });
  };

  if (!isMounted) {
    return (
      <div ref={ref as React.RefObject<HTMLDivElement | null>} className="relative overflow-hidden py-8 md:py-8">
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-center h-[260px]">
            <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={ref as React.RefObject<HTMLDivElement | null>} className="relative overflow-visible py-8 md:py-8">
      <div className="container mx-auto px-4 mt-20">
        <div className="text-center">
          {/* Responsive height container for title and hero section */}
          <div className="h-[40vh] min-h-[310px] max-h-[330px] sm:h-[38vh] sm:min-h-[350px] sm:max-h-[380px] lg:h-[50vh] lg:min-h-[400px] lg:max-h-[500px] flex flex-col justify-between">
            {/* Title section - sticks to top */}
            <div className="flex-shrink-0">
              <h1 className="text-3xl sm:text-4xl lg:text-6xl font-black text-foreground leading-tight">
                {/* Mobile and tablet: up to 4 lines */}
                <span className="block lg:hidden line-clamp-4 mt-4 mb-10">
                  Vote for
                  <br />
                  <span className="bg-gradient-to-r from-yellow-500 via-yellow-600 to-yellow-700 bg-clip-text text-transparent transition-all duration-500 ease-in-out">
                    {current.person}
                  </span>{" "}on{" "}
                  <span className="bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent transition-all duration-500 ease-in-out">
                    {current.podcast}
                  </span>
                </span>

                {/* Desktop: up to 3 lines */}
                <span className="hidden lg:block line-clamp-3">
                  Vote for
                  <br />
                  <span className="bg-gradient-to-r from-yellow-500 via-yellow-600 to-yellow-700 bg-clip-text text-transparent transition-all duration-500 ease-in-out">
                    {current.person}
                  </span>{" "}on{" "}
                  <span className="bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent transition-all duration-500 ease-in-out">
                    {current.podcast}
                  </span>
                </span>
              </h1>
            </div>

            {/* Hero images section - sticks to bottom */}
            <div className="flex-shrink-0">
              <div className="flex items-center justify-center gap-4 sm:gap-6 lg:gap-16 px-4 sm:px-8 lg:px-0">
                <div className="relative group flex flex-col items-center hover:scale-105 transition-transform duration-200 w-[140px] sm:w-[160px] lg:w-[200px]">
                  <div className="relative" onClick={handleGuestClick}>
                    <div className="absolute -inset-2 sm:-inset-3 lg:-inset-4 bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 rounded-full blur-lg opacity-75 group-hover:opacity-100 transition duration-300 animate-pulse"></div>
                    <div className="relative bg-white p-2 rounded-full">
                      <div className="w-20 h-20 sm:w-24 sm:h-24 md:w-32 md:h-32 lg:w-40 lg:h-40 overflow-hidden rounded-full cursor-pointer hover:scale-105 transition-transform duration-200">
                        <NextImage src={current.personImage} alt={current.person} width={160} height={160} sizes="(min-width: 1024px) 160px, (min-width: 768px) 128px, 96px" className="w-full h-full object-cover transition-all duration-500 ease-in-out" loading="lazy" />
                      </div>
                    </div>
                    <div className="absolute -bottom-1 -right-1 sm:-bottom-2 sm:-right-2 bg-blue-500 text-white rounded-full p-2 sm:p-3 shadow-xl border-2 sm:border-4 border-white">
                      <svg className="h-3 w-3 sm:h-4 sm:w-4 lg:h-6 lg:w-6" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                      </svg>
                    </div>
                  </div>
                  <div className="mt-6 text-center">
                    <div className="bg-yellow-100 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg px-2 sm:px-3 py-1 sm:py-2 text-yellow-800 dark:text-yellow-200 font-semibold text-xs sm:text-sm hover:bg-yellow-200 dark:hover:bg-yellow-900/40 transition-all duration-500 ease-in-out h-[48px] sm:h-[52px] flex items-center justify-center line-clamp-2 overflow-hidden">
                      {current.person}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center">
                  <BlinkerArrow size="lg" duration={2000} />
                  <div className="text-muted-foreground text-xs sm:text-sm font-medium mt-2 animate-pulse text-center">TO APPEAR ON</div>
                </div>

                <div className="relative group flex flex-col items-center hover:scale-105 transition-transform duration-200 cursor-pointer w-[140px] sm:w-[160px] lg:w-[200px]">
                  <div className="relative" onClick={handlePodcastClick}>
                    <div className="absolute -inset-2 sm:-inset-3 lg:-inset-4 bg-gradient-to-r from-purple-400 to-blue-500 rounded-2xl blur-lg opacity-75 group-hover:opacity-100 transition duration-300 animate-pulse"></div>
                    <div className="relative bg-white p-2 rounded-2xl">
                      <div className="w-20 h-20 sm:w-24 sm:h-24 md:w-32 md:h-32 lg:w-40 lg:h-40 overflow-hidden rounded-xl">
                        <NextImage src={current.podcastImage} alt={current.podcast} width={160} height={160} sizes="(min-width: 1024px) 160px, (min-width: 768px) 128px, 96px" className="w-full h-full object-cover transition-all duration-500 ease-in-out" loading="lazy" />
                      </div>
                    </div>
                  </div>
                  <div className="mt-6 text-center">
                    <div className="bg-purple-100 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 rounded-lg px-2 sm:px-3 py-1 sm:py-2 text-purple-800 dark:text-purple-200 font-semibold text-xs sm:text-sm hover:bg-purple-200 dark:hover:bg-purple-900/40 transition-all duration-500 ease-in-out h-[48px] sm:h-[52px] flex items-center justify-center line-clamp-2 overflow-hidden">
                      {current.podcast}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>


          <div className="max-w-lg mx-auto mb-8 sm:mb-12 lg:mb-10 mb-8 mt-12">
            <Button
              variant="primary"
              className="w-32"
              onClick={handleVoteNow}
            >
              VOTE NOW
            </Button>
          </div>
          <p className="text-xl text-muted-foreground max-w-lg mx-auto leading-relaxed mb-6 mt-8 sm:mt-8 mb-10">
            Vote on guests for your favorite podcasts, rally fellow listeners, and make the next great dialogue happen
          </p>
        </div>
      </div>
      {engage.modal}
    </div>
  );
});

export default PodcastHero;