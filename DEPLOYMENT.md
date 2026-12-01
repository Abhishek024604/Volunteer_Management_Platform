# Deployment Guide (Neon + Render + Vercel)

## 1. Database (Neon)
- Already migrated (`npm run migrate`) and seeded (`npm run seed`).
- Use the **pooled** connection string for `DATABASE_URL` and the **direct** (or pooled) connection string for `DIRECT_URL`.
- **Important:** Rotate the Neon password and `JWT_SECRET` before final submission if your credentials were previously exposed outside `.env`.

## 2. Backend API (Render Web Service)
- **Root Directory:** `.` (repository root) or `server`
- If using repository root:
  - **Build Command:** `npm install && npm run build --workspace=server`
  - **Start Command:** `npm start --workspace=server`
- **Environment Variables:**
  - `NODE_ENV=production`
  - `DATABASE_URL=<neon-pooled-url>`
  - `DIRECT_URL=<neon-direct-url>`
  - `JWT_SECRET=<strong-random-32+-char-secret>`
  - `ORG_TIMEZONE=Asia/Kolkata`
  - `CORS_ORIGIN=https://<your-vercel-domain>.vercel.app`
- **Health Check Path:** `/api/health`

## 3. Frontend SPA (Vercel)
- **Root Directory:** `client`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **API Proxy Rewrite (`client/vercel.json`):**
  Before deploying to Vercel, add the `/api/:path*` rewrite rule **above** the SPA fallback in `client/vercel.json` so the `httpOnly` auth cookie stays same-origin:
  ```json
  {
    "rewrites": [
      {
        "source": "/api/:path*",
        "destination": "https://<your-render-service>.onrender.com/api/:path*"
      },
      {
        "source": "/((?!api/).*)",
        "destination": "/index.html"
      }
    ]
  }
  ```

## 4. Final Submission Checklist
1. Push commits to a public GitHub repository (`git remote add origin <url> && git push -u origin master`).
2. Verify `/api/health` and login with `maya@harbor.org` / `coordinator123` on your live Vercel URL.
3. Fill in the **GitHub repository** and **Live application** URLs in `SUBMISSION.md` and push that final commit.
