CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS readings (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reading_date DATE NOT NULL,
  slot VARCHAR(30) NOT NULL
    CHECK (slot IN ('morning', 'after_breakfast', 'after_lunch', 'after_dinner')),
  glucose_value INTEGER NOT NULL
    CHECK (glucose_value BETWEEN 40 AND 600),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT readings_user_date_slot_unique
    UNIQUE (user_id, reading_date, slot)
);

CREATE INDEX IF NOT EXISTS readings_reading_date_idx
  ON readings (reading_date);

CREATE INDEX IF NOT EXISTS readings_user_id_idx
  ON readings (user_id);
