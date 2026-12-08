# Audit, 8 Dec 2026: onboarding, notes, files, focus, Nova limits, Tutor coverage

Read-only audit of `main` at 799477d, before the Dec 2026 learning brief. Every finding names its file.

## 1. Onboarding

- **Today:** `apps/web/components/onboarding-flow.tsx`. A welcome screen, then 9 questions, one per screen:
  1. nickname
  2. what you do
  3. what you're working on
  4. hours a week
  5. what gets in the way
  6. language
  7. tone
  8. Telegram
  9. creature name

  A Nova reveal plays before the last question. Then a finish screen offers *Build with Nova* or *Import a map*.
- **What each answer drives** (`packages/api/src/nova/product/onboarding-answers.ts`, stored by `onboarding-completion.ts → profileFromAnswersV3`):

  | Answer | Stored as | Read by |
  |---|---|---|
  | nickname | `onboardingAnswers.nickname` | What Nova calls them |
  | audience | `learningContexts` | Vocabulary, template order |
  | working on | `workingOn` | Setup templates, one context line |
  | weekly hours | `weeklyHours` | `dailyStudyMinutes`, the planner's daily limit |
  | obstacles | `obstacles` | A support section in Nova's context |
  | language | `language` | Reply language when the message doesn't decide it |
  | tone | `tone` | Register line |
  | Telegram | `telegram` | Whether the finish screen offers linking (never a connection) |
  | creature name | `UserProfile.creatureName` | The creature's name |

- **What is missing:** none of the answers builds the first map, and there is no deadline question.
- **Funnel:** no events exist. No table or call records onboarding started, finished or first map built, so a before/after needs new events (`NovaLearningEvent` is the natural home).

## 2. Notes editor

- **Editor:** a Markdown `<textarea>` (`note-editor.tsx`, about line 1158) with a toolbar, and three layouts: Write, Split and Preview. It is not TipTap or ProseMirror.
- **Reader:** `note-body.tsx` renders blocks parsed by `note-blocks.ts`:
  - heading, paragraph, list, checklist, code, math (KaTeX), quote, rule, table;
  - callout (10 kinds, foldable);
  - image `kivo-image:` and file `kivo-file:`.
- **NovaMarkdown and the editor:** `markdown/nova-markdown.tsx` is NoteBody plus highlighted code with Copy, Mermaid (strict) and stream healing. The note reader itself does not draw Mermaid or highlight code.
- **Paste:** `paste-markdown.ts` turns clipboard HTML into Markdown and drops fonts and colours. It already keeps headings, lists, tables and code. It doesn't keep maths from ChatGPT's KaTeX HTML.
- **Images:** `NovaNoteImage`, bytes in Postgres, limited to 2.5 MB and 8,000 px a side.
- **Attachments:** `NovaNoteAttachment` accepts **PDF only** (`note-files.ts`, 10 MB), with no text extraction stored.
  - PDF import transcribes the PDF with the model once (`note-import.ts`, 12,000 output tokens).
  - **Nothing in Nova chunks or retrieves.**

## 3. Focus

- **Already shipped (30 Nov):** one server-timed session and a floating corner timer on every page but Home and Focus (`focus/focus-dock.tsx`). It has pause, resume, End, pop-out (Document PiP, or video PiP in Safari) and the tab title and favicon ring.
- **The gap:** `use-start-session.ts` does `router.push('/focus')` after every start, so every surface that starts focus navigates. These are the note editor, knowledge map, knowledge, saved pages, Today, calendar and choose-another.
- **Linking:** a session links to a topic by `topicName`/`subjectName`, not by id or note. Quick Focus asks "What was this on?" (`session-topic.tsx`).
- **No start button yet** on tasks, Tutor answers or the command bar.

## 4. Nova limits (the "word limit")

The limit learners hit is a **silent character cap on the input box**. `maxLength` makes the browser drop everything past the cap when pasting, with no message:

| Surface | Cap | File |
|---|---|---|
| Nova chat | 2,000 characters | `talk-to-nova.tsx:104` |
| Build with Nova | 2,000 characters (`MESSAGE_MAX`) | `builder/conversation.tsx:250`, `builder-state.ts` |
| Tutor message | 1,000 characters | `nova-tutor.tsx:371`; the server refuses: "Keep it under 1000 characters." |
| Tutor passage | 2,000 characters | "Select under 2,000 characters to ask Nova" and "Select less: Nova takes up to 2,000 characters at a time." (`note-editor.tsx:1112,1153`) |
| Extension question | 500 characters | `page-question.ts` |
| Capture | 8,000 / 20,000 characters | `capture-draft-rules.ts`, `note-capture.ts` |

**Output caps** (`maxOutputTokens`; Claude adds 4,096 tokens of thinking headroom):

| Surface | Cap |
|---|---|
| Tutor | 2,000 tokens (deeper 2,600; 10-mark exam 3,200; organise 3,000) |
| Chat response brain | 800 tokens |
| Note edit | 4,000 tokens (structure 8,000) |
| Note assist | 900 or 2,000 tokens |
| Import transcription | 12,000 tokens |

- **Style rule** (`tutor/style.ts`): "Length: 150 to 300 words by default."
- **Note window:** the Tutor sees at most 16,000 characters of the note (`TUTOR_NOTE_WINDOW`), centred on the passage.
- **Prompt guard:** prompts are capped at 100,000 tokens (`CLAUDE_PROMPT_TOKENS_MAX`, `llmProviders.ts`). Anything above is refused, never cut.
- **Effort:** low everywhere; 10-mark exams go to medium.

## 5. Tutor coverage: reproduced

**Setup:** `src/nova/__eval__/tutor-coverage.ts`, real tutor code with real Claude on the test database. It ran 8 requests; the first 5 are the audit cases. The full table is in `packages/api/tests/fixtures/tutor/COVERAGE-before.md`.

**Coverage before: 27/42 parts (64%).**

| Case | Sent | Result | Cause |
|---|---|---|---|
| Three ideas + compare (OS) | 60 characters | 4/4, 302 words | Fine, but at the top of the 300-word band |
| Long passage | 6,005-character selection | **Refused**, 0/5 | Passage cap of 2,000 characters |
| Make notes on a whole 29,446-character note | Model saw 16,000 | **6/10**: units 6–10 missing, exactly the part past the window | 16,000-character window plus the 300-word default |
| Six-question viva list | 728 characters | **Refused** "incomplete", 0/6; output 6,096 tokens = the 2,000 + 4,096 cap | Output cap: the JSON reply was cut, so the whole answer was thrown away. A list of more than 1,000 characters is also silently cut in the box |
| BFS/DFS/Dijkstra + complexity | 103 characters | 5/5, 325 words | Fine |

**Causes, in order:**
1. A low output cap on a JSON reply turns a long answer into **no** answer.
2. The input caps of 1,000 and 2,000 characters.
3. The 16,000-character note window, with no retrieval for the rest.
4. The 150–300-word default applied to multi-part and "make notes" requests.

Low effort was not the cause in any case here.

## 6. MCP

- `create_note` and `update_note` (`packages/api/src/connect/tools.ts:348,375`) take Markdown text plus **images only**: base64, a URL, or ChatGPT attached files that are images.
- No tool attaches a PDF or other document, and none creates a note from a file.
