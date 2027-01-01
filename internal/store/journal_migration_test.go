package store

import (
	"database/sql"
	"testing"
)

func TestJournalMarkdownMigrationPreservesPlainText(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	apply := func(name string) {
		t.Helper()
		sql, err := migrationFS.ReadFile("migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(string(sql)); err != nil {
			t.Fatal(err)
		}
	}
	apply("0001_init.sql")
	const body = "# not a heading\r\n**literal**\n\n  <tag> & _words_  \n"
	if _, err := db.Exec(`INSERT INTO users(id,email) VALUES(1,'a@example.org');
 INSERT INTO trips(id,owner_id,name) VALUES(1,1,'Trip');`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO journal(id,trip_id,user_id,body,mood,updated_at) VALUES(1,1,1,?,'😊','2026-01-01')`, body); err != nil {
		t.Fatal(err)
	}
	apply("0006_journal_markdown.sql")
	s := &Store{DB: db}
	j, err := s.GetJournal(t.Context(), 1, 1)
	if err != nil {
		t.Fatal(err)
	}
	if j.Markdown || j.Body != body || j.Mood != "😊" || j.UpdatedAt != "2026-01-01" {
		t.Fatalf("migration changed entry: %+v", j)
	}
}
