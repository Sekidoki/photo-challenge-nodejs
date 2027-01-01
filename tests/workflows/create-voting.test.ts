import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "../support/harness.js";
import type { JobRequest } from "../../src/core/models.js";
import { jobStore } from "../../src/infra/job-store.js";
import type { CommonsBot } from "../../src/services/commons-bot.js";
import { runCreateVotingWorkflow } from "../../src/workflows/create-voting.js";

test("runCreateVotingWorkflow fails without publishing when there are no entries", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "create-voting-"));
  const request = {
    action: "create-voting",
    challenge: "2026 - December - Stacks",
    publishMode: "sandbox",
    credentials: { name: "Example User@BotApp" }
  } as JobRequest;
  const job = jobStore.create(request, directory);
  const savedTitles: string[] = [];
  const bot = {
    readPage: async (title: string) => ({
      title,
      content: "===={{Entries tag}}====\\n<gallery>\\n</gallery>",
      revisionTimestamp: null,
      revisionId: null
    }),
    savePage: async (title: string) => {
      savedTitles.push(title);
    }
  } as unknown as CommonsBot;

  try {
    await assert.rejects(
      runCreateVotingWorkflow({
        bot,
        paths: { inputDir: directory, generatedDir: directory },
        jobId: job.id,
        request,
        challengeSlug: "stacks"
      } as unknown as Parameters<typeof runCreateVotingWorkflow>[0]),
      /would have no entries, so nothing was published/
    );
    assert.deepEqual(savedTitles, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
