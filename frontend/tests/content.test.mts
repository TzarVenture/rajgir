import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RESULT_TEMPLATE_CSV, bibRowsFromCsv, parseCsv, resultRowsFromCsv } from "@/lib/content/csv";
import { distanceSlug, formatBytes, formatRaceTime, paragraphs, parseRaceTime } from "@/lib/content/format";
import { contentSecurityPolicy } from "@/lib/securityHeaders";

describe("CSV reader", () => {
  it("handles quotes, doubled quotes, CRLF, a BOM and blank lines", () => {
    const text = '﻿name,note\r\n"Asha, K","said ""hi"""\r\n\r\nRavi,\r\n';
    assert.deepEqual(parseCsv(text), [
      ["name", "note"],
      ["Asha, K", 'said "hi"'],
      ["Ravi", ""],
    ]);
  });

  it("detects semicolon and tab separated sheets", () => {
    assert.deepEqual(parseCsv("a;b\n1;2"), [["a", "b"], ["1", "2"]]);
    assert.deepEqual(parseCsv("a\tb\n1\t2"), [["a", "b"], ["1", "2"]]);
  });
});

describe("timing sheet import", () => {
  it("reads the template", () => {
    const sheet = resultRowsFromCsv(RESULT_TEMPLATE_CSV);
    assert.equal(sheet.error, null);
    assert.deepEqual(sheet.rows, [
      { status: "FINISHED", bib: "1001", gunTime: "1:42:10", netTime: "1:41:55" },
      { status: "DNF", registrationNumber: "RM27-HM-000123" },
    ]);
  });

  it("understands the column names timing companies use, and assumes FINISHED when a time is given", () => {
    const sheet = resultRowsFromCsv("Bib No,Chip Time,Gun Time,Position,Age Group\n77,0:45:01,0:45:30,3,M 18-34\n78,,,,\n");
    assert.deepEqual(sheet.columns.sort(), ["ageCategory", "bib", "gunTime", "netTime", "overallRank"].sort());
    assert.deepEqual(sheet.rows[0], { status: "FINISHED", bib: "77", gunTime: "0:45:30", netTime: "0:45:01", overallRank: "3", ageCategory: "M 18-34" });
    assert.equal(sheet.rows[1].status, "", "no time and no status: the API reports the row");
  });

  it("ignores plain Gender / Category / Result columns instead of misreading them as ranks or status", () => {
    const sheet = resultRowsFromCsv("Bib,Gender,Category,Result,Net Time\n9,M,21K,1:30:00,1:30:00\n");
    assert.deepEqual(sheet.rows[0], { status: "FINISHED", bib: "9", netTime: "1:30:00" });
  });

  it("refuses a sheet without a bib or registration column", () => {
    assert.match(resultRowsFromCsv("name,time\nAsha,1:00:00").error ?? "", /bib/);
    assert.match(resultRowsFromCsv("bib").error ?? "", /header row/);
  });
});

describe("bib tag sheet", () => {
  it("reads file name and bibs with or without a header", () => {
    assert.deepEqual(bibRowsFromCsv("file,bibs\nIMG_1.jpg,101 102\n").rows, [{ file: "IMG_1.jpg", bibs: "101 102" }]);
    assert.deepEqual(bibRowsFromCsv("IMG_2.jpg,5,6\n").rows, [{ file: "IMG_2.jpg", bibs: "5 6" }]);
    assert.ok(bibRowsFromCsv("").error);
  });
});

describe("race time format", () => {
  it("parses the same shapes as the API", () => {
    assert.equal(parseRaceTime("1:42:10"), 6130);
    assert.equal(parseRaceTime("42:10"), 2530);
    assert.equal(parseRaceTime("6130"), 6130);
    assert.equal(parseRaceTime("1:42:10.4"), 6130);
    assert.equal(parseRaceTime(""), null);
    assert.ok(Number.isNaN(parseRaceTime("1:61:00")));
    assert.ok(Number.isNaN(parseRaceTime("abc")));
    assert.ok(Number.isNaN(parseRaceTime("86400")));
  });

  it("formats seconds as h:mm:ss", () => {
    assert.equal(formatRaceTime(6130), "1:42:10");
    assert.equal(formatRaceTime(59), "0:00:59");
    assert.equal(formatRaceTime(null), "");
    assert.equal(parseRaceTime(formatRaceTime(12345)), 12345);
  });

  it("small helpers", () => {
    assert.equal(formatBytes(2 * 1024 * 1024), "2.0 MB");
    assert.equal(formatBytes(1500), "1 KB");
    assert.equal(distanceSlug(" 21K "), "21k");
    assert.deepEqual(paragraphs("One.\n\n\nTwo\nlines."), ["One.", "Two\nlines."]);
  });
});

describe("video players are allowed by the CSP", () => {
  it("allows the embed hosts and uploaded clips", () => {
    const csp = contentSecurityPolicy();
    for (const host of ["https://www.youtube-nocookie.com", "https://player.vimeo.com", "https://*.cloudflarestream.com", "https://iframe.videodelivery.net"]) assert.ok(csp.includes(host), host);
    assert.match(csp, /media-src 'self' https:/);
  });
});
