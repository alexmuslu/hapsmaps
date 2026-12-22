CREATE TABLE places.publications (
    region text PRIMARY KEY,
    release text NOT NULL,
    place_count integer NOT NULL,
    published_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE places.published (
    region text NOT NULL REFERENCES places.publications (region),
    id text NOT NULL,
    slug text NOT NULL UNIQUE,
    name text,
    category text NOT NULL,
    detailed_category text,
    category_group text NOT NULL,
    location text,
    address text,
    city text,
    brand text,
    websites jsonb NOT NULL DEFAULT '[]'::jsonb,
    socials jsonb NOT NULL DEFAULT '[]'::jsonb,
    phones jsonb NOT NULL DEFAULT '[]'::jsonb,
    geom geometry(Point, 4326) NOT NULL,
    PRIMARY KEY (region, id)
);

CREATE INDEX published_geom ON places.published USING gist (geom);
