import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A required check that doesn't report keeps every pull request from merging. GitHub finds it by its job's name, so
// the ruleset and the workflows have to agree (docs/maintainers/dependencies.md).

const github = new URL("../.github/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, github), "utf8").replace(/\r\n/g, "\n");

type Rule = { type: string; parameters?: { required_status_checks?: { context: string }[] } };
const ruleset = JSON.parse(read("rulesets/main.json")) as { rules: Rule[] };
const required = ruleset.rules
  .find((rule) => rule.type === "required_status_checks")!
  .parameters!.required_status_checks!.map((check) => check.context);
const workflows = readdirSync(new URL("workflows", github)).map((file) => ({ file, text: read(`workflows/${file}`) }));

/** The workflow's top-level `on:` block. */
const triggers = (text: string) => /^on:\n((?:[ \t].*\n|\s*\n)+)/m.exec(text)?.[1] ?? "";

describe("required checks on main", () => {
  it("are the build, the secret scan and the dependency review", () => {
    expect(required).toEqual(["Typecheck, test, build", "Secret scan", "Dependency review"]);
  });

  it.each(required)("%s is one job, and it reports on every pull request and in a merge queue", (name) => {
    const found = workflows.filter(({ text }) => text.split("\n").includes(`    name: ${name}`));
    expect(found.map(({ file }) => file)).toHaveLength(1);
    const on = triggers(found[0].text);
    // Nothing under pull_request: a branch or path filter would leave the check pending on the others.
    expect(on).toMatch(/^ {2}pull_request:\n(?! {3})/m);
    expect(on).toMatch(/^ {2}merge_group:\n/m);
  });
});
