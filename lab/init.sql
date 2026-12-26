CREATE ROLE lens LOGIN;
CREATE TABLE drills (
  id uuid PRIMARY KEY,
  scenario text NOT NULL,
  data jsonb NOT NULL,
  app uuid,
  stage text NOT NULL,
  created timestamptz DEFAULT now() NOT NULL,
  updated timestamptz DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON drills TO lens;
