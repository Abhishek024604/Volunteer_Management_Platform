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
  - `CORS_ORIGIN=https://volunteer-management-platform-six.vercel.app`
- **Build note:** Required build packages (`typescript`, `@types/*`, `vite`) are listed under `dependencies` in `server/package.json` and `client/package.json` so Render's `NODE_ENV=production` install includes them during `npm run build`.
- **Health Check Path:** `/api/health`

## 3. Frontend SPA (Vercel)
- **Live URL:** `https://volunteer-management-platform-six.vercel.app/`
- **Root Directory:** `client`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **API Proxy Rewrite (`client/vercel.json`):**
  Configured with the `/api/:path*` rewrite rule **above** the SPA fallback in `client/vercel.json` so the `httpOnly` auth cookie stays same-origin:
  ```json
  {
    "rewrites": [
      {
        "source": "/api/:path*",
        "destination": "https://volunteer-management-platform.onrender.com/api/:path*"
      },
      {
        "source": "/((?!api/).*)",
        "destination": "/index.html"
      }
    ]
  }
  ```

## 4. Verification & Submission Checklist
1. Push commits to `https://github.com/Abhishek024604/Volunteer_Management_Platform` (`git push -u origin main`).
2. Verify `/api/health` (`{"status":"ok","timezone":"Asia/Kolkata"}`) and login with `maya@harbor.org` / `coordinator123` on `https://volunteer-management-platform-six.vercel.app/`.
3. Keep demo credentials and live links synchronized in `SUBMISSION.md`.
