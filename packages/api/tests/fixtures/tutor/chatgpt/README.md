# ChatGPT answers, for the blind comparison

Optional. To add ChatGPT as a column in `../REPORT.md`:

1. Open ChatGPT (any plan; note the model in `MODEL.txt` here).
2. For each question in `../questions.json`, start a new chat and paste the
   question's `message` exactly. Paste the note's text from `../notes.json`
   first only if you want to compare "with notes" (say which in `MODEL.txt`).
3. Save the answer as Markdown in this folder, named by the question's `id`:
   `01-os-concept.md`, `02-os-process.md`, …
4. Run `npm run eval:tutor` again. Each answer found here becomes one more
   column, shuffled with the others; the key is at the end of the report.

The eval never fetches ChatGPT itself.
