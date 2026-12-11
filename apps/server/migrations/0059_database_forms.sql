CREATE TABLE `database_forms` (
	`database_id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`config` text NOT NULL,
	`accepting` integer DEFAULT true NOT NULL,
	`user_id` text NOT NULL,
	`responses` integer DEFAULT 0 NOT NULL,
	`password_hash` text,
	`expires_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`database_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `database_forms_token_unique` ON `database_forms` (`token`);
