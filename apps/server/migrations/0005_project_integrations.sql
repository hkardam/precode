CREATE TYPE "public"."bot_mode" AS ENUM('auto_remind', 'only_reply', 'off');--> statement-breakpoint
CREATE TYPE "public"."channel_kind" AS ENUM('slack', 'google_chat', 'discord');--> statement-breakpoint
CREATE TYPE "public"."tracker_provider" AS ENUM('github', 'gitlab');--> statement-breakpoint
CREATE TABLE "calendar_events" (
	"project_id" uuid NOT NULL,
	"task_number" integer NOT NULL,
	"content" text NOT NULL,
	CONSTRAINT "calendar_events_project_id_task_number_pk" PRIMARY KEY("project_id","task_number")
);
--> statement-breakpoint
CREATE TABLE "calendars" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"connected_by_id" uuid NOT NULL,
	"calendar_id" text NOT NULL,
	"refresh_token_sealed" text NOT NULL,
	"synced_at" timestamp with time zone,
	"problem" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "channels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" "channel_kind" NOT NULL,
	"name" text NOT NULL,
	"webhook_sealed" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trackers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"provider" "tracker_provider" NOT NULL,
	"path" text NOT NULL,
	"token_sealed" text,
	"imported_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "outbox" DROP CONSTRAINT "one_source";--> statement-breakpoint
ALTER TABLE "outbox" ADD COLUMN "remind_project_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "bot_mode" "bot_mode" DEFAULT 'auto_remind' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "remind_hour" integer DEFAULT 9 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "time_zone" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "last_reminded_on" date;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "source_url" text;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_project_id_calendars_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."calendars"("project_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendars" ADD CONSTRAINT "calendars_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendars" ADD CONSTRAINT "calendars_connected_by_id_users_id_fk" FOREIGN KEY ("connected_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channels" ADD CONSTRAINT "channels_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trackers" ADD CONSTRAINT "trackers_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "channels_project_id_index" ON "channels" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trackers_repo_key" ON "trackers" USING btree ("project_id","provider",lower("path"));--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_remind_project_id_projects_id_fk" FOREIGN KEY ("remind_project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_project_id_source_url_index" ON "tasks" USING btree ("project_id","source_url");--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "one_source" CHECK (num_nonnulls("outbox"."activity_id", "outbox"."comment_id", "outbox"."remind_project_id") = 1);