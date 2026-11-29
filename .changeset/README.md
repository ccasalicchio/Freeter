# Changesets

One changeset file per user-visible change, added with `yarn changeset` in the same PR.
At release time `yarn changeset:version` turns them into the `package.json` version bump
and a `CHANGELOG.md` entry. Freeter is an app, not an npm package: never run
`changeset publish`. See "Releases" in `CLAUDE.md`.
