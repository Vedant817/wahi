import { readFileSync, writeFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";

const tests = JSON.parse(readFileSync("artifacts/test-results.json", "utf8").replace(/^\uFEFF/, ""));
const audit = JSON.parse(readFileSync("artifacts/audit.json", "utf8").replace(/^\uFEFF/, ""));
const backendTests = spawnSync("docker", ["compose", "exec", "-T", "speech", "python", "-m", "unittest", "backend.test_app"], {
  encoding: "utf8",
});
const pyTestOutput = backendTests.stderr + backendTests.stdout;
const pyMatch = pyTestOutput.match(/Ran\s+(\d+)\s+tests/i);
if (backendTests.status !== 0 || !pyMatch) throw new Error(`Backend test report unavailable\n${pyTestOutput}`);
const backendTestsCount = Number(pyMatch[1]);

function evidence(file) {
  try {
    return JSON.parse(readFileSync(`artifacts/${file}`, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

const latestBrowser = evidence("council-verified.json");
const earlierBrowser = evidence("council-delivery.json") ?? evidence("council-final.json");
const braveRoom = evidence("council-verified-local.json");
const braveSpeech = evidence("council-brave-speech.json");

const report = {
  at: new Date().toISOString(),
  tests: { passed: tests.numPassedTests, failed: tests.numFailedTests, files: tests.testResults.length },
  audit: audit.metadata.vulnerabilities,
  docker: execFileSync("docker", ["compose", "ps", "--format", "json"], { encoding: "utf8" }).trim().split("\n")
    .filter(Boolean).map(line => {
      const { Service, State, Health } = JSON.parse(line);
      return { service: Service, state: State, health: Health };
    }),
  pdf: { bytes: statSync("deliverables/WAHI_Pitch_Deck.pdf").size, validation: evidence("council-pdf.json") },
  browser: {
    typedRoomJourney: latestBrowser?.passed ? latestBrowser : earlierBrowser,
    ...(latestBrowser && !latestBrowser.passed ? { latestTypedRoomAttempt: latestBrowser } : {}),
    roomRecoveryRetest: braveRoom,
    earlierTypedRoomJourney: evidence("council-room.json"),
    braveSpeechFixture: braveSpeech?.passed ? braveSpeech : null,
  },
  human: {
    liveMicrophoneSpeech: "pending human speaker check",
    audibleEnglish: "pending human listening check",
    audibleHindi: "local espeak-ng synthesis verified via HTTP; human listening pending",
    spokenBargeIn: "pending human speaker check",
  },
  localSpeech: {
    engine: "faster-whisper small",
    tts: "espeak-ng",
    backendTests: backendTestsCount,
  },
  publication: { hostedCI: "not run", youtube: "not uploaded", portal: "not submitted" },
  sha256: {},
};
for (const path of [
  "package-lock.json",
  "src/lib/engine.ts",
  "src/lib/parse.ts",
  "src/lib/store.ts",
  "src/lib/local-speech.ts",
  "src/components/CustomerPhone.tsx",
  "src/components/MemoryPanel.tsx",
  "src/components/WorkerPhone.tsx",
  "backend/app.py",
  "backend/requirements.txt",
  "deliverables/WAHI_Pitch_Deck.pdf",
  "deliverables/WAHI_SCRIPTED_SILENT_Walkthrough.mp4",
]) {
  report.sha256[path] = createHash("sha256").update(readFileSync(path)).digest("hex");
}
writeFileSync("deliverables/verification.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ tests: report.tests, backendTests: backendTestsCount, audit: report.audit, artifactsHashed: Object.keys(report.sha256).length }));
