//! Branch-name slugs for the agent: lowercase, dash-separated, 40 chars max.

/// Convert free text into a branch-safe slug.
pub fn slugify(text: &str) -> String {
    let mut slug = String::new();
    let mut pending_dash = false;

    for character in text.chars() {
        let lowered = character.to_ascii_lowercase();
        if lowered.is_ascii_alphanumeric() {
            if pending_dash && !slug.is_empty() {
                slug.push('-');
            }
            pending_dash = false;
            if slug.len() < 40 {
                slug.push(lowered);
            }
        } else {
            pending_dash = true;
        }
    }

    slug
}

#[cfg(test)]
mod tests {
    use super::slugify;

    #[test]
    fn punctuation_becomes_a_dash() {
        assert_eq!(slugify("Fix the login bug!"), "fix-the-login-bug");
    }

    #[test]
    fn collapses_runs_of_separators() {
        assert_eq!(slugify("  Multiple   spaces  "), "multiple-spaces");
    }

    #[test]
    fn leaves_a_slug_alone() {
        assert_eq!(slugify("already-slugged"), "already-slugged");
    }

    #[test]
    fn handles_empty_input() {
        assert_eq!(slugify(""), "");
    }

    #[test]
    fn truncates_to_forty_characters() {
        assert_eq!(slugify(&"A".repeat(45)), "a".repeat(40));
    }
}
