# CommitCity Studio

Studio is the website in `apps/studio`. Visitors enter a GitHub username, explore public commits by date, download the skyline, and get the code that puts it on their profile.

It is a separate npm package with its own lockfile. The GitHub Action installs from the repository root and never downloads any of it.

## Run it locally

Needs Node.js 24. Newer versions work too, with a warning from npm.

```sh
cd apps/studio
npm ci
npm run dev
```

Open <http://localhost:3000>. Without credentials Studio shows demo data, labelled as such, and says that live data is not connected.

| Command | Does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` then `npm start` | Production build, served locally |
| `npm test` | Unit tests |
| `npm run test:e2e` | Browser tests against the last build. Needs Google Chrome |
| `npm run check` | Types, unit tests, build and browser tests |

To add Firefox and WebKit, Safari's engine, run `npx playwright install firefox webkit` once, then set `ALL_BROWSERS=1`.

## How it fits together

| Part | Where it runs | Notes |
| --- | --- | --- |
| Drawing, layout, themes, SVG | Browser and server | The same files in `src/` that the Action uses |
| GIF | Visitor's browser, in a worker | Same encoder, fonts and rasterizer as the command line. Output is byte-for-byte identical |
| `GET /api/commits` | Server | The only code that talks to GitHub |

Links hold the whole configuration, for example:

```text
/studio?username=rohanxgiri&theme=graphite
/studio?username=rohanxgiri&from=2026-12-01&to=2026-12-31
/studio?username=rohanxgiri&month=2026-12&scale=linear
```

Ranges cover 1 to 90 days, both ends included, from 2008 up to today. GitHub dates a commit by its author's own calendar day.

**Recent ranges** (14, 30, 60 and 90 days) end on the visitor's own date and move on at their midnight, even in a tab that stays open. Today's count is looked up again every ten minutes while the page is visible. If that fails, the last answer stays on screen. The server accepts dates up to the newest one anywhere on Earth, so a link made in Auckland opens in Honolulu.

**Construction** starts when a quarter of the city is on screen and stops while it is not. Visitors who prefer reduced motion see the finished city, and can still press **Replay**.

## Connect live data

GitHub's GraphQL API always needs a token, and the `GITHUB_TOKEN` from GitHub Actions does not exist on a web server. Studio uses a **GitHub App with no permissions beyond the mandatory read-only metadata**. Its tokens last one hour, are created on the server, and belong to no person's account.

1. Open <https://github.com/settings/apps/new>.
2. **GitHub App name:** anything unique, up to 34 characters. **Homepage URL:** the repository address. Leave the callback, setup and user authorization fields as they are.
3. **Webhook:** clear **Active**.
4. **Permissions:** change nothing. GitHub adds read-only **Metadata** by itself.
5. **Where can this GitHub App be installed?** Choose **Only on this account**, then **Create GitHub App**.
6. Copy the **Client ID** from the App's page. It is not a secret. The client *secret* is not needed.
7. In the App's sidebar open **Credentials → Key pairs** and choose **New key**. A `.pem` file downloads. This one is secret.
8. In the sidebar open **Install App** and install it on your account with **Only select repositories**, choosing one *public* repository. The App then has no route to a private one.
9. The address of the page you land on ends in `/installations/NUMBER`. That number is the installation ID.
10. Let the setup script write `.env.local`, which Git ignores. It converts the key and prints no values:

    ```sh
    cd apps/studio
    node scripts/setup-env.ts CLIENT_ID INSTALLATION_ID "path/to/downloaded-key.pem"
    ```

11. Check everything against real data, using your own username and people unrelated to you:

    ```sh
    node --env-file=.env.local scripts/verify-github.ts YOUR_USERNAME ANOTHER_USERNAME
    ```

The check confirms that the App and its installation have read-only metadata and nothing else, that no private repository is reachable, and that daily counts agree with GitHub's public commit search, a separate API it calls without credentials.

**Do not skip step 11.** GitHub's documentation does not promise that an App with only metadata access can see every user's public contributions. It could on 1 January 2027; see [Live verification](#live-verification). A total of zero for somebody active would mean that this changed.

Afterwards store the `.pem` file somewhere safe or delete it. You can create a new key at any time.

### Live verification

Checked on 1 January 2027 with the App described above, for December 2026:

| User | Studio | Independent source |
| --- | --- | --- |
| `rohanxgiri` | 15 commits in 4 repositories | Commit search: the same on all 31 days |
| `torvalds` | 354 in 1 | Commit search: the same on all 31 days |
| `gaearon` | 25 in 1 | Commit search: 24, one day differs by one |
| `octocat` | 0 | Commit search: 0 in own repositories |
| `antfu` | 762 in 50 | Commit search: 417. The rest checked in Git, see below |

GitHub credits co-authored commits, and author search does not find them. Clones of six of `antfu`'s busiest repositories give these authored plus co-authored commits, against Studio's figure: 113 and 113, 87 and 87, 21 and 21, 63 and 61, 152 and 148, 38 and 32. Names were matched by text there, so small differences are expected.

Also checked: 90 days of `sindresorhus` (84 repositories), months back to January 2012, February of a leap year, and ranges across new year. Two adjoining ranges add up to the whole. Unknown users and organizations are reported as not found.

## Deploy to Vercel

1. In Vercel, import the repository.
2. Set **Root Directory** to `apps/studio`. Keep **Include files outside the root directory in the Build Step** on: the engine and fonts live two levels up.
3. Leave the framework (Next.js) and the commands as detected. `package.json` selects Node.js 24, whatever the project setting says.
4. Add the environment variables below, then deploy.
5. Add a rate limit rule. The free plan includes one: **Firewall → Configure → New Rule**, request path equals `/api/commits`, action **Rate Limit**, 30 requests per 60 seconds per IP address.
6. Set `NEXT_PUBLIC_SITE_URL` to the final address and redeploy. This enables the "Explore my commit history" link in the installation steps.

| Variable | Type in Vercel | Purpose |
| --- | --- | --- |
| `GITHUB_APP_ID` | Config | Client ID of the App |
| `GITHUB_APP_INSTALLATION_ID` | Config | Installation number |
| `GITHUB_APP_PRIVATE_KEY` | **Secret** | The value from `.env.local`. Vercel never shows a Secret again after saving |
| `NEXT_PUBLIC_SITE_URL` | Config | Public `https://` address. Visible to browsers |

Set the App variables for **Production** only. Preview deployments then use demo data and cannot spend the shared allowance.

### Limits and cost

Studio needs no database, storage or paid service.

- **GIFs cost the server nothing.** They are made in the visitor's browser. They use up to four helper workers. On a laptop a 30-day, 3-second GIF takes about 1.5 seconds, and the largest (90 days, 6 seconds) about 5. Phones are slower.
- **A lookup** usually makes one GitHub request and never more than 12. It is abandoned after about 25 seconds. The function may run for 45.
- **Caching:** Vercel's CDN keeps answers for 10 minutes when the range includes the last two days, otherwise 6 hours. Expired answers can be served once more while a fresh one loads, and for up to 6 hours while GitHub is failing. A new deployment starts with an empty cache.
- **Free plan allowances** (checked December 2026): 1 million CDN requests, 1 million function calls, 4 CPU hours and 100 GB of transfer a month. A first visit makes about 25 requests, so CDN requests run out first, at roughly 40,000 first visits. Vercel then pauses the site instead of billing. The free plan is for non-commercial use.
- **GitHub's allowance** is 5,000 points an hour, shared by all visitors. A lookup normally costs one point, even for 90 days and 84 repositories.

## Security

- The private key and tokens stay on the server. The browser learns only whether live data is configured.
- Each token is requested with metadata access only, even if the App is given more later.
- Private repositories are excluded before counting. No repository names are returned.
- The API accepts exactly `username`, `from` and `to`, validates each, and refuses requests started by other websites.
- Built-in limits are 20 new lookups per minute per visitor and 60 per server instance. Instances do not share counters, so the firewall rule above is what holds under real abuse.
- When GitHub reports that its allowance is spent, new lookups stop for a minute. A revoked token is replaced once, automatically.
- Failures return a code and never data. A skyline is drawn only when GitHub itemised every commit it reported.
- Pages load nothing from other sites. The content security policy allows inline scripts, because Next.js needs them on pre-rendered pages. Usernames are restricted to letters, numbers, `-` and `_`, and escaped when drawn.

If the private key leaks, create a new key first, because GitHub does not let you delete the only one. Then update the variable and delete the old key. Tokens already issued stop working within an hour.

## After an Action release

Update `RELEASE` in `apps/studio/lib/install.ts` with the new version and its full commit. Studio hands out this reference, so change it only after the release passed its live test.

```sh
git rev-parse v1.0.0-rc.1^{commit}
```
