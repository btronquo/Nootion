CREATE TABLE `block_citations` (
	`page_id` text NOT NULL,
	`target_id` text NOT NULL,
	`count` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`page_id`, `target_id`),
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `block_citations_target_idx` ON `block_citations` (`target_id`);--> statement-breakpoint
CREATE TABLE `block_index_stale` (
	`page_id` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `block_places` (
	`block_id` text NOT NULL,
	`page_id` text NOT NULL,
	PRIMARY KEY(`block_id`, `page_id`),
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `block_places_page_idx` ON `block_places` (`page_id`);--> statement-breakpoint
-- Pages whose blocks and citations to read again, whatever wrote their content (editor, API, imports, sync, templates).
CREATE TRIGGER `block_index_stale_insert` AFTER INSERT ON `pages` WHEN new.content_json IS NOT NULL BEGIN
  INSERT OR IGNORE INTO `block_index_stale` (page_id) VALUES (new.id);
END;
--> statement-breakpoint
CREATE TRIGGER `block_index_stale_update` AFTER UPDATE OF content_json ON `pages` BEGIN
  INSERT OR IGNORE INTO `block_index_stale` (page_id) VALUES (new.id);
END;
--> statement-breakpoint
CREATE TRIGGER `block_index_stale_delete` AFTER DELETE ON `pages` BEGIN
  DELETE FROM `block_index_stale` WHERE page_id = old.id;
END;
--> statement-breakpoint
-- The blocks and citations of existing pages are read once, on the first start.
INSERT INTO `block_index_stale` (page_id) SELECT id FROM `pages` WHERE content_json IS NOT NULL AND (instr(content_json, '"blockId":"') > 0 OR instr(content_json, '#block-') > 0);
