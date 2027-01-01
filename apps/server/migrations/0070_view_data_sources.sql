ALTER TABLE `database_views` ADD `source_id` text REFERENCES pages(id) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `database_views_source_idx` ON `database_views` (`source_id`);