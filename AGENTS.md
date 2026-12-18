# AGENTS.md

Instructions for the whole repository. `backend/AGENTS.md` and `frontend/AGENTS.md` add rules for each app.

## Commits: atomic

Make atomic commits: each commit is one logical change, complete on its own.

- **One change per commit.** A feature, a fix, a refactor, a dependency bump, formatting: each gets its own commit. Don't mix a refactor or a reformat into a feature commit; commit it before or after.
- **Every commit works.** Typecheck, lint and the tests touched by the change pass at each commit, so `git bisect` and reverts stay safe. Code, its tests, its migration and its docs go in the same commit.
- **Commit as you go.** When a step of the task is done and verified, commit it before starting the next. Splitting one large diff afterwards means rebuilding in-between versions of files, which is slow and error-prone.
- **Stage deliberately.** Name the files (`git add <paths>`), or stage hunks, rather than `git add -A`. Check `git diff --staged` before committing. Never commit `.env`, credentials, `coverage/`, `node_modules/` or build output.
- **Messages:** [Conventional Commits](https://www.conventionalcommits.org/) with the app as scope: `feat(backend): …`, `fix(frontend): …`, `chore(infra): …`, `docs: …`, `test(backend): …`. Subject in the imperative, under ~72 characters. The body says why, and what a reviewer should know.
- **Branches:** work on a feature branch (`feat/…`, `fix/…`, `chore/…`), never commit to `main`. Ask before pushing, and before rewriting history that has been pushed.
