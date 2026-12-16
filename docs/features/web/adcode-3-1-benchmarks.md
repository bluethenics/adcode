---
slug: adcode-3-1-benchmarks
title: ADCode 3.1 benchmarks for voice, Team and provider accounts
description: Compare voice input and Team behavior in ADCode 3.0 and 3.1. Inspect the results, repeat the tests and see what we checked for multiple accounts.
section: ADCode 3
published: 2026-12-15
order: 11
related: whats-new-3-1, adcode-3-voice-input, adcode-3-team-on-github, adcode-3-multiple-accounts
---

# ADCode 3.1 benchmarks for voice, Team and provider accounts

If you open just one package in a larger repository, can you still see a teammate’s status after posting your own? We tested three folder depths. ADCode 3.1 kept both members and the shared settings at every depth. We also checked which sample rates the audio converter accepts and what happens when you cancel a retry.

These are repeatable checks of specific behaviors. We ran them locally with synthetic audio, simulated recordings and temporary Git repositories. The counts describe these cases only. They tell us nothing about transcription accuracy, response times or the share of users who encounter a problem.

## What changed since 3.0

| Check | 3.0.0 | 3.1.0 |
| --- | --- | --- |
| Sample rates accepted | 5 of 8 | 8 of 8 |
| Fresh starts after cancellation | 0 of 25 | 25 of 25 |
| Cancelled clips retried | 25 of 25 | 0 of 25 |
| Clip removal requested | 0 of 25 | 25 of 25 |
| Folders that kept both people and settings | 1 of 3 | 3 of 3 |

## Voice input at lower sample rates

The three new cases were 8, 11.025 and 12 kHz. Both versions accepted 16, 22.05, 24, 44.1 and 48 kHz. This matters when a headset supplies audio below 16 kHz. The 3.1 converter can turn that stream into the 16 kHz input the transcriber expects.

We generated one second of a 440 Hz tone at each rate. We fed it to the converter in one buffer and then in blocks of 128 samples. Both paths had to produce identical samples, all within the allowed range. We included the end of the filter response and allowed up to 64 samples either side of 16,000. Physical microphones, permissions and Bluetooth connections still need device testing.

## Correcting a live transcript in 3.1

We tested 24 pairs of initial and final transcripts, with an edit in between. For example, we changed “the data base test” to “the server test.” When the final transcript came back as “the database test is OK,” the draft read “the server test is OK.”

We also tried corrections that a speech model might make on its own. We changed “open” to “inspect” in “Please open the file.” The final result from our test was “Please, inspect the file and save.” The draft read “Please inspect the file and save.” The new comma did not cause a second “inspect.”

In 23 cases, ADCode inserted the expected text once. In the remaining case, we deleted the whole transcript and the draft stayed empty. None of the 24 cases requested automatic cleanup.

We included repeated words, punctuation changes and examples in Arabic, Chinese and Thai. One Thai example checked that the next word survived when it followed a period without a space.

Two examples tested text you might dictate while coding. We replaced `foo` with `bar` before the transcript changed to `foo.ts`. The draft kept `bar.ts`. We also corrected `Version 2.9` to `Version 3.1`. When the transcript added `.0 is here`, the draft read `Version 3.1.0 is here`.

This check runs the editing and draft code with supplied text. It measures how ADCode handles corrections. It doesn’t measure microphone latency or how well a model recognizes an accent. [Try editing a word while you speak](/docs/adcode-3-voice-input).

## Cancelling a transcription retry

We made a transcription fail, then held a second recorder open while it was releasing the microphone. We asked the first recorder to retry, cancelled while it was waiting, let the second recorder finish and pressed record again.

In 3.1, that last action started a fresh recording in all 25 repetitions. The old clip never went back to the simulated transcriber. We also saw the request to delete the old clip each time. The test uses a callback to observe that request. It does not write an audio file or verify deletion on a particular device.

[Choose a transcription method, add words to your dictionary and try voice input](/docs/adcode-3-voice-input).

## Team updates from a subfolder

We gave Ana and Bo a status each, saved shared settings and updated Bo’s status. Each run started with a fresh working copy and a local Git remote. We opened the repository root, then tested one folder down (`packages`) and two folders down (`packages/widget`).

| Open folder | 3.0.0 kept | 3.1.0 kept |
| --- | --- | --- |
| Repository root | Both + settings | Both + settings |
| One level down | Bo only | Both + settings |
| Two levels down | Bo only | Both + settings |

In both nested cases, 3.0 dropped Ana’s status and the original settings from Team data. We checked member IDs, Bo’s new status and the complete settings. The local and remote main branches and the working files stayed unchanged in all six runs. This check exercises Git locally. GitHub permissions and network failures are outside its scope.

[Set up Team and check who is working on the same files](/docs/adcode-3-team-on-github).

## Multiple accounts in 3.1

We tested this new feature separately. We created four sample profiles each for Codex and Claude. All eight got distinct folders. All eight attempts to reuse a name with different capitalization and extra spaces triggered a duplicate warning within the same provider.

We then removed one profile per provider. ADCode recognized both old IDs as unavailable and chose a fresh folder each time we recreated a name. We used dummy profiles without signing in. This check covers names and storage paths only. It makes no claim about authentication or provider billing.

[Add another account and choose which one a thread uses](/docs/adcode-3-multiple-accounts).

## Reproduce the checks

[Open the raw results and source hashes](/benchmarks/adcode-3-1.json) or [read the comparison script](/benchmarks/adcode-3-1.mjs.txt). We ran the checks on Windows x64 with Node.js 26.14.0 and Git 2.55.0.windows.5. A second run produced the same counts.

1. You need access to both source revisions. Use a desktop checkout at `c8a12ec5fdb5` with its dependencies installed and the 3.0.0 commit `17b9f9ea3236` in its Git history. The results file gives both full commit IDs.
2. Save the script as `compare-adcode.mjs` in the checkout root. Read it before running it. It creates temporary Git repositories and profile folders, then removes its temporary directory.
3. Run `node compare-adcode.mjs` there. Compare the last line, starting with `REPORT`, with the results file.

The script loads the voice and Team modules from each Git revision with the same installed dependencies. The correction and account checks cover 3.1 only. You can also [review all the changes in 3.1](/docs/whats-new-3-1).
