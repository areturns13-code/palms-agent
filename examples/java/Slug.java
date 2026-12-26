/** Branch-name slugs for the agent: lowercase, dash-separated, 40 chars max. */
public final class Slug {
    private static final int MAX_LENGTH = 40;

    private Slug() {}

    /** Converts free text into a branch-safe slug. */
    public static String slugify(String text) {
        StringBuilder slug = new StringBuilder();
        boolean pendingDash = false;

        for (char character : text.toLowerCase().toCharArray()) {
            boolean alphanumeric = (character >= 'a' && character <= 'z') || (character >= '0' && character <= '9');
            if (alphanumeric) {
                if (pendingDash && slug.length() > 0) {
                    slug.append('-');
                }
                pendingDash = false;
                if (slug.length() < MAX_LENGTH) {
                    slug.append(character);
                }
            } else {
                pendingDash = true;
            }
        }

        return slug.toString();
    }
}
