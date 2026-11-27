import type { ShowRef } from "../../_lib/schema";

/**
 * Real shows with their Apple Podcasts 600px artwork (iTunes Search API) and their dLogos slugs
 * (prod from dlogos.xyz, staging from testnet.dlogos.xyz, /api/v2/podcasts?search=), all resolved
 * 2026-10-06. The one table every mock layer draws its shows from; the slugs let a Vote lock the pair.
 */
export const SHOWS = {
  jre: {
    name: "The Joe Rogan Experience",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/99/08/92/990892a2-72fc-d84f-10a8-5dc6eff51fd6/mza_13906283896473041916.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-joe-rogan-experience-684639a4", staging: "the-joe-rogan-experience-684639a4" },
  },
  lex: {
    name: "Lex Fridman Podcast",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/3e/e3/9c/3ee39c89-de08-47a6-7f3d-3849cef6d255/mza_16657851278549137484.png/600x600bb.jpg",
    dlogosSlug: { prod: "lex-fridman-podcast-680cae3c", staging: "lex-fridman-podcast-59df6319" },
  },
  dwarkesh: {
    name: "Dwarkesh Podcast",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/af/6f/48/af6f4828-86a2-d4c3-b998-de2af1fdc8c0/mza_949624848217027907.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "dwarkesh-podcast-417b8c2c", staging: "dwarkesh-podcast-9e1ec162" },
  },
  theo: {
    name: "This Past Weekend w/ Theo Von",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/9c/f6/5a/9cf65abb-f8db-fb7b-984f-b4276a1e8c85/mza_2107148709996282347.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "this-past-weekend-w-theo-von-a03c56f0", staging: "this-past-weekend-w-theo-von-7e9f1a2b" },
  },
  tucker: {
    name: "The Tucker Carlson Show",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/1a/1f/9c/1a1f9c6d-67fd-0e33-cdf3-4b62617ea9a6/mza_9226157347267917930.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-tucker-carlson-show-cd0e8b6f", staging: "the-tucker-carlson-show-9f8e7d6c" },
  },
  "shawn-ryan": {
    name: "The Shawn Ryan Show",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts112/v4/d0/b3/2d/d0b32d7f-ab2d-5791-83b0-854f698a9184/mza_13561258173056659752.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "shawn-ryan-show-7940235c", staging: "shawn-ryan-show-8d1e5f9a" },
  },
  senra: {
    name: "David Senra",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/4b/ab/c3/4babc3a1-d793-8a9c-504d-0c4d4d3e6916/mza_6363451904777860128.jpeg/600x600bb.jpg",
    dlogosSlug: { prod: "david-senra-e48b4808", staging: "david-senra-cedbfb32" },
  },
  nikhil: {
    name: "WTF is with Nikhil Kamath",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/e9/bf/52/e9bf5260-23d2-c17f-4ccc-53bfff1fcbc6/mza_14068779774742314751.jpeg/600x600bb.jpg",
    dlogosSlug: { prod: "wtf-is-with-nikhil-kamath-7a0d3fa2", staging: "wtf-is-with-nikhil-kamath-e82a488d" },
  },
  acquired: {
    name: "Acquired",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/a8/e1/de/a8e1deff-9f88-4e55-a541-b0dc793c0cdc/mza_11539673419613154037.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "acquired-3077f110", staging: "acquired-ae8a3b7d" },
  },
  "odd-lots": {
    name: "Odd Lots",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/f3/99/6a/f3996a52-e4a4-bf0d-b7d6-e376c4058568/mza_15550359494736224565.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "odd-lots-c89dbe08", staging: "odd-lots-012b5708" },
  },
  "win-win": {
    name: "Win-Win with Liv Boeree",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/36/41/d7/3641d7de-3bb7-a82a-3e0f-a4b48f7b1632/mza_9669167094946892096.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "win-win-with-liv-boeree-c67b3253", staging: "win-win-with-liv-boeree-faf693ba" },
  },
  "beyond-tomorrow": {
    name: "The Beyond Tomorrow Podcast with Julian Issa",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/7f/e8/12/7fe812d5-4e48-cb73-1709-da78be75f4e0/mza_11007565505095287246.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-beyond-tomorrow-podcast-with-julian-issa-7bf16e9d", staging: "the-beyond-tomorrow-podcast-with-julian-issa-b3acdfdd" },
  },
  "mel-robbins": {
    name: "The Mel Robbins Podcast",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ab/66/a5/ab66a5f5-b52b-c70a-227b-0721bd9dc660/mza_13546984924981879479.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-mel-robbins-podcast-5cf3a15d", staging: "the-mel-robbins-podcast-6f2d8e4a" },
  },
  "modern-wisdom": {
    name: "Modern Wisdom",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/7f/73/99/7f739968-f65e-f679-d1fd-c727118c69f0/mza_17156407142775783271.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "modern-wisdom-5552fbe3", staging: "modern-wisdom-87ba05d4" },
  },
  "pardon-my-take": {
    name: "Pardon My Take",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/35/74/6a/35746a0c-7687-7dde-ff04-338d93e78303/mza_10377078556009223546.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "pardon-my-take-9187a005", staging: "pardon-my-take-1b8c5d7f" },
  },
  roommates: {
    name: "Roommates Show with Jalen Brunson & Josh Hart",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/95/7e/c3/957ec30b-c72c-8d85-ea95-5571caa8b6bb/mza_5058147598281148028.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "roommates-show-with-jalen-brunson-josh-hart-ac2fbe4d", staging: "roommates-show-with-jalen-brunson-josh-hart-2d2ae5a5" },
  },
  "within-reason": {
    name: "Within Reason",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/e0/65/fd/e065fd2c-b6af-e426-1067-044036503db2/mza_17262007693313890698.png/600x600bb.jpg",
    dlogosSlug: { prod: "within-reason-3db8ee54", staging: "within-reason-bd06fa29" },
  },
  "pod-save": {
    name: "Pod Save America",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/44/dc/61/44dc6141-25e9-5bb3-e19e-a2337233d19e/mza_5506771870755587769.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "pod-save-america-5973a335", staging: "pod-save-america-4d219fb7" },
  },
  "majority-report": {
    name: "The Majority Report with Sam Seder",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/48/87/ce/4887ced0-d208-37b2-2271-ede2a7175965/mza_16415187834702178798.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-majority-report-with-sam-seder-741d9ba7", staging: "the-majority-report-with-sam-seder-abddc6f2" },
  },
  sachs: {
    name: "Book Club with Jeffrey Sachs",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/e9/9c/fe/e99cfe37-9426-1acd-72fb-e8fe906b8299/mza_15822589182459696739.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "book-club-with-jeffrey-sachs-efe5dd99", staging: "book-club-with-jeffrey-sachs-226d63bc" },
  },
} satisfies Record<string, ShowRef>;
