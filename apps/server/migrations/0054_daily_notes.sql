ALTER TABLE `users` ADD `journal_page_id` text;--> statement-breakpoint
ALTER TABLE `users` ADD `journal_template_id` text;--> statement-breakpoint
ALTER TABLE `users` ADD `daily_notes` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `pages` ADD `journal_date` text;--> statement-breakpoint
CREATE INDEX `pages_journal_idx` ON `pages` (`parent_id`,`journal_date`);