# Contributing to uchcharan

Thank you for helping Indian voices sound right. 🙏

## Easiest ways to help

- **Report a wrong reading.** Open a [bug report](https://github.com/densa850-lab/uchcharan/issues/new?template=bug_report.md) with the input text, what uchcharan said, and what a native speaker would say.
- **Ask for a language, a format or a brand name.** Use the [language or rule request](https://github.com/densa850-lab/uchcharan/issues/new?template=language_request.md) form.
- **Check Hindi or Marathi output.** Native speakers are the most valuable reviewers. Comment on any issue labelled `needs-native-speaker`.

## Changing the code

1. Fork the repo and create a branch.
2. Run `npm test` (Node 18 or newer, no install step: there are no dependencies).
3. Add a test in `test/` for every rule you add or fix: input, expected spoken output.
4. Keep rules plain and fast. No network calls, no models, no new dependencies.
5. Open a pull request and fill in the checklist.

Language rules live in `src/lang/<code>.js`; the shared patterns are in `src/rules.js`.

## Licence

By contributing you agree that your work is released under the [MIT licence](LICENSE).
