/** Dependency-free test runner: java SlugTest exits non-zero on failure. */
public final class SlugTest {
    private static int failures = 0;

    private SlugTest() {}

    public static void main(String[] args) {
        check("Fix the login bug!", "fix-the-login-bug");
        check("  Multiple   spaces  ", "multiple-spaces");
        check("already-slugged", "already-slugged");
        check("", "");
        check("A".repeat(45), "a".repeat(40));

        if (failures > 0) {
            System.err.println(failures + " case(s) failed");
            System.exit(1);
        }
        System.out.println("SlugTest: 5 cases passed");
    }

    private static void check(String input, String expected) {
        String actual = Slug.slugify(input);
        if (!expected.equals(actual)) {
            failures++;
            System.err.println("FAIL " + input + " -> " + actual + " (expected " + expected + ")");
        }
    }
}
