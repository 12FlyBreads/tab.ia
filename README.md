# Tab IA

Turn an audio clip into guitar tablature you can listen to and view in your browser. Upload a file or choose a YouTube track, select the section you want, and follow the processing progress.

> This project is under development. Automatically generated tablature may contain errors, especially in recordings with multiple instruments, distortion, or a guitar that is difficult to distinguish in the mix.

## What you can do

- Upload `.mp3` and `.wav` files up to 50 MB.
- Search YouTube or paste a link, preview the audio, and select a section.
- Trim the audio before starting the analysis.
- Adjust Guitab note extraction settings in the interface.
- Follow job progress and view the generated tablature alongside an instrumental preview.

## How it works

```text
Browser → Next.js → FastAPI → audio preparation and separation
                               → Guitab transcription → AlphaTex tablature
Browser ← status and result ←──┘
```

1. The interface sends the file or YouTube source to the Next.js routes.
2. Next.js forwards the request to the Python API.
3. The worker prepares and trims the audio. Demucs (`htdemucs_6s`) attempts to isolate the guitar.
4. Guitab processes the stem in chunks, estimating notes, strings, and frets; the result is formatted as AlphaTex.
5. The interface polls the job status and displays the tablature and an instrumental audio preview.

Separation is imperfect, and the guitar stem may contain other instruments. Accuracy also depends on the recording and selected parameters. The first run downloads the required models, so it may take longer and requires an internet connection.

## Requirements

- Node.js 20 or later and npm.
- Python 3.11 or later.
- FFmpeg installed and available on `PATH`.
- An internet connection on the first run to download the models. YouTube features also require internet access.

On Windows, you can install FFmpeg with:

```powershell
winget install --id Gyan.FFmpeg.Shared --exact
```

Open a new terminal and verify the installation with `ffmpeg -version`.

## Run locally

Clone or download the repository and open two terminals in the project root.

### 1. Start the interface

```bash
npm install
npm run dev
```

The interface will be available at [http://localhost:3000](http://localhost:3000).

### 2. Set up and start the Python API

**Windows (PowerShell):**

```powershell
py -3.11 -m venv .venv-guitab
.\.venv-guitab\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m uvicorn api:app --app-dir worker --host 127.0.0.1 --port 8000 --reload
```

**macOS / Linux:**

```bash
python3.11 -m venv .venv-guitab
source .venv-guitab/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m uvicorn api:app --app-dir worker --host 127.0.0.1 --port 8000 --reload
```

Keep both processes running while using the app. Upload an MP3/WAV file or choose a YouTube track on the page. By default, Next.js connects to the API at `http://127.0.0.1:8000`.

### Optional configuration

To use a different Python API address, create `.env.local` in the project root:

```env
PYTHON_API_URL=http://127.0.0.1:8000
```

The same address can be set as an environment variable for the worker. `API_HOST` and `API_PORT` configure the listening address; the commands above start Uvicorn on `127.0.0.1:8000` by default. `INFERENCE_WORKERS` controls distributed inference parallelism and defaults to `2`.

## API and processing

The FastAPI service accepts jobs, exposes their status, and serves audio previews. Its main endpoints are:

| Method | Route | Description |
| --- | --- | --- |
| `POST` | `/jobs` | Create a job from an upload or YouTube source |
| `GET` | `/jobs/{id}` | Check job status and result |
| `GET` | `/jobs/{id}/instrumental` | Retrieve instrumental audio, with `Range` support |
| `DELETE` | `/jobs/{id}` | Discard a job and its artifacts |
| `GET` | `/youtube/search?q=...` | Search for videos |
| `POST` | `/youtube/previews` | Prepare a YouTube preview |

Jobs run in the background, but their state is stored in memory. This local setup is designed for a single Uvicorn process: restarting the API clears jobs and temporary files. Jobs expire after one hour. There is no database, authentication, Redis, or persistent queue.

YouTube accepts links or search terms; a search selects the first result. Downloads are limited to videos shorter than 20 minutes and smaller than 50 MB. Availability may depend on changes to YouTube and `yt-dlp`.

## Project structure

```text
app/                         React/Next.js interface and proxy routes
  api/                       Job and YouTube integration routes
  components/                Upload, player, settings, and tablature viewer
  hooks/                     Job state, polling, and audio preview
worker/                      Python/FastAPI service
  api/                       HTTP endpoints
  core/                      Configuration, in-memory job state, and logging
  pipeline/                  Orchestration and processing stages
    distributed/             Chunked Guitab inference
    steps/                   Trimming, Demucs, transcription, and AlphaTex
  utils/                     FFmpeg, file handling, and YouTube integration
public/                      Static interface assets
requirements.txt              Python dependencies
package.json                 JavaScript scripts and dependencies
```

## Development and logs

`npm run dev` starts the Next.js development server. To create a production build of the interface, run `npm run build`; serve it with `npm run start`.

The worker writes events and errors to `log/application.txt`. Each startup replaces the previous session's log. The log folder and files are ignored by Git. Intermediate files are stored in `temp/` and removed as jobs finish, are discarded, or expire.

## Models and licensing

The pipeline uses Demucs for audio separation and the Guitab library/E25 checkpoint to estimate notes and fretboard positions. The Guitab weights are licensed under **CC BY-NC-SA 4.0**, which restricts commercial use. Review the licenses and terms of the upstream projects before redistributing or using the models.
