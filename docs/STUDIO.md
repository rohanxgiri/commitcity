# CommitCity Studio

Studio is the website in `apps/studio`. Visitors enter a GitHub username, explore public commits by date, download the skyline, and get the code that puts it on their profile.

It is a separate npm package with its own lockfile. The GitHub Action installs from the repository root and never downloads any of it.

## Run it locally

Needs Node.js 24 or newer.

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
| `npm run check` | Everything above that checks something |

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

Ranges cover 1 to 90 days, both ends included, from 2008 up to today in UTC. GitHub dates a commit by its author's own calendar day.

## Connect live data

GitHub's GraphQL API always needs a token, and the `GITHUB_TOKEN` from GitHub Actions does not exist on a web server. Studio uses a **GitHub App with no permissions beyond the mandatory read-only metadata**. Its tokens last one hour, are created on the server, and belong to no person's account.

1. Open **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**.
2. Choose a name and use the repository address as the homepage. Under **Webhook**, clear **Active**.
3. Leave every permission at **No access**. GitHub adds read-only **Metadata** by itself. Allow installation on **Only on this account**, then create the App.
4. Copy the **Client ID**.
5. Under **Private keys**, generate a key. A `.pem` file downloads.
6. Open **Install App** and install it on your account with **Only select repositories**, choosing one *public* repository. The App then has no route to a private one.
7. The address of the page you land on ends in `/installations/NUMBER`. That number is the installation ID.
8. Convert the key to one line. In Git Bash or Linux: `base64 -w0 your-key.pem`. On macOS: `base64 -i your-key.pem`.
9. Copy `apps/studio/.env.example` to `apps/studio/.env.local` and fill in the three `GITHUB_APP_` values. Git ignores that file.
10. Check it against real data, using your own username and somebody unrelated:

    ```sh
    cd apps/studio
    node --env-file=.env.local scripts/verify-github.ts YOUR_USERNAME ANOTHER_USERNAME
    ```

Compare the totals with what you know to be true. **Do not skip this step.** GitHub's documentation does not say whether an App with only metadata access can see every user's public contributions. A total of zero for somebody active means it cannot.

Afterwards store the `.pem` file somewhere safe or delete it. You can generate a new one at any time.

## Deploy to Vercel

1. In Vercel, import the repository.
2. Set **Root Directory** to `apps/studio`. Keep **Include source files outside of the Root Directory** on: the engine and fonts live two levels up.
3. Leave the framework (Next.js) and the commands as detected. Choose Node.js 24.x.
4. Add the environment variables below, then deploy.
5. Add a rate limit rule. The free plan includes one: **Firewall → Configure → New Rule**, request path equals `/api/commits`, action **Rate Limit**, 30 requests per 60 seconds per IP address.
6. Set `NEXT_PUBLIC_SITE_URL` to the final address and redeploy. This enables the "Explore my commit history" link in the installation steps.

| Variable | Secret | Purpose |
| --- | --- | --- |
| `GITHUB_APP_ID` | no | Client ID of the App |
| `GITHUB_APP_INSTALLATION_ID` | no | Installation number |
| `GITHUB_APP_PRIVATE_KEY` | **yes** | Base64 private key. Mark it **Sensitive** |
| `NEXT_PUBLIC_SITE_URL` | no | Public `https://` address. Visible to browsers |

Set the App variables for **Production** only. Preview deployments then use demo data and cannot spend the shared allowance.

### Limits and cost

Studio needs no database, storage or paid service.

- **GIFs cost the server nothing.** They are made in the visitor's browser. On a laptop a 30-day, 3-second GIF takes about 4 seconds, and the largest (90 days, 6 seconds) about 17. Phones are slower.
- **A lookup** usually makes one GitHub request and never more than 12. It is abandoned after about 25 seconds. The function may run for 45.
- **Caching:** Vercel's CDN keeps answers for 10 minutes when the range includes the last two days, otherwise 6 hours. Expired answers can be served once more while a fresh one loads.
- **GitHub's allowance** is shared by all visitors and refills hourly. The verification script prints its size.

## Security

- The private key and tokens stay on the server. The browser learns only whether live data is configured.
- Each token is requested with metadata access only, even if the App is given more later.
- Private repositories are excluded before counting. No repository names are returned.
- The API accepts exactly `username`, `from` and `to`, validates each, and refuses requests started by other websites.
- Built-in limits are 20 new lookups per minute per visitor and 60 per server instance. Instances do not share counters, so the firewall rule above is what holds under real abuse.
- Failures return a code and never data. A skyline is drawn only when GitHub itemised every commit it reported.
- Pages load nothing from other sites. The content security policy allows inline scripts, because Next.js needs them on pre-rendered pages. Usernames are restricted to letters, numbers, `-` and `_`, and escaped when drawn.

If the private key leaks, delete it in the App's settings. Its tokens stop working within an hour.

## After an Action release

Update `RELEASE` in `apps/studio/lib/install.ts` with the new version and its full commit. Studio hands out this reference, so change it only after the release passed its live test.

```sh
git rev-parse v1.0.0-rc.1^{commit}
```
