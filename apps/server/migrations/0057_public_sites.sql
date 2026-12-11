ALTER TABLE `public_links` ADD `site` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `public_links` ADD `site_title` text;--> statement-breakpoint
ALTER TABLE `public_links` ADD `site_description` text;--> statement-breakpoint
ALTER TABLE `public_links` ADD `site_image` text;--> statement-breakpoint
ALTER TABLE `public_links` ADD `site_accent` text;--> statement-breakpoint
ALTER TABLE `public_links` ADD `site_domain` text;--> statement-breakpoint
CREATE UNIQUE INDEX `public_links_site_domain_unique` ON `public_links` (`site_domain`);