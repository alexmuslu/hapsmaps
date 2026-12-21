CREATE EXTENSION IF NOT EXISTS postgis;

CREATE SCHEMA IF NOT EXISTS places;
CREATE SCHEMA IF NOT EXISTS buildings;

CREATE TABLE places.overture_releases (
    region text NOT NULL,
    release text NOT NULL,
    record_count integer NOT NULL,
    loaded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (region, release)
);

CREATE TABLE places.overture_records (
    region text NOT NULL,
    release text NOT NULL,
    id text NOT NULL,
    record jsonb NOT NULL,
    PRIMARY KEY (region, release, id),
    FOREIGN KEY (region, release) REFERENCES places.overture_releases (region, release)
);

CREATE TABLE places.places (
    place_key bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id text NOT NULL,
    region text NOT NULL,
    name text,
    basic_category text,
    category text,
    confidence double precision,
    operating_status text,
    address text,
    locality text,
    postcode text,
    brand text,
    websites jsonb,
    socials jsonb,
    phones jsonb,
    source_datasets text[],
    source_updated text,
    geom geometry(Point, 4326) NOT NULL,
    row_hash text NOT NULL,
    valid_from text NOT NULL,
    valid_to text
);

CREATE UNIQUE INDEX places_current_id ON places.places (region, id) WHERE valid_to IS NULL;
CREATE INDEX places_geom ON places.places USING gist (geom);

CREATE TABLE buildings.osm_snapshots (
    region text NOT NULL,
    snapshot date NOT NULL,
    osm_timestamp timestamptz,
    element_count integer NOT NULL,
    loaded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (region, snapshot)
);

CREATE TABLE buildings.osm_elements (
    region text NOT NULL,
    snapshot date NOT NULL,
    id text NOT NULL,
    element jsonb NOT NULL,
    PRIMARY KEY (region, snapshot, id),
    FOREIGN KEY (region, snapshot) REFERENCES buildings.osm_snapshots (region, snapshot)
);

CREATE TABLE buildings.buildings (
    building_key bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id text NOT NULL,
    region text NOT NULL,
    properties jsonb NOT NULL,
    geom geometry(MultiPolygon, 4326) NOT NULL,
    row_hash text NOT NULL,
    valid_from date NOT NULL,
    valid_to date
);

CREATE UNIQUE INDEX buildings_current_id ON buildings.buildings (region, id) WHERE valid_to IS NULL;
CREATE INDEX buildings_geom ON buildings.buildings USING gist (geom);
