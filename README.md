# CHIME Reduce UI

A Flask-based web interface for the CHIME FRB PypeIt data reduction pipeline (`chime_ffff_pz_reduce`).

## Features

- Web-based GUI for all `chime_ffff_pz_reduce` options
- Live streaming output via Server-Sent Events (SSE)
- Resource auto-discovery from FFFF-PZ database
- Automatic instrument detection
- Job history and output replay
- Full pipeline control: download, reduce, flux, coadd, marz

## Installation

```bash
# Clone the repository
git clone https://github.com/CHIMEFRB/chime-reduce-ui.git
cd chime-reduce-ui

# Install in development mode
pip install -e .

# Or install dependencies directly
pip install flask
```

**Note:** You must have `chime-ffff-pz` installed and configured:

```bash
pip install -e /path/to/chime-ffff-pz
```

## Usage

### Start the web server

```bash
# Default: localhost:5000
chime-reduce-ui

# Custom host/port
chime-reduce-ui --host 0.0.0.0 --port 8080

# Debug mode
chime-reduce-ui --debug
```

### Open in browser

Navigate to `http://localhost:5000`

## Configuration

### Environment Variables

The following environment variables should be set for `chime_ffff_pz`:

```bash
export FFFF_PZ_URL="https://your-ffff-pz-server.com/"
export FFFF_PZ_USER="your_username"
export FFFF_PZ_PASS="your_password"
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Main UI page |
| `/api/resources` | GET | List available resources |
| `/api/instrument/<resource>` | GET | Get instrument for resource |
| `/api/frbs/<resource>` | GET | Get FRBs for resource |
| `/api/run` | POST | Start a reduction job |
| `/api/stream/<job_id>` | GET | SSE stream for job output |
| `/api/status/<job_id>` | GET | Get job status |
| `/api/jobs` | GET | List all jobs |
| `/api/cancel/<job_id>` | POST | Cancel a running job |
| `/api/output/<job_id>` | GET | Get full job output |

## Development

```bash
# Install dev dependencies
pip install -e ".[dev]"

# Run tests
pytest

# Format code
black chime_reduce_ui
ruff check chime_reduce_ui
```

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Flask Web UI                              │
├─────────────────────────────────────────────────────────────────┤
│  Frontend (HTML/JS/CSS)                                         │
│  ├── Resource/Date/Path selection form                          │
│  ├── Pipeline stage toggles (checkboxes)                        │
│  └── Live log viewer (SSE-connected terminal)                   │
├─────────────────────────────────────────────────────────────────┤
│  Backend (Flask)                                                │
│  ├── API routes for job management                              │
│  └── SSE streaming for live output                              │
├─────────────────────────────────────────────────────────────────┤
│  Job Runner (subprocess + threading)                            │
│  ├── Spawns chime_ffff_pz_reduce as subprocess                 │
│  ├── Captures stdout/stderr in real-time                        │
│  └── Thread-safe job state management                           │
└─────────────────────────────────────────────────────────────────┘
```

## License

MIT
