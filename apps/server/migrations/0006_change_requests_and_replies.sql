CREATE TYPE "public"."comment_kind" AS ENUM('comment', 'change_request');--> statement-breakpoint
ALTER TYPE "public"."activity_kind" ADD VALUE 'request_resolved';--> statement-breakpoint
ALTER TABLE "outbox" DROP CONSTRAINT "one_source";--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "kind" "comment_kind" DEFAULT 'comment' NOT NULL;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "outbox" ADD COLUMN "note_id" uuid;--> statement-breakpoint
ALTER TABLE "outbox" ADD COLUMN "note_reply_id" uuid;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_parent_id_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_note_reply_id_note_replies_id_fk" FOREIGN KEY ("note_reply_id") REFERENCES "public"."note_replies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "one_source" CHECK (num_nonnulls("outbox"."activity_id", "outbox"."comment_id", "outbox"."note_id", "outbox"."note_reply_id", "outbox"."remind_project_id") = 1);--> statement-breakpoint
-- What was written when changes were requested used to be an ordinary comment, saved just before the event.
UPDATE "comments" SET "kind" = 'change_request' WHERE "id" IN (
	SELECT (
		SELECT c."id" FROM "comments" c
		WHERE c."task_number" = a."task_number" AND c."author_id" = a."actor_id" AND c."created_at" <= a."created_at"
		ORDER BY c."created_at" DESC LIMIT 1
	) FROM "activity" a WHERE a."kind" = 'changes_requested'
);--> statement-breakpoint
-- Only the latest request of a task that still waits for changes is open.
UPDATE "comments" SET "resolved_at" = now() FROM "tasks" t
WHERE t."number" = "comments"."task_number" AND "comments"."kind" = 'change_request' AND (
	t."status" <> 'changes' OR EXISTS (
		SELECT 1 FROM "comments" later
		WHERE later."task_number" = "comments"."task_number" AND later."kind" = 'change_request'
			AND later."created_at" > "comments"."created_at"
	)
);
