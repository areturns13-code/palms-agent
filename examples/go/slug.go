// Package slug builds the branch names the agent uses: lowercase,
// dash-separated, 40 characters at most.
package slug

import (
"regexp"
"strings"
)

var notAlphanumeric = regexp.MustCompile(`[^a-z0-9]+`)

// Slugify converts free text into a branch-safe slug.
func Slugify(text string) string {
slug := notAlphanumeric.ReplaceAllString(strings.ToLower(text), "-")
slug = strings.Trim(slug, "-")
if len(slug) > 40 {
slug = strings.TrimRight(slug[:40], "-")
}
return slug
}
