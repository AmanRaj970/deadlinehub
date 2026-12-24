# DeadlineHub • Phase 4

Place auth beside server.js. Run these commands from server on the Phase 3 branch or a branch containing it. Use your own development database. This phase uses the existing users table.

    npx prisma migrate status
    npx prisma generate
    npm install bcrypt@6 cookie-parser@1 jsonwebtoken@9 express-rate-limit@8
    npm install -D supertest@7
    node auth/check.js

The test uses an isolated Express app, a temporary signing key and your development database. It creates one random user and deletes it after the checks. If the database is empty and Phase 3 is pending, verify the development URL before running npx prisma migrate deploy.

## Connect the running server
From server, generate a private signing key locally.

    node -e "console.log('JWT_SECRET='+require('node:crypto').randomBytes(32).toString('hex'))"

Copy the entire output line into server/.env once. Keep your PORT and DATABASE_URL. Keep .env out of Git. Add only a blank JWT_SECRET= to .env.example.

Compare server.js with auth/server.example.txt. Add the import, enable credentials for the exact React origin, and call mountAuth(app) after express.json(). Preserve existing local edits. Run npm run dev.

## Try it in Postman
Use http://localhost:5000/api/auth as the base. Keep cookies enabled and use raw JSON for POST requests. Use a fictional address and your own temporary test password. A manual registration persists.

1. POST /register with name, email and password. Expect 201. Passwords require at least 15 characters and at most 72 UTF-8 bytes.
2. POST /login with email and password. Expect 200 and an HttpOnly cookie.
3. GET /me should return 200 with id, name and email.
4. POST /logout with {} should return 204.
5. GET /me should now return 401.

## How it works
Registration hashes the password with bcrypt cost 12. Login compares the hash and signs a 15-minute JWT. The browser stores the cookie. For React on localhost port 5173 use Axios withCredentials true and send {} for logout. Use localhost consistently. The requireUser middleware verifies the token and loads the current profile. Future classroom routes must also check membership and role.

## Development scope
Logout clears this browser cookie. A copied token remains valid until expiry. No refresh or server-side session revocation yet. Duplicate registration returns 409 and therefore reveals registration status. The shared login/register limit is 20 requests per IP per 15 minutes in memory. Before public deployment review this for shared campus networks, proxy settings, email verification and account recovery. Use HTTPS, NODE_ENV=production and same-site hosting. Update CORS and the mountAuth origin argument together for a new frontend origin.
