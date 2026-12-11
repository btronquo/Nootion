CREATE TABLE `pdf_highlights` (
	`id` text PRIMARY KEY NOT NULL,
	`attachment_id` text NOT NULL,
	`page` integer NOT NULL,
	`rects` text NOT NULL,
	`text` text NOT NULL,
	`color` text DEFAULT 'yellow' NOT NULL,
	`thread_id` text,
	`created_by` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`attachment_id`) REFERENCES `attachments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`thread_id`) REFERENCES `comment_threads`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `pdf_highlights_attachment_idx` ON `pdf_highlights` (`attachment_id`);--> statement-breakpoint
CREATE INDEX `pdf_highlights_thread_idx` ON `pdf_highlights` (`thread_id`);--> statement-breakpoint
ALTER TABLE `users` ADD `pdf_preview` integer DEFAULT true NOT NULL;