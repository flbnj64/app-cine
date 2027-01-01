-- Schéma SQLite de Cinéma (version 1).
-- Notes : entiers = note x 10 000 (0 à 100000).
PRAGMA foreign_keys = ON;

-- ========== DONNÉES (source de vérité, exportée et réimportée) ==========
CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE film (
  id            INTEGER PRIMARY KEY,
  title         TEXT NOT NULL CHECK (length(trim(title)) > 0),
  score_base    INTEGER CHECK (score_base BETWEEN 0 AND 100000),  -- note avant ancre ; NULL = à voir
  score_import  INTEGER,          -- note d'origine de l'Excel, jamais modifiée
  sigma         REAL CHECK (sigma BETWEEN 0.05 AND 1.2),
  viewing_year  INTEGER,          -- NULL + note = « Inconnue »
  release_year  INTEGER,
  anchor        TEXT CHECK (anchor IN ('SS','S','A','B','C','D','E','F')),
  poster        TEXT,             -- chemin dans images.zip
  tmdb_id       INTEGER,
  tmdb_vote     REAL,
  tmdb_votes    INTEGER,
  last_duel     INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (anchor IS NULL OR score_base IS NOT NULL)
);

CREATE TABLE person (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  name_key    TEXT NOT NULL UNIQUE,   -- minuscules, sans accents ni ponctuation
  family_name TEXT NOT NULL,
  nationality TEXT CHECK (length(nationality) = 2),
  photo       TEXT,
  tmdb_id     INTEGER
);

CREATE TABLE person_country (
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (length(code) = 2), position INTEGER NOT NULL,
  PRIMARY KEY (person_id, code)
);

CREATE TABLE credit (
  film_id   INTEGER NOT NULL REFERENCES film(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  role      TEXT NOT NULL CHECK (role IN ('director','actor')),
  position  INTEGER NOT NULL,          -- 0 = premier rôle
  PRIMARY KEY (film_id, role, person_id)
);

CREATE TABLE film_genre (
  film_id INTEGER NOT NULL REFERENCES film(id) ON DELETE CASCADE,
  genre TEXT NOT NULL, position INTEGER NOT NULL,
  PRIMARY KEY (film_id, genre)
);

CREATE TABLE film_tag (
  film_id INTEGER NOT NULL REFERENCES film(id) ON DELETE CASCADE,
  tag TEXT NOT NULL, position INTEGER NOT NULL,
  PRIMARY KEY (film_id, tag)
);

CREATE TABLE film_country (
  film_id INTEGER NOT NULL REFERENCES film(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (length(code) = 2), position INTEGER NOT NULL,
  PRIMARY KEY (film_id, code)
);

CREATE TABLE duel (                    -- historique, pour « annuler le dernier duel »
  id INTEGER PRIMARY KEY,
  film_a INTEGER NOT NULL REFERENCES film(id) ON DELETE CASCADE,
  film_b INTEGER NOT NULL REFERENCES film(id) ON DELETE CASCADE,
  winner INTEGER,                      -- NULL = passé
  undo TEXT,                           -- JSON : valeurs avant le duel
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE recentre_log (            -- pour « annuler le recentrage »
  id INTEGER PRIMARY KEY,
  undo TEXT NOT NULL,                  -- JSON : notes et plancher avant
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ========== CALCULÉ (reconstructible à tout moment) ==========
CREATE TABLE calc_film (
  film_id INTEGER PRIMARY KEY REFERENCES film(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,              -- note affichée (ancres appliquées)
  tier TEXT NOT NULL,
  rank INTEGER NOT NULL
);
CREATE TABLE calc_person (
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  n_rated INTEGER NOT NULL, n_films INTEGER NOT NULL,
  raw REAL, score REAL, rank INTEGER,  -- NULL si moins de 2 films notés
  PRIMARY KEY (person_id, role)
);
CREATE TABLE calc_person_genre (
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  role TEXT NOT NULL, genre TEXT NOT NULL,
  PRIMARY KEY (person_id, role, genre)
);
CREATE TABLE calc_genre (
  genre TEXT PRIMARY KEY,
  n INTEGER NOT NULL, mean REAL NOT NULL, p80 REAL NOT NULL,
  best REAL NOT NULL, score REAL NOT NULL
);

CREATE INDEX idx_credit_person ON credit(person_id, role);
CREATE INDEX idx_genre ON film_genre(genre);
CREATE INDEX idx_country ON film_country(code);
CREATE INDEX idx_film_sigma ON film(sigma DESC);
