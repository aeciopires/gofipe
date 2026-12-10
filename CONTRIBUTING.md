<!-- TOC -->

- [Contributing](#contributing)
- [About VSCode](#about-vscode)

<!-- TOC -->

# Contributing

> Configure authentication on your account to use the SSH protocol instead of HTTP. See this [tutorial](https://confluence.atlassian.com/bitbucketserver/ssh-access-keys-for-system-use-776639781.html)

- Install the [requirements](REQUIREMENTS.md) (Docker separately, then `make install-deps` and `make check-deps`).

- Create a fork this repository.

- Clone the forked repository to your local system:

```bash
git clone URL_FORKED_REPOSITORY
```

- Add the address for the remote original repository:

```bash
git remote -v
git remote add upstream git@github.com:aeciopires/gofipe.git
git remote -v
```

- Create a branch. Example:

```bash
git checkout -b BRANCH_NAME
```

- Make sure you are on the correct branch using the following command. The branch in use contains the '*' before the name.

```bash
git branch
```

- Make your changes and tests to the new branch. Before committing, run from the repository root:

```bash
make lint   # golangci-lint, hadolint, shellcheck, helm lint --strict
make test   # go test -race (needs gcc; without it the tests run without -race), helm template and the image tag check against VERSION
make -C app vuln
```

- When releasing a new app version (see [docs/08-development-workflow.md](docs/08-development-workflow.md#releasing-a-new-version)):
  - run `make set-version NEW_VERSION=X.Y.Z` in the root. It writes the [VERSION](VERSION) file (the single source of truth) and updates `appVersion` in [helm-chart/Chart.yaml](helm-chart/Chart.yaml) and the image tag shown in the docs. The binary, the image tag, the Docker labels and Docker Compose read the version from the `VERSION` file;
  - add the `# vX.Y.Z` section to [app/CHANGELOG.md](app/CHANGELOG.md);
  - bump `version` in [helm-chart/Chart.yaml](helm-chart/Chart.yaml) if the chart changed, then run `make -C helm-chart gen-docs`;
  - `make check-version` (also run by `make lint` and `make test`) fails if any of these files is out of sync with `VERSION`.
- For changes that are not released yet, update the `# Unreleased` section of the [app/CHANGELOG.md](app/CHANGELOG.md) file.
- Commit the changes to the branch.
- Push files to repository remote with command:

```bash
git push --set-upstream origin BRANCH_NAME
```

- Create a Pull Request (PR) for the `main` branch of the repository. Watch this [tutorial](https://help.github.com/en/github/collaborating-with-issues-and-pull-requests/creating-a-pull-request-from-a-fork).
- Update the content with the suggestions of the reviewer (if necessary).
- After your pull request has been approved and merged, update your local clone:

```bash
git checkout main
git pull upstream main
```

- Clean up after your pull request is merged with command:

```bash
git branch -d BRANCH_NAME
```

- Then you can update the `main` branch in your forked repository.

```bash
git push origin main
```

- And push the deletion of the feature branch to your GitHub repository with command:

```bash
git push --delete origin BRANCH_NAME
```

- To keep your fork in sync with the original repository, use these commands:

```bash
git pull upstream main
git push origin main
```

Reference:

- https://blog.scottlowe.org/2015/01/27/using-fork-branch-git-workflow/

# About VSCode

Use a IDE (Integrated Development Environment) or text editor of your choice. By default, the use of VSCode is recommended.

VSCode (https://code.visualstudio.com), combined with the following plugins, helps the editing/review process, mainly allowing the preview of the content before the commit, analyzing the Markdown syntax and generating the automatic summary, as the section titles are created/changed.

- Markdown-lint: https://marketplace.visualstudio.com/items?itemName=DavidAnson.vscode-markdownlint
- Markdown-toc: https://marketplace.visualstudio.com/items?itemName=AlanWalk.markdown-toc
- Markdown-all-in-one: https://marketplace.visualstudio.com/items?itemName=yzhang.markdown-all-in-one

Additional plugins:

- Gitlens: https://marketplace.visualstudio.com/items?itemName=eamodio.gitlens
- Docker: https://marketplace.visualstudio.com/items?itemName=ms-azuretools.vscode-docker
- YAML: https://marketplace.visualstudio.com/items?itemName=redhat.vscode-yaml

Themes for VSCode:

- https://vscodethemes.com/
- https://code.visualstudio.com/docs/getstarted/themes
- https://dev.to/thegeoffstevens/50-vs-code-themes-for-2020-45cc