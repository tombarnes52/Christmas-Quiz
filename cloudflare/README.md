# Christmas quiz on Cloudflare

The quiz, its buzzers, an editor and picture storage, all on one password-protected site.

| Page | Who | What |
| --- | --- | --- |
| `/host` | Quizmaster (password) | The quiz screen for the projector |
| `/edit` | Quizmaster (password) | Change the title, wording, rounds, questions, pictures and sounds |
| `/remote` | Quizmaster (secret QR code from the setup page) | Answers, marking and controls on your phone |
| `/play` | Teams (five-letter code, no password) | Buzzer and typed answers |

## For another year

Open the editor, press **New quiz** and start from a copy. Change what you like, then press **Put it on the quiz screen**. Old quizzes stay in the list at the top.

## If the password is forgotten

In the Cloudflare dashboard open Workers & Pages, `christmas-quiz`, Settings, Variables and Secrets. Change `SETUP_KEY` to a new long random value, then open `/setup#` followed by that value and choose a new password.

## How it's put together

- `src/worker.js`: sign-in, storage and the buzzer rooms. Two Durable Objects: `Vault` keeps the password (hashed), quizzes, history and files; `Room` passes messages for one quiz code.
- `public/`: the pages. Only the join, remote and sign-in pages load without the password.
- `public/seed.json`: the quiz a brand new site starts with.

To deploy from a computer: `npm install`, `npx wrangler login`, `npx wrangler secret put SESSION_KEY`, `npx wrangler secret put SETUP_KEY`, `npx wrangler deploy`. To try it locally, put both secrets in `.dev.vars` and run `npx wrangler dev`.
