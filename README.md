# Leads Platform



A React and Express application for importing, searching, and managing leads stored in MongoDB.

## Features

- Authenticated lead access
- Manual lead creation
- JSON, CSV, and Markdown-table imports
- Duplicate protection using name and company
- Server-side search and pagination
- File-size, rate, and request-body limits
- Health endpoint at `/api/health`

## Requirements

- Node.js 20 or newer
- A MongoDB database
- HTTPS in production (authentication uses HTTP Basic credentials)

## Local setup

1. Install dependencies:

   ```sh
   cd server
   npm ci
   cd ../client
   npm ci
   ```

2. Copy `server/.env.example` to `server/.env` and provide a new MongoDB URI,
   API username, and a long random password.

3. Start the API:

   ```sh
   cd server
   npm run dev
   ```

4. In another terminal, start the frontend:

   ```sh
   cd client
   npm start
   ```

Vite proxies `/api` to `http://127.0.0.1:4000`.

If Node reports `querySrv ECONNREFUSED` while connecting to Atlas, add
`DNS_SERVERS=1.1.1.1,8.8.8.8` to `server/.env`. This changes DNS only for the
server process.

## Production

Build the client and start the server:

```sh
cd client
npm ci
npm run build
cd ../server
npm ci --omit=dev
npm start
```

The Express server serves `client/dist` when it exists. Place it behind an HTTPS
reverse proxy and set a restrictive `CORS_ORIGINS` value only if the API and client
use different origins.

## Docker

Make sure `server/.env` exists, then build and start the application:

```sh
docker compose up --build -d
```

Open `http://localhost:4000`. Check its status with:

```sh
docker compose ps
docker compose logs -f
```

Stop the application with:

```sh
docker compose down
```

The image uses a multi-stage build, contains only production server dependencies
and the compiled frontend, and exposes a health check at `/api/health`. MongoDB
remains hosted in Atlas and is configured through `server/.env`.

## Import formats

JSON must contain an array of objects. CSV column names and Markdown headers should
use fields such as:

`name`, `job_title`, `company`, `location`, `company_headcount`,
`company_industry`, `company_type`, `email`, and `phone`.

Name and company are required. Imports return counts for added, duplicate, and
failed rows, plus up to 20 validation errors.

## Existing database migration

The unique name/company index is now case-insensitive. If this database was used
with an earlier version, first merge any records that differ only by letter case.
Then replace the old `name_1_company_1` index so MongoDB can create it with the
`{ locale: "en", strength: 2 }` collation. Back up the collection before changing
indexes.

## Checks

```sh
cd server
npm test
cd ../client
npm run build
```

## Security note

An older version included a MongoDB credential in `server/index.js`. Removing it
from the file does not revoke it. Rotate or delete that database user in MongoDB
Atlas before deploying this version.
