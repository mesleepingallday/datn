CREATE TABLE "demo_clock" (
	"id" smallint PRIMARY KEY NOT NULL,
	"anchor_real" timestamp with time zone NOT NULL,
	"anchor_demo" timestamp with time zone NOT NULL,
	"speed" double precision DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incident_updates" (
	"id" text PRIMARY KEY NOT NULL,
	"incident_id" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"stage" text NOT NULL,
	"message_vi" text NOT NULL,
	"message_en" text NOT NULL,
	"expected_clear_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "incidents" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"km_m" integer NOT NULL,
	"km_end_m" integer,
	"title_vi" text NOT NULL,
	"title_en" text NOT NULL,
	"place_vi" text NOT NULL,
	"place_en" text NOT NULL,
	"announced_at" timestamp with time zone NOT NULL,
	"scenario_id" text
);
--> statement-breakpoint
CREATE TABLE "line_points" (
	"seq" integer PRIMARY KEY NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"km" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "run_events" (
	"id" text PRIMARY KEY NOT NULL,
	"train_code" text NOT NULL,
	"service_date" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"kind" text NOT NULL,
	"delay_min" integer,
	"incident_id" text,
	"expected_resume_at" timestamp with time zone,
	"scenario_id" text
);
--> statement-breakpoint
ALTER TABLE "incident_updates" ADD CONSTRAINT "incident_updates_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_events" ADD CONSTRAINT "run_events_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "run_events_run_idx" ON "run_events" USING btree ("train_code","service_date");--> statement-breakpoint
CREATE INDEX "run_events_at_idx" ON "run_events" USING btree ("at");