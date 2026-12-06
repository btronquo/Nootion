import { z } from "zod";

/**
 * Photo libraries searched for page covers. Openverse needs no key and is on unless administrators turn it off;
 * Unsplash and Pexels appear once an administrator gives the server a key of their own.
 */
export const COVER_SOURCES = ["openverse", "unsplash", "pexels"] as const;
export type CoverSource = (typeof COVER_SOURCES)[number];

export const COVER_SOURCE_NAMES: Record<CoverSource, string> = { openverse: "Openverse", unsplash: "Unsplash", pexels: "Pexels" };

/**
 * Libraries whose photos are copied into Nootion's own storage when chosen, so that the cover still shows without a
 * connection (desktop app, offline mode) and doesn't break if the photo disappears. Unsplash asks API users to show
 * its photos from its own addresses (hotlinking): its covers stay links.
 */
export const COPIED_COVER_SOURCES: readonly CoverSource[] = ["openverse", "pexels"];

/** Who to thank for a cover found in a photo library, shown at the bottom of the cover. */
export const coverCreditSchema = z
  .object({
    source: z.enum(COVER_SOURCES),
    author: z.string().trim().min(1).max(200),
    authorUrl: z
      .string()
      .max(2048)
      .regex(/^https:\/\/\S+$/)
      .nullable(),
    /** The photo's page in the library. */
    url: z
      .string()
      .max(2048)
      .regex(/^https:\/\/\S+$/),
    /** Openverse: the Creative Commons licence ("CC BY 2.0"), and its text. */
    license: z.string().max(100).nullable().optional(),
    licenseUrl: z
      .string()
      .max(2048)
      .regex(/^https:\/\/\S+$/)
      .nullable()
      .optional(),
  })
  .nullable();
export type CoverCredit = NonNullable<z.infer<typeof coverCreditSchema>>;

/** A photo found in a library, as the cover picker shows it. */
export interface CoverPhoto {
  source: CoverSource;
  id: string;
  /** A small version, shown in the picker. */
  thumb: string;
  width: number | null;
  height: number | null;
  /** What the photo shows, when the library says. */
  alt: string;
  credit: CoverCredit;
}

export interface CoverSearchResult {
  photos: CoverPhoto[];
  /** Another page of results exists. */
  more: boolean;
}

export const coverSearchQuery = z.object({
  source: z.enum(COVER_SOURCES),
  q: z.string().trim().min(1).max(200),
  page: z.coerce.number().int().min(1).max(50).default(1),
});

/** Choosing a photo: the server reads it from the library itself (never an address sent by the browser). */
export const coverPickInput = z.object({
  source: z.enum(COVER_SOURCES),
  id: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[\w-]+$/),
});

/** A cover link pasted in the picker, copied into the page's files when the server can read it. */
export const coverImportInput = z.object({
  url: z
    .string()
    .max(2048)
    .regex(/^https?:\/\/\S+$/),
});

/** What the server answers once a photo is chosen: the cover to set, and its credit. */
export interface CoverPick {
  cover: string;
  credit: CoverCredit | null;
  /** The photo was copied into the page's files (and shows offline). */
  copied: boolean;
}

export const coverSearchSettingsInput = z.object({
  /** Openverse (no key needed). */
  openverse: z.boolean().default(true),
  /** Openverse: also shows photos whose licence forbids commercial use (CC …-NC). */
  allowNonCommercial: z.boolean().default(false),
  /** A new key; null removes the saved one; left out keeps it. */
  unsplashKey: z.string().trim().min(1).max(200).nullable().optional(),
  pexelsKey: z.string().trim().min(1).max(200).nullable().optional(),
});
export type CoverSearchSettingsInput = z.input<typeof coverSearchSettingsInput>;

/** The settings as shown to administrators: keys are never sent back. */
export interface CoverSearchSettings {
  openverse: boolean;
  allowNonCommercial: boolean;
  unsplash: boolean;
  pexels: boolean;
}
