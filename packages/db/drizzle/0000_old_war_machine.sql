CREATE TABLE "stations" (
	"code" text PRIMARY KEY NOT NULL,
	"name_vi" text NOT NULL,
	"name_en" text NOT NULL,
	"name_search" text NOT NULL,
	"province" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"facilities" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "train_stops" (
	"train_code" text NOT NULL,
	"seq" integer NOT NULL,
	"station_code" text NOT NULL,
	"day_offset" smallint NOT NULL,
	"arr_min" smallint,
	"dep_min" smallint,
	"km" real NOT NULL,
	CONSTRAINT "train_stops_train_code_seq_pk" PRIMARY KEY("train_code","seq")
);
--> statement-breakpoint
CREATE TABLE "trains" (
	"code" text PRIMARY KEY NOT NULL,
	"name_vi" text NOT NULL,
	"name_en" text NOT NULL,
	"type" text NOT NULL,
	"operating_days" smallint DEFAULT 127 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "train_stops" ADD CONSTRAINT "train_stops_train_code_trains_code_fk" FOREIGN KEY ("train_code") REFERENCES "public"."trains"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "train_stops" ADD CONSTRAINT "train_stops_station_code_stations_code_fk" FOREIGN KEY ("station_code") REFERENCES "public"."stations"("code") ON DELETE no action ON UPDATE no action;