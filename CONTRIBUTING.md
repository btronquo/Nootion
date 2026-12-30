# Contributing to Nootion

Thanks for your interest! Nootion is open source, but **not open to code contributions**: pull requests
are not accepted and will be closed. This keeps the project in the hands of a single author, who stays free to
decide its future. Bug reports, ideas and feedback are very welcome, and so is forking it under the terms of
the [AGPL-3.0](LICENSE).

## Reporting a bug or suggesting an idea

Open an issue with the matching template. For a bug, include the version (at the bottom of the Administration page),
your setup and the steps to reproduce it.

For a security issue, don't open a public issue: see [SECURITY.md](SECURITY.md).

## Building it yourself

Requirements: Node.js 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev          # server on :3000, interface on http://localhost:5173
pnpm test         # automated tests
pnpm typecheck
pnpm lint         # mistakes the compiler doesn't see (ESLint)
pnpm format       # formatting (Prettier, 160 columns)
```

Code layout:

```
apps/server          Fastify API + Drizzle + SQLite (tests in apps/server/test)
apps/web             React + Vite + Tailwind + TipTap interface
packages/shared      Types, validation, formula and view engines, translations, shared by both
apps/server/plugins  Plugins that ship with the app (see docs/PLUGINS.md)
```

After changing `apps/server/src/db/schema.ts`, create the migration with
`pnpm --filter @nootion/server db:generate`. Migrations are applied at startup.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts fit together.

## Branches and releases

Nootion follows git flow:

| Branch | Role |
|---|---|
| `main` | Released versions only. Protected: changed only by a pull request whose `test` check passed. Each release merged into it is tagged `vX.Y.Z`, which publishes the image. |
| `develop` | The next version. Features are merged into it; each push publishes the `develop` image. |
| `feature/<name>` | One feature or fix, from `develop`, merged back into `develop` by a pull request once the tests pass. |
| `release/X.Y.Z` | From `develop` when a version is ready: version numbers, CHANGELOG date, last fixes. Merged into `main` (then tagged) and back into `develop`. |
| `hotfix/X.Y.Z` | From `main` for an urgent fix to the released version. Merged into `main` (then tagged) and into `develop`. |

A release, step by step:

```bash
git switch develop && git pull
git switch -c release/1.3.0
# set "version" in the package.json files, date the version in CHANGELOG.md,
# add its translation to changelog/CHANGELOG.<language>.md (fr, de, es, it), commit
git push origin release/1.3.0
```

Then, on GitHub, open a pull request from `release/1.3.0` into `main`, wait for `test`, and merge it with
**Create a merge commit** (not squash: the release commits must stay in `main`'s history). Then:

```bash
git switch main && git pull
git tag -a v1.3.0 -m "Nootion 1.3.0"
git switch develop && git merge --no-ff main
git push origin develop v1.3.0
git push origin --delete release/1.3.0 && git branch -d release/1.3.0
```

The tag goes on `main`'s merge commit, so the published image is exactly what `main` holds.

A hotfix, step by step (an urgent fix to the released version, without what `develop` holds):

```bash
git switch main && git pull
git switch -c hotfix/1.3.1
# fix, add a test, set "version" to 1.3.1 in the package.json files, add the version to CHANGELOG.md, commit
git push origin hotfix/1.3.1
```

Open a pull request from `hotfix/1.3.1` into `main`, wait for `test`, merge it with **Create a merge commit**, then
tag and bring the fix back into `develop` exactly as for a release:

```bash
git switch main && git pull
git tag -a v1.3.1 -m "Nootion 1.3.1"
git switch develop && git merge --no-ff main
git push origin develop v1.3.1
git push origin --delete hotfix/1.3.1 && git branch -d hotfix/1.3.1
```

### Publishing the image

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the tests on every pull request and on pushes to
`main` and `develop`, and publishes the image to GitHub's registry as `ghcr.io/btronquo/nootion` (no setup needed:
it uses the token provided by GitHub Actions):

- on every push to `develop`: tags `develop` and `develop-<commit>`;
- on every git tag `vX.Y.Z` (put on `main` when a release is merged): tags `X.Y.Z`, `X.Y` and `latest`.

On GitHub, the first published image is private: *Packages > nootion > Package settings > Change visibility > Public*.
For each version, also create the release (*Releases > Draft a new release*) with the version's CHANGELOG section.

To try the image locally before publishing: `docker build -f docker/Dockerfile -t nootion:local .`

## Translations

The interface is translated into English, French, German, Spanish, Italian and Russian. To add a language or finish one, see
[docs/TRANSLATING.md](docs/TRANSLATING.md); a partial translation is welcome, missing texts are shown in English.
For reference, here is how the interface texts work:

Every text shown to users goes through `t("key")` (from `@nootion/shared`), never a literal string.
The catalogues live in `packages/shared/src/i18n/`:

- `en.ts` is the reference: add new keys there first.
- `fr.ts` must have exactly the same keys (TypeScript and a test check it). The other languages may lack keys:
  `pnpm i18n:check` lists, per language, what is missing and what must be fixed.
- `{name}` placeholders are filled from the second argument of `t()`; a message with plural forms (`{ one, other }`,
  plus `few`, `many`… where a language has them) is chosen by the `count` parameter.

## License

Nootion is published under the [AGPL-3.0](LICENSE) license.
