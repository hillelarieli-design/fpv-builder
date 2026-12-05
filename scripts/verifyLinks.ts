import { isDirectItemUrl, isNonItemUrl } from "../src/utils/validateLink";
import partsData from "../src/data/parts.json";

/**
 * Link audit for src/data/parts.json.
 *
 * IMPORTANT — what this can and cannot tell you.
 *
 * This script validates URL *structure* only. It deliberately does not fetch the pages,
 * because doing so proves nothing against AliExpress: every server-side request — for a
 * real item ID or an invented one — comes back HTTP 200 with the same 2,379-byte anti-bot
 * CAPTCHA page. A previous version of this script fetched each URL and reported "0 broken",
 * which was a false assurance: it would have reported 0 broken even if every single link
 * were dead.
 *
 * So: a PASS here means "this is a well-formed direct item link", NOT "this product is
 * still listed and in stock". Confirming liveness requires either the official affiliate
 * API or a human opening the link.
 */

interface PartsCatalogEntry {
  id: string;
  name: string;
  category: string;
  url: string;
  backupUrls?: string[];
}

const parts = partsData as PartsCatalogEntry[];

function auditUrl(url: string): { ok: boolean; problem?: string } {
  if (!isDirectItemUrl(url)) {
    return { ok: false, problem: isNonItemUrl(url) ? "search/category URL, not a direct item page" : "not a direct /item/<id>.html URL" };
  }
  return { ok: true };
}

function main() {
  console.log(`Auditing link structure for ${parts.length} parts in src/data/parts.json\n`);
  console.log("NOTE: structural check only — AliExpress returns HTTP 200 + a CAPTCHA page for");
  console.log("      every server-side request, so listing liveness cannot be verified here.\n");

  let urlsChecked = 0;
  let brokenPrimary = 0;
  let partsWithNoValidLink = 0;
  const missingBackups: string[] = [];

  for (const part of parts) {
    const backups = part.backupUrls ?? [];
    const results = [part.url, ...backups].map(auditUrl);
    urlsChecked += results.length;

    const primary = results[0];
    const anyOk = results.some((r) => r.ok);

    if (!primary.ok) {
      brokenPrimary++;
      console.log(`✗ [${part.category}] ${part.name} (${part.id})`);
      console.log(`    primary: ${part.url}  — ${primary.problem}`);
      backups.forEach((url, i) => {
        const r = results[i + 1];
        console.log(`    backup:  ${url}  — ${r.ok ? "ok" : r.problem}`);
      });
      if (!anyOk) {
        partsWithNoValidLink++;
        console.log(`    ⚠️  no structurally valid link — runtime will serve a generated search URL`);
      }
      console.log("");
    }

    if (backups.length === 0) missingBackups.push(`${part.id} (${part.category})`);
  }

  console.log("---");
  console.log(`Checked ${urlsChecked} URLs across ${parts.length} parts.`);
  console.log(`${brokenPrimary} part(s) have a structurally invalid primary URL.`);
  console.log(`${partsWithNoValidLink} part(s) have no structurally valid link at all.`);

  if (missingBackups.length > 0) {
    console.log(`\n${missingBackups.length} part(s) have no backup URLs (no redundancy if the listing dies):`);
    for (const id of missingBackups) console.log(`  - ${id}`);
  }

  if (partsWithNoValidLink > 0) process.exitCode = 1;
}

main();
