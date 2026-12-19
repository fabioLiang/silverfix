use std::collections::BTreeSet;

/// Trim, drop empty entries, deduplicate, and sort font family names alphabetically
/// (case-insensitive primary order with deterministic exact-case tiebreak).
pub fn dedup_and_sort_families(families: impl IntoIterator<Item = String>) -> Vec<String> {
    let unique: BTreeSet<String> = families
        .into_iter()
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty())
        .collect();

    let mut sorted: Vec<String> = unique.into_iter().collect();
    sorted.sort_by(|a, b| {
        a.to_lowercase()
            .cmp(&b.to_lowercase())
            .then_with(|| a.cmp(b))
    });
    sorted
}

/// Enumerate installed system font family names via `fontdb`.
pub fn enumerate_system_fonts() -> Vec<String> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();

    let families = db
        .faces()
        .flat_map(|face| face.families.iter().map(|(name, _lang)| name.clone()));

    dedup_and_sort_families(families)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deduplicates_trims_filters_empty_and_sorts_families() {
        let input = vec![
            "  IBM Plex Sans ".to_string(),
            "arial".to_string(),
            "Arial".to_string(),
            "".to_string(),
            "   ".to_string(),
            "IBM Plex Sans".to_string(),
            "Helvetica Neue".to_string(),
            "Noto Serif CJK SC".to_string(),
        ];

        let result = dedup_and_sort_families(input);
        assert_eq!(
            result,
            vec![
                "Arial",
                "arial",
                "Helvetica Neue",
                "IBM Plex Sans",
                "Noto Serif CJK SC",
            ]
        );
    }

    #[test]
    fn enumerate_system_fonts_returns_sorted_unique_non_empty_names() {
        let fonts = enumerate_system_fonts();
        let mut seen = BTreeSet::new();
        for font in &fonts {
            assert!(!font.trim().is_empty(), "font name must not be empty");
            assert!(seen.insert(font.clone()), "duplicate font name: {font}");
        }
        let mut expected = fonts.clone();
        expected.sort_by(|a, b| {
            a.to_lowercase()
                .cmp(&b.to_lowercase())
                .then_with(|| a.cmp(b))
        });
        assert_eq!(fonts, expected);
    }
}
