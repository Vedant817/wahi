import { readFileSync, writeFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const tests = JSON.parse(readFileSync("artifacts/test-results.json", "utf8").replace(/^\uFEFF/, ""));
const audit = JSON.parse(readFileSync("artifacts/audit.json", "utf8").replace(/^\uFEFF/, ""));
const report = {
  at: new Date().toISOString(),
  tests: { passed: tests.numPassedTests, failed: tests.numFailedTests, files: tests.testResults.length },
  audit: audit.metadata.vulnerabilities,
  docker: execFileSync("docker", ["compose", "ps", "--format", "json"], { encoding: "utf8" }).trim().split("\n").filter(Boolean).map(line => JSON.parse(line)),
  pdf: { pages: 7, textExtractedOnAllPages: true, bytes: statSync("deliverables/WAHI_Pitch_Deck.pdf").size },
  browser: { scriptedColourRepair: "Yellow", workerTimeCorrection: "Dopahar", finalStatus: "accepted", offlineBeforeRestore: "queued", restoredInSeparateWindow: "ringing", declinedCall: "open; no success message", overflowAt390px: false },
  human: { liveRecognition: "user reported a stall before latest repair; retry pending", audibleEnglish: "pending", audibleHindi: "local synthesis available; human listening pending", spokenBargeIn: "pending" },
  localSpeech: { engine: "faster-whisper tiny", tts: "espeak-ng", backendTests: 12, browserbase: "generated microphone fixture returned matching UI transcript; not human speech proof" },
  publication: { hostedCI: "not run", youtube: "not uploaded", portal: "not submitted" },
  sha256: {},
};
for (const path of ["package-lock.json", "src/lib/engine.ts", "src/lib/parse.ts", "src/lib/local-speech.ts", "backend/app.py", "backend/requirements.txt", "deliverables/WAHI_Pitch_Deck.pdf", "deliverables/WAHI_SCRIPTED_SILENT_Walkthrough.mp4"]) {
  report.sha256[path] = createHash("sha256").update(readFileSync(path)).digest("hex");
}
writeFileSync("deliverables/verification.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ tests: report.tests, audit: report.audit, artifactsHashed: Object.keys(report.sha256).length }));
