# Three-Model Object Detection Website (`phone`, `mouse`, `charger`)

A Node.js computer vision web application powered by **ONNX Runtime Web (WASM)** and **Supabase (Auth & PostgreSQL)**, deployed on **Vercel**.

Live deployment: https://ml-midterms-finals-3-object-detecto.vercel.app/

## Active Models

| Model | Class | ONNX File | Input Size | Architecture |
| --- | --- | --- | --- | --- |
| M1 (`phone_1cls`) | `phone` | `/models/phone.onnx` | 320×320 | YOLOv8n (`nc=1`, Ultralytics 8.3.203) |
| M2 (`mouse_1cls`) | `mouse` | `/models/mouse.onnx` | 320×320 | YOLOv8n (`nc=1`, Ultralytics 8.3.203) |
| M3 (`charger_1cls`) | `charger` | `/models/charger.onnx` | 320×320 | YOLOv8n (`nc=1`, Ultralytics 8.3.203) |

> **Note:** `public/models/indoor.onnx` is retained strictly as an excluded, non-scored reference asset and is not listed in `models.json` or the detector UI.

## Key Features

- Single-image upload (JPG, PNG, WebP), multi-image batch detection, and live WebRTC camera detection
- Adjustable confidence threshold (5%–95%), live object counting, inference latency display (ms), and "No object detected" banner
- Annotated canvas export (`Download Annotated PNG`), plus History search/filtering and JSON, CSV, and printable HTML report exports
- Supabase Authentication (with local-only Guest mode), detection persistence, user-scoped/admin analytics, incorrect-detection feedback linked to detection records, and server-side admin role enforcement (`PATCH /api/users` returns `403` for non-admins)
- Model Information & 15-Epoch Validation Performance Dashboard

## Folder Layout

```text
.
├── api/                     # Vercel serverless API routes
│   ├── analytics.js         # Authenticated detection analytics (user-scoped; admin sees all)
│   ├── config.js            # Public Supabase URL & publishable key endpoint
│   ├── detections.js        # Authenticated GET/POST detection records
│   ├── feedback.js          # Authenticated GET/POST incorrect-detection feedback
│   ├── health.js            # Database health check
│   ├── models.js            # Serves active model definitions from models.json
│   └── users.js             # Authenticated user profiles & admin-only role/status updates
├── lib/
│   └── supabaseServer.js    # Server-side Supabase client helper
├── public/                  # Static frontend served by Vercel / local.cjs
│   ├── examples/            # Drop phone.jpg, mouse.jpg, charger.jpg here for sample buttons
│   ├── models/              # ONNX weights (phone.onnx, mouse.onnx, charger.onnx; indoor.onnx excluded)
│   ├── vendor/              # ONNX Runtime Web WASM assets & licenses
│   ├── apiClient.js         # Browser Supabase & API client (attaches Bearer tokens)
│   ├── app.js               # Detector, batch, camera, canvas rendering & PNG download
│   ├── credits.html         # Dataset & third-party software attributions
│   ├── detector.js          # Client-side ONNX Runtime Web inference (WASM, numThreads=1)
│   ├── index.html           # Main application page
│   ├── samples.json         # Sample image button manifest
│   ├── style.css            # Application stylesheet
│   └── ui-bridge.js         # Auth gate, navigation tabs, Dashboard, History, Analytics, Models, Users
├── .env.example             # Environment variable template (placeholders only)
├── .gitignore               # Ignored local/secret/build files
├── local.cjs                # Minimal local static + /api/models server
├── models.json              # Active model registry (phone, mouse, charger)
├── package.json             # Node.js manifest & dependencies
├── schema.sql               # Supabase PostgreSQL schema & Row-Level Security policies
└── vercel.json              # Vercel static/serverless configuration
```

## Sample Photos

Place three sample images in `public/examples/` so the sample buttons work out of the box:

- `public/examples/phone.jpg`
- `public/examples/mouse.jpg`
- `public/examples/charger.jpg`

## Local Setup & Running

### Prerequisites

- Node.js 24.x (or compatible LTS)
- A Supabase project initialized with `schema.sql`

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in your Supabase credentials (never commit `.env.local`):

```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

### 3. Run locally

- **Full-stack local testing (recommended — Auth, History, Analytics, Feedback, Users):**
  ```bash
  npx vercel dev
  ```
  `vercel dev` runs both the `public/` frontend and all serverless routes in `api/` using `.env.local`.

- **Quick static & ONNX-only preview (no Supabase API routes):**
  ```bash
  node local.cjs
  ```
  Opens at `http://localhost:3000`. Note: `local.cjs` only serves `public/` and `/api/models`; Supabase login, history, analytics, and feedback require `vercel dev` or Vercel deployment.

## Deploying to Vercel

1. Push the repository to GitHub (branch `main`).
2. Import the repository in the Vercel dashboard with the root directory set to the folder containing `package.json`, `vercel.json`, `api/`, and `public/`.
3. Add the following **Environment Variables** in Vercel Project Settings:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(server-only)*
4. Deploy. Vercel serves `public/` statically (including `/models/*.onnx`) and deploys `api/*.js` as serverless functions.
5. Verify `/api/health` returns `{"ok":true,"database":"connected"}` and `/api/config` returns your public Supabase URL and publishable key.
