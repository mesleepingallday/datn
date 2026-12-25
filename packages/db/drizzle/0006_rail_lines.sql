CREATE TABLE "line_stations" (
	"line_id" text NOT NULL,
	"station_code" text NOT NULL,
	"km" double precision NOT NULL,
	CONSTRAINT "line_stations_line_id_station_code_pk" PRIMARY KEY("line_id","station_code")
);
--> statement-breakpoint
CREATE TABLE "rail_lines" (
	"id" text PRIMARY KEY NOT NULL,
	"seq" integer NOT NULL,
	"name_vi" text NOT NULL,
	"name_en" text NOT NULL,
	"short_vi" text NOT NULL,
	"short_en" text NOT NULL,
	"km_markers" boolean NOT NULL,
	"timetable_date" text
);
--> statement-breakpoint
-- The rows already in line_points and trains are the main line's. The seed adds the other lines.
INSERT INTO "rail_lines" ("id", "seq", "name_vi", "name_en", "short_vi", "short_en", "km_markers", "timetable_date")
VALUES ('BN', 0, 'Hà Nội – Sài Gòn', 'Ha Noi – Sai Gon', 'Bắc–Nam', 'North–South', true, NULL);--> statement-breakpoint
ALTER TABLE "line_points" ADD COLUMN "line_id" text DEFAULT 'BN' NOT NULL;--> statement-breakpoint
ALTER TABLE "line_points" DROP CONSTRAINT "line_points_pkey";--> statement-breakpoint
ALTER TABLE "line_points" ADD CONSTRAINT "line_points_line_id_seq_pk" PRIMARY KEY("line_id","seq");--> statement-breakpoint
ALTER TABLE "trains" ADD COLUMN "line_id" text DEFAULT 'BN' NOT NULL;--> statement-breakpoint
ALTER TABLE "trains" ADD COLUMN "source" text DEFAULT 'thongnhat' NOT NULL;--> statement-breakpoint
ALTER TABLE "line_stations" ADD CONSTRAINT "line_stations_line_id_rail_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."rail_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_stations" ADD CONSTRAINT "line_stations_station_code_stations_code_fk" FOREIGN KEY ("station_code") REFERENCES "public"."stations"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_points" ADD CONSTRAINT "line_points_line_id_rail_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."rail_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trains" ADD CONSTRAINT "trains_line_id_rail_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."rail_lines"("id") ON DELETE no action ON UPDATE no action;