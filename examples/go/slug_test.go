package slug

import "testing"

func TestSlugify(t *testing.T) {
cases := []struct {
name     string
input    string
expected string
}{
{"punctuation", "Fix the login bug!", "fix-the-login-bug"},
{"spacing", "  Multiple   spaces  ", "multiple-spaces"},
{"already a slug", "already-slugged", "already-slugged"},
{"empty", "", ""},
{"truncates", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},
}

for _, testCase := range cases {
t.Run(testCase.name, func(t *testing.T) {
if got := Slugify(testCase.input); got != testCase.expected {
t.Fatalf("Slugify(%q) = %q, want %q", testCase.input, got, testCase.expected)
}
})
}
}
