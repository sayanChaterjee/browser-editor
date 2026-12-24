import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { downloadHtml, fileName, projectZip } from "./downloadProject";
import { INITIAL_HTML } from "../utils/constants";

describe("the downloaded project", () => {
  it("links styles.css and script.js from the starter page, inside its own head", () => {
    const page = downloadHtml(INITIAL_HTML);
    expect(page.match(/<head/g)).toHaveLength(1);
    expect(page).toContain('<link rel="stylesheet" href="styles.css">');
    expect(page).toContain('<script src="script.js" defer></script>');
    expect(page.indexOf("styles.css")).toBeLessThan(page.indexOf("<title>"));
    expect(page).toContain("<h1>Welcome to your project</h1>");
  });

  it("turns a fragment into a whole page", () => {
    const page = downloadHtml("<h1>Hi</h1>");
    expect(page).toMatch(/^<!DOCTYPE html>/);
    expect(page).toMatch(/<head>[\s\S]*styles\.css[\s\S]*<\/head>\s*<body>\s*<h1>Hi<\/h1>/);
  });

  it("doesn't link a file twice", () => {
    const page = downloadHtml('<head><link rel="stylesheet" href="./styles.css"></head><script src=script.js></script>');
    expect(page.match(/styles\.css/g)).toHaveLength(1);
    expect(page.match(/script\.js/g)).toHaveLength(1);
    // A different file with a similar name is no link to ours
    expect(downloadHtml('<link href="old-styles.css.bak">')).toContain('href="styles.css"');
  });

  it("has the three files, with the code as written, in a folder named after the project", () => {
    const code = { html: "<p>Hé ✓</p>", css: "p { color: red; }", js: "console.log('</script>');" };
    const files = unzipSync(projectZip("Kite Day", code));
    expect(
      Object.keys(files)
        .filter((f) => !f.endsWith("/"))
        .sort(),
    ).toEqual(["Kite Day/index.html", "Kite Day/script.js", "Kite Day/styles.css"]);
    expect(strFromU8(files["Kite Day/styles.css"])).toBe(code.css);
    expect(strFromU8(files["Kite Day/script.js"])).toBe(code.js);
    expect(strFromU8(files["Kite Day/index.html"])).toContain("<p>Hé ✓</p>");
  });

  it("names files safely", () => {
    expect(["Kite Day", 'a/b\\c:d*e?"f<g>h|i', "  ..hidden ", "", "///", "x".repeat(200)].map(fileName)).toEqual([
      "Kite Day",
      "a b c d e f g h i",
      "hidden",
      "project",
      "project",
      "x".repeat(80),
    ]);
  });
});
