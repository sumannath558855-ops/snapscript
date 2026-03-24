# SnapScript

SnapScript is a beginner-friendly OCR web app that lets users upload or capture documents, extract text, edit it side-by-side with the original preview, approximate the original font style, and export after a short rewarded-ad flow.

## Features

- Upload JPG, PNG, and PDF files
- Camera capture for mobile-friendly scanning
- OCR with Tesseract.js
- Printed text support with best-effort handwritten detection
- Editable split-screen workspace
- Approximate font suggestions with Google Fonts API fallback
- Preserve basic font size, line spacing, and alignment controls
- Export to PDF, DOCX, and TXT after a simulated rewarded ad
- Copy text, undo/redo, local session restore, theme toggle, and responsive layout

## Project Structure

```text
snapscript/
├── backend/
│   ├── server.js
│   └── utils/
│       └── fontMatcher.js
├── frontend/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── package.json
└── README.md
```

## Run Locally

1. Install dependencies:

```bash
npm install
```

2. Start the app:

```bash
npm start
```

3. Open [http://localhost:3000](http://localhost:3000)

## Deploy For Free

### Option 1: Render

This repo includes [render.yaml](/Users/sumannath/Documents/snapscript/render.yaml), so Render can detect the setup automatically.

1. Push this project to GitHub
2. Create a new Web Service on Render
3. Connect the GitHub repo
4. Render will use:
   - Build command: `npm install`
   - Start command: `npm start`
5. After deploy, open the public HTTPS URL from Render

### GitHub Push

If Git is available on your machine, run:

```bash
git init
git add .
git commit -m "Prepare SnapScript for deployment"
git branch -M main
git remote add origin YOUR_GITHUB_REPO_URL
git push -u origin main
```

## Install As An App

Once deployed on HTTPS, SnapScript works as a PWA.

- Android Chrome: open the site and tap `Install app` or `Add to Home screen`
- Desktop Chrome/Edge: open the site and use the install prompt in the browser
- iPhone Safari: use `Share` > `Add to Home Screen`

## Replit Setup

- Import the project into Replit
- Run `npm install`
- Set the run command to `npm start`
- Optional: add `GOOGLE_FONTS_API_KEY` in Secrets to use live Google Fonts API suggestions

## Notes

- OCR accuracy depends on file quality, especially for handwriting
- PDF preview is supported in-browser, but OCR is still single-file best effort
- Exports are unlocked only after the simulated rewarded ad completes
- For Play Store later, deploy the app first, then package the hosted PWA with an Android wrapper such as Trusted Web Activity
