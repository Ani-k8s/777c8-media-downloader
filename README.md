# 777c8 Media Downloader

777c8 Media Downloader is a full-stack, browser-based video downloader with a React + Vite frontend, Tailwind CSS styling, PWA install support, and a FastAPI backend powered by `yt-dlp`.

## Project structure

```text
/project-root
  /frontend
  /backend
  README.md
```

## Features

- Single-page SaaS-style UI with 777c8 branding
- Dark neon responsive layout for desktop and mobile
- Platform selection for YouTube, Instagram, Facebook, and Other
- Video metadata fetch with thumbnail, title, and quality selection
- Download flow with loading, success, and error states
- PWA install support through `manifest.json`, a service worker, and `beforeinstallprompt`
- FastAPI API with URL validation, platform validation, and streamed downloads

## Backend setup

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
```

The backend runs on `http://127.0.0.1:8000` by default.

### Backend API

- `POST /fetch`
  - Input: `{"url": "https://...", "platform": "youtube"}`
  - Output: title, thumbnail, detected platform, and available formats
- `POST /download`
  - Input: `{"url": "https://...", "platform": "youtube", "format_id": "18"}`
  - Output: streamed video file response

## Frontend setup

The frontend includes a ready-to-use `.env` file:

```env
VITE_API_URL=http://127.0.0.1:8000
```

Run it with:

```bash
cd frontend
npm install
npm run dev
```

The Vite development server runs on `http://127.0.0.1:5173` by default.

## PWA behavior

- The app ships with `frontend/public/manifest.json`
- The service worker is at `frontend/public/sw.js`
- The install button appears when the browser fires `beforeinstallprompt`
- On iOS Safari, installation is still possible, but Apple does not expose `beforeinstallprompt`; users must use the Share menu and choose `Add to Home Screen`

## Local development notes

- Start the backend before fetching or downloading media from the frontend
- The frontend reads the API base URL from `VITE_API_URL`
- The backend prefers progressive formats so downloads work without requiring `ffmpeg`
- If a source does not expose a browser-friendly progressive format, the available quality list may be limited

## Deployment

### Frontend on Vercel

1. Import the repository into Vercel.
2. Set the project root directory to `frontend`.
3. Use the default install command: `npm install`.
4. Set the build command to `npm run build`.
5. Set the output directory to `dist`.
6. Add the environment variable `VITE_API_URL` and point it to your deployed backend URL.

### Backend on Render

1. Create a new Web Service from the repository.
2. Set the root directory to `backend`.
3. Set the build command to `pip install -r requirements.txt`.
4. Set the start command to:

```bash
uvicorn main:app --host 0.0.0.0 --port $PORT
```

### Backend on Railway

1. Create a new project from the repository.
2. Set the root directory to `backend`.
3. Configure the start command as:

```bash
uvicorn main:app --host 0.0.0.0 --port $PORT
```

4. Railway will install dependencies from `requirements.txt`.

## Browser limitations and platform notes

- Some websites restrict private, age-gated, region-locked, or login-only content, and `yt-dlp` may fail for those URLs
- Some in-app browsers and iOS browsers open the media in a preview tab before letting the user save the file
- Very large downloads still depend on browser memory, storage availability, and network stability
- Platforms can change markup or anti-bot behavior over time, which may temporarily affect extraction until `yt-dlp` updates

## Production checklist

- Update `VITE_API_URL` for the deployed frontend
- Ensure the backend is served over HTTPS in production
- Verify CORS and hosting domain settings if you tighten the default permissive configuration
