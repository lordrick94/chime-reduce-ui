"""Flask routes for the web UI."""

import json
import time
import os
from flask import render_template, request, jsonify, Response, current_app

from .jobs import JobStatus, get_output_since


def register_routes(app):
    """Register all routes on the Flask app."""

    @app.route("/")
    def index():
        """Serve the main UI page."""
        return render_template("index.html")

    @app.route("/api/resources")
    def list_resources():
        """List available resources from FFFF-PZ API."""
        try:
            from chime_ffff_pz.utils import ffff_pz_utils

            fu_resource_url = os.getenv("FFFF_PZ_URL") + "api/frbresources/"
            fu_rsrc_res = ffff_pz_utils.get_data(fu_resource_url)["results"]
            resource_list = [item["name"] for item in fu_rsrc_res]

            return jsonify({"resources": resource_list})
        except ImportError:
            return jsonify({
                "error": "chime_ffff_pz not installed",
                "resources": []
            }), 500
        except Exception as e:
            return jsonify({
                "error": str(e),
                "resources": []
            }), 500

    @app.route("/api/instrument/<resource>")
    def get_instrument(resource):
        """Get the instrument for a given resource."""
        try:
            from chime_ffff_pz.utils import ffff_pz_utils
            instrument = ffff_pz_utils.grab_resource_instrument(resource)
            return jsonify({"instrument": instrument})
        except ImportError:
            return jsonify({"error": "chime_ffff_pz not installed"}), 500
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/frbs/<resource>")
    def get_frbs(resource):
        """Get FRBs associated with a resource."""
        try:
            from chime_ffff_pz.utils import ffff_pz_utils
            frbs_df = ffff_pz_utils.grab_resource_frbs(resource)
            if frbs_df is not None and not frbs_df.empty:
                frbs = frbs_df.to_dict(orient="records")
            else:
                frbs = []
            return jsonify({"frbs": frbs})
        except ImportError:
            return jsonify({"error": "chime_ffff_pz not installed", "frbs": []}), 500
        except Exception as e:
            return jsonify({"error": str(e), "frbs": []}), 500

    @app.route("/api/run", methods=["POST"])
    def run_reduction():
        """Start a new reduction job."""
        data = request.get_json()

        # Required fields
        resource = data.get("resource")
        date = data.get("date")
        path_dir = data.get("path_dir")

        if not all([resource, date, path_dir]):
            return jsonify({"error": "Missing required fields: resource, date, path_dir"}), 400

        # Build args from flags
        args = []

        # Pipeline stages
        if data.get("download"):
            args.append("--download")
            if data.get("progids"):
                args.extend(["--progids", data["progids"]])
            if data.get("cookie_file"):
                args.extend(["--cookie_file", data["cookie_file"]])

        if data.get("build_pypeit_files"):
            args.append("--build_pypeit_files")

        if data.get("run_pypeit"):
            args.append("--run_pypeit")

        if data.get("create_sens_func"):
            args.append("--create_sens_func")

        if data.get("fluxing"):
            args.append("--fluxing")

        if data.get("coadding"):
            args.append("--coadding")
            if data.get("spat_offset"):
                args.extend(["--spat-offset", str(data["spat_offset"])])
            if data.get("multiple_dates"):
                args.append("--multiple_dates")
            if data.get("coadd_single_frb"):
                args.extend(["--coadd_single_frb", data["coadd_single_frb"]])
            if data.get("coadd_spats"):
                args.extend(["--coadd_spats", data["coadd_spats"]])
            if data.get("coadd_camera"):
                args.extend(["--camera", data["coadd_camera"]])
            if data.get("ignore_secondary"):
                args.append("--ignore_secondary")
            if data.get("use_boxcar"):
                args.append("--use_boxcar")

        if data.get("no_telluric"):
            args.append("--no_telluric")

        # Quick modes
        if data.get("full_reduction_w_sens"):
            args.append("--full_reduction_w_sens")
        elif data.get("full_reduction_wout_sens"):
            args.append("--full_reduction_wout_sens")

        # Upload options
        if data.get("upload_all"):
            args.append("--upload_all")
        else:
            if data.get("upload_raw"):
                args.append("--upload_raw")
            if data.get("upload_reduced"):
                args.append("--upload_reduced")
            if data.get("upload_science"):
                args.append("--upload_science")

        # Marz
        if data.get("marz"):
            args.append("--marz")
            if data.get("plot_next_best"):
                args.append("--plot_next_best")
            if data.get("single_FRB"):
                args.extend(["--single_FRB", data["single_FRB"]])
            if data.get("error_pixels_wav"):
                args.extend(["--error_pixels_wav"] + [str(w) for w in data["error_pixels_wav"]])

        # Other options
        if data.get("outsider"):
            args.append("--outsider")

        if data.get("no_qa"):
            args.append("--no_qa")

        # Create and start job
        job_manager = current_app.job_manager
        job = job_manager.create_job(resource, date, path_dir, args)
        job_manager.start_job(job.id)

        return jsonify({"job_id": job.id, "status": "started"})

    @app.route("/api/stream/<job_id>")
    def stream_output(job_id):
        """Server-Sent Events endpoint for live job output."""
        job_manager = current_app.job_manager
        job = job_manager.get_job(job_id)

        if not job:
            return jsonify({"error": "Job not found"}), 404

        def generate():
            last_idx = 0
            while True:
                lines, last_idx = get_output_since(job, last_idx)

                for line in lines:
                    yield f"data: {json.dumps({'type': 'output', 'line': line})}\n\n"

                # Check if job is done
                if job.status not in (JobStatus.PENDING, JobStatus.RUNNING):
                    yield f"data: {json.dumps({'type': 'status', 'status': job.status.value})}\n\n"
                    break

                time.sleep(0.1)

        return Response(
            generate(),
            mimetype="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",  # Disable nginx buffering
            }
        )

    @app.route("/api/status/<job_id>")
    def job_status(job_id):
        """Get the current status of a job."""
        job_manager = current_app.job_manager
        job = job_manager.get_job(job_id)

        if not job:
            return jsonify({"error": "Job not found"}), 404

        return jsonify(job.to_dict())

    @app.route("/api/jobs")
    def list_jobs():
        """List all jobs."""
        job_manager = current_app.job_manager
        return jsonify({"jobs": job_manager.list_jobs()})

    @app.route("/api/cancel/<job_id>", methods=["POST"])
    def cancel_job(job_id):
        """Cancel a running job."""
        job_manager = current_app.job_manager

        if job_manager.cancel_job(job_id):
            return jsonify({"status": "cancelled"})
        else:
            return jsonify({"error": "Cannot cancel job (not running or not found)"}), 400

    @app.route("/api/output/<job_id>")
    def get_output(job_id):
        """Get all output for a job."""
        job_manager = current_app.job_manager
        job = job_manager.get_job(job_id)

        if not job:
            return jsonify({"error": "Job not found"}), 404

        return jsonify({
            "output": job.output,
            "status": job.status.value
        })

    @app.route("/api/visualize", methods=["POST"])
    def run_visualization():
        """Run a visualization command (pypeit_show_2dspec, pypeit_show_1dspec, lt_xspec)."""
        import re

        data = request.get_json()
        command = data.get("command")
        file_path = data.get("file_path")

        if not command or not file_path:
            return jsonify({"error": "Missing command or file_path"}), 400

        if not os.path.exists(file_path):
            return jsonify({"error": f"File not found: {file_path}"}), 404

        # Check if this is a coadded spectrum (in FRB folder, not in REDUX)
        # Coadded spectra are at {path}/{resource}/{date}/FRB*/
        is_coadded = bool(re.search(r'/FRB\d+[A-Za-z]*/[^/]+$', file_path) and '/REDUX/' not in file_path)

        # Build the command based on type
        if command == "show_2dspec":
            pypeit_cmd = f"pypeit_show_2dspec {file_path}"
        elif command == "show_1dspec":
            if is_coadded:
                # Use lt_xspec for coadded spectra
                pypeit_cmd = f"lt_xspec {file_path}"
            else:
                pypeit_cmd = f"pypeit_show_1dspec {file_path}"
        elif command == "list_slits":
            pypeit_cmd = f"pypeit_show_1dspec {file_path} --list"
        else:
            return jsonify({"error": f"Unknown command: {command}"}), 400

        # Wrap in conda activate to ensure correct environment
        conda_env = os.getenv("CONDA_DEFAULT_ENV", "frb_env")
        shell_cmd = f"source ~/miniconda3/etc/profile.d/conda.sh && conda activate {conda_env} && {pypeit_cmd}"

        try:
            import subprocess
            # For list_slits, capture output; for show commands, run in background
            if command == "list_slits":
                result = subprocess.run(
                    shell_cmd,
                    shell=True,
                    capture_output=True,
                    text=True,
                    timeout=30,
                    executable="/bin/bash"
                )
                return jsonify({
                    "output": result.stdout + result.stderr,
                    "return_code": result.returncode
                })
            else:
                # Run visualization in background (opens GINGA window)
                subprocess.Popen(
                    shell_cmd,
                    shell=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    executable="/bin/bash"
                )
                return jsonify({"status": "launched", "command": pypeit_cmd})
        except subprocess.TimeoutExpired:
            return jsonify({"error": "Command timed out"}), 500
        except FileNotFoundError:
            return jsonify({"error": f"Command not found: {pypeit_cmd.split()[0]}"}), 500
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/list_frbs_from_files", methods=["POST"])
    def list_frbs_from_files():
        """List FRBs found in science spec1d files."""
        import glob as glob_module
        import re

        data = request.get_json()
        path_dir = data.get("path_dir")
        resource = data.get("resource")
        date = data.get("date")

        if not all([path_dir, resource, date]):
            return jsonify({"error": "Missing required fields", "frbs": []}), 400

        redux_path = os.path.join(path_dir, resource, date, "REDUX")

        if not os.path.exists(redux_path):
            return jsonify({"frbs": [], "has_science_files": False})

        # Find all spec1d files
        spec1d_pattern = os.path.join(redux_path, "*", "*", "Science", "spec1d_*.fits")
        spec1d_files = glob_module.glob(spec1d_pattern)

        if not spec1d_files:
            return jsonify({"frbs": [], "has_science_files": False})

        # Extract unique FRB names from filenames
        frb_pattern = re.compile(r'(FRB\d+[A-Za-z]*)', re.IGNORECASE)
        frbs = set()
        for f in spec1d_files:
            filename = os.path.basename(f)
            match = frb_pattern.search(filename)
            if match:
                frbs.add(match.group(1).upper())

        # Filter out standard stars (they don't have FRB in the name)
        frb_list = sorted(list(frbs))

        return jsonify({"frbs": frb_list, "has_science_files": True})

    @app.route("/api/list_frb_folders", methods=["POST"])
    def list_frb_folders():
        """List FRB folders created after coadding (at same level as RAW/REDUX)."""
        import re

        data = request.get_json()
        path_dir = data.get("path_dir")
        resource = data.get("resource")
        date = data.get("date")

        if not all([path_dir, resource, date]):
            return jsonify({"error": "Missing required fields", "frbs": []}), 400

        base_path = os.path.join(path_dir, resource, date)

        if not os.path.exists(base_path):
            return jsonify({"frbs": [], "has_frb_folders": False})

        # Find all FRB* folders at the same level as RAW/REDUX
        frb_pattern = re.compile(r'^FRB\d+[A-Za-z]*$', re.IGNORECASE)
        frbs = []

        try:
            for entry in os.listdir(base_path):
                full_path = os.path.join(base_path, entry)
                if os.path.isdir(full_path) and frb_pattern.match(entry):
                    frbs.append(entry.upper())
        except PermissionError:
            return jsonify({"error": "Permission denied", "frbs": []}), 403

        frb_list = sorted(list(set(frbs)))

        return jsonify({"frbs": frb_list, "has_frb_folders": len(frb_list) > 0})

    @app.route("/api/lookup_spats", methods=["POST"])
    def lookup_spats():
        """Find and list available SPATs from spec1d files in the Science directory."""
        import subprocess
        import glob as glob_module

        data = request.get_json()
        path_dir = data.get("path_dir")
        resource = data.get("resource")
        date = data.get("date")
        frb_filter = data.get("frb_filter", "").strip()  # Optional FRB name filter

        if not all([path_dir, resource, date]):
            return jsonify({"error": "Missing required fields: path_dir, resource, date"}), 400

        # Build the path to the Science directories
        redux_path = os.path.join(path_dir, resource, date, "REDUX")

        if not os.path.exists(redux_path):
            return jsonify({"error": f"REDUX directory not found: {redux_path}", "spats": []}), 404

        # Find all spec1d files in Science directories
        spec1d_pattern = os.path.join(redux_path, "*", "*", "Science", "spec1d_*.fits")
        spec1d_files = glob_module.glob(spec1d_pattern)

        # Filter by FRB name if specified (case-insensitive)
        if frb_filter:
            frb_filter_lower = frb_filter.lower()
            spec1d_files = [f for f in spec1d_files if frb_filter_lower in os.path.basename(f).lower()]

        if not spec1d_files:
            msg = f"No spec1d files found" + (f" matching '{frb_filter}'" if frb_filter else "")
            return jsonify({"error": msg, "spats": []}), 404

        results = []
        conda_env = os.getenv("CONDA_DEFAULT_ENV", "frb_env")

        for spec1d_file in spec1d_files:
            # Extract camera/target info from path
            rel_path = os.path.relpath(spec1d_file, redux_path)
            filename = os.path.basename(spec1d_file)

            # Extract camera from path (e.g., shane_kast_blue from shane_kast_blue/shane_kast_blue_A/Science/...)
            path_parts = rel_path.split(os.sep)
            camera = path_parts[0] if path_parts else "unknown"

            # Extract target name from filename (e.g., FRB20190117E from spec1d_b1013-FRB20190117E_KASTb_...)
            target = "unknown"
            if "-" in filename:
                parts = filename.split("-")
                if len(parts) >= 2:
                    target_part = parts[1].split("_")[0]
                    target = target_part

            # Run pypeit_show_1dspec --list to get SPATs
            shell_cmd = f"source ~/miniconda3/etc/profile.d/conda.sh && conda activate {conda_env} && pypeit_show_1dspec '{spec1d_file}' --list"

            try:
                result = subprocess.run(
                    shell_cmd,
                    shell=True,
                    capture_output=True,
                    text=True,
                    timeout=10,
                    executable="/bin/bash"
                )

                # Parse the output to extract SPAT info
                spats = []
                for line in result.stdout.split('\n'):
                    if 'SPAT' in line and '=' in line:
                        # Format: EXT0000001 = SPAT0217-SLIT0202-DET01
                        parts = line.split('=')
                        if len(parts) == 2:
                            spat_info = parts[1].strip()
                            # Extract just the SPAT number
                            if spat_info.startswith('SPAT'):
                                spat_num = spat_info.split('-')[0].replace('SPAT', '')
                                spats.append({
                                    "spat_id": spat_num,
                                    "full_name": spat_info
                                })

                results.append({
                    "file": filename,
                    "path": rel_path,
                    "camera": camera,
                    "target": target,
                    "spats": spats
                })
            except subprocess.TimeoutExpired:
                results.append({
                    "file": filename,
                    "path": rel_path,
                    "camera": camera,
                    "target": target,
                    "error": "Timeout reading file"
                })
            except Exception as e:
                results.append({
                    "file": filename,
                    "path": rel_path,
                    "camera": camera,
                    "target": target,
                    "error": str(e)
                })

        return jsonify({"results": results})

    @app.route("/api/browse_files")
    def browse_files():
        """Browse files and directories (for selecting spec files)."""
        path = request.args.get("path", os.path.expanduser("~"))
        path = os.path.expanduser(path)

        if not os.path.exists(path):
            return jsonify({"error": "Path does not exist", "path": path}), 404

        if os.path.isfile(path):
            # Return the file info and parent directory contents
            parent = os.path.dirname(path)
            return jsonify({
                "current_path": parent,
                "selected_file": path,
                "entries": _list_dir_with_files(parent)
            })

        try:
            return jsonify({
                "current_path": path,
                "selected_file": None,
                "entries": _list_dir_with_files(path)
            })
        except PermissionError:
            return jsonify({"error": "Permission denied", "path": path}), 403

    def _list_dir_with_files(path):
        """List directory contents including files (for spec file browser)."""
        entries = []
        parent = os.path.dirname(path)
        if parent != path:
            entries.append({"name": "..", "path": parent, "is_dir": True})

        for entry in sorted(os.listdir(path)):
            if entry.startswith("."):
                continue
            full_path = os.path.join(path, entry)
            try:
                is_dir = os.path.isdir(full_path)
                # Show directories and FITS files
                if is_dir or entry.endswith(".fits"):
                    entries.append({
                        "name": entry,
                        "path": full_path,
                        "is_dir": is_dir
                    })
            except PermissionError:
                continue
        return entries

    @app.route("/api/list_dates", methods=["POST"])
    def list_dates():
        """List available date folders for a resource under the data path."""
        import re

        data = request.get_json()
        path_dir = data.get("path_dir")
        resource = data.get("resource")

        if not path_dir or not resource:
            return jsonify({"error": "Missing path_dir or resource", "dates": []})

        resource_path = os.path.join(os.path.expanduser(path_dir), resource)

        if not os.path.exists(resource_path):
            return jsonify({"dates": [], "exists": False})

        # Look for date-like folders (YYYY-MM-DD format)
        date_pattern = re.compile(r'^\d{4}-\d{2}-\d{2}$')
        dates = []

        try:
            for entry in os.listdir(resource_path):
                full_path = os.path.join(resource_path, entry)
                if os.path.isdir(full_path) and date_pattern.match(entry):
                    dates.append(entry)
        except PermissionError:
            return jsonify({"error": "Permission denied", "dates": []}), 403

        # Sort dates in reverse order (most recent first)
        dates.sort(reverse=True)

        return jsonify({"dates": dates, "exists": True})

    @app.route("/api/browse")
    def browse_directory():
        """Browse directories on the server."""
        path = request.args.get("path", os.path.expanduser("~"))

        # Expand ~ to home directory
        path = os.path.expanduser(path)

        if not os.path.exists(path):
            return jsonify({"error": "Path does not exist", "path": path}), 404

        if not os.path.isdir(path):
            # If it's a file, return the parent directory
            path = os.path.dirname(path)

        try:
            entries = []
            # Add parent directory option
            parent = os.path.dirname(path)
            if parent != path:  # Not at root
                entries.append({
                    "name": "..",
                    "path": parent,
                    "is_dir": True
                })

            # List directory contents
            for entry in sorted(os.listdir(path)):
                # Skip hidden files
                if entry.startswith("."):
                    continue
                full_path = os.path.join(path, entry)
                try:
                    is_dir = os.path.isdir(full_path)
                    # Only show directories for path selection
                    if is_dir:
                        entries.append({
                            "name": entry,
                            "path": full_path,
                            "is_dir": True
                        })
                except PermissionError:
                    continue

            return jsonify({
                "current_path": path,
                "entries": entries
            })
        except PermissionError:
            return jsonify({"error": "Permission denied", "path": path}), 403

    # Register host analysis routes
    from .host_analysis import register_host_analysis_routes
    register_host_analysis_routes(app, app.job_manager)
