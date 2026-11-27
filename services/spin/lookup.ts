import type { Db } from "@/db/client";
import { getPodcastGate } from "@/services/podcasts";
import { getProfileGate } from "@/services/profiles";

/**
 * The people and shows a shared Spin link names by dLogos slug and the pool does not have
 * (`/spin?speaker=<slug>&show=<slug>`). Only a row whose OWN slug matches counts: a junk row can
 * carry another person's slug as its handle (g176). `null` = dLogos has no such person or show.
 */

export interface SpinPersonRow {
  slug: string;
  first_name: string | null;
  last_name: string | null;
  bio: string | null;
  x_handle: string | null;
  image_url: string | null;
}

export interface SpinShowRow {
  id: string;
  slug: string;
  name: string;
  host: string | null;
  image_url: string | null;
  categories: string[] | null;
}

export async function findSpinPerson(db: Db, slug: string): Promise<SpinPersonRow | null> {
  const p = await getProfileGate(db, { slug });
  return p?.slug === slug ? { slug, first_name: p.first_name, last_name: p.last_name, bio: p.bio, x_handle: p.x_handle, image_url: p.image_url } : null;
}

export async function findSpinShow(db: Db, slug: string): Promise<SpinShowRow | null> {
  const p = await getPodcastGate(db, { slug });
  return p?.slug === slug ? { id: p.id, slug, name: p.name, host: p.host, image_url: p.image_url, categories: p.categories } : null;
}
