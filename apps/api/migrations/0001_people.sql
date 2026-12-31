CREATE TABLE `friends` (
	`low` integer NOT NULL,
	`high` integer NOT NULL,
	`asker` integer NOT NULL,
	`accepted` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`low`, `high`),
	FOREIGN KEY (`low`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`high`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `other_friend` ON `friends` (`high`);--> statement-breakpoint
CREATE TABLE `likes` (
	`owner` integer NOT NULL,
	`hike` text NOT NULL,
	`liker` integer NOT NULL,
	PRIMARY KEY(`owner`, `hike`, `liker`),
	FOREIGN KEY (`liker`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `likes_of` ON `likes` (`liker`);--> statement-breakpoint
ALTER TABLE `hikes` ADD `shared` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `handle` text;--> statement-breakpoint
ALTER TABLE `users` ADD `picture` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `open` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `users_handle_unique` ON `users` (`handle`);