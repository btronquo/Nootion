CREATE TABLE `cover_search_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`config` text NOT NULL,
	`unsplash_key` text,
	`pexels_key` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `pages` ADD `cover_credit` text;
