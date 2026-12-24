-- Pages whose content_text must be written again from their content (search-index.ts). Kept out of schema.ts: a work
-- table filled once, read and emptied in raw SQL.
CREATE TABLE `content_text_stale` (
	`page_id` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
-- Search: the text of blocks held in other blocks (nested list items, quotes, table cells, callouts) used to be glued
-- to the text around it. Pages that have such blocks get their content_text written again (search-index.ts).
INSERT INTO `content_text_stale` (page_id) SELECT id FROM `pages` WHERE content_json IS NOT NULL AND (instr(content_json, '"listItem"') > 0 OR instr(content_json, '"taskItem"') > 0 OR instr(content_json, '"blockquote"') > 0 OR instr(content_json, '"tableCell"') > 0 OR instr(content_json, '"tableHeader"') > 0 OR instr(content_json, '"callout"') > 0 OR instr(content_json, '"hardBreak"') > 0);
