CREATE TYPE "public"."link_access" AS ENUM('view', 'draw');--> statement-breakpoint
CREATE TABLE "board_guests" (
	"board_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_guests_board_id_user_id_pk" PRIMARY KEY("board_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "board_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"invited_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "outbox" DROP CONSTRAINT "one_source";--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "link_access" "link_access";--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "link_hash" text;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "link_sealed" text;--> statement-breakpoint
ALTER TABLE "outbox" ADD COLUMN "board_invite_id" uuid;--> statement-breakpoint
ALTER TABLE "board_guests" ADD CONSTRAINT "board_guests_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_guests" ADD CONSTRAINT "board_guests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_invites" ADD CONSTRAINT "board_invites_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_invites" ADD CONSTRAINT "board_invites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_invites" ADD CONSTRAINT "board_invites_invited_by_id_users_id_fk" FOREIGN KEY ("invited_by_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_guests_user_id_index" ON "board_guests" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "board_invites_board_id_index" ON "board_invites" USING btree ("board_id");--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_board_invite_id_board_invites_id_fk" FOREIGN KEY ("board_invite_id") REFERENCES "public"."board_invites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_linkHash_unique" UNIQUE("link_hash");--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "link_is_whole" CHECK (num_nonnulls("boards"."link_access", "boards"."link_hash", "boards"."link_sealed") in (0, 3));--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "one_source" CHECK (num_nonnulls("outbox"."activity_id", "outbox"."comment_id", "outbox"."note_id", "outbox"."note_reply_id", "outbox"."board_invite_id", "outbox"."remind_project_id") = 1);