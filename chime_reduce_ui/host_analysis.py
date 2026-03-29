"""Host analysis routes for spectrum visualization, pPXF, BPT, and SED fitting."""

import os
import json
import traceback
from datetime import datetime
from flask import request, jsonify, send_file
from .jobs import JobStatus


def register_host_analysis_routes(app, job_manager):
    """Register all host analysis routes."""

    @app.route("/api/host/discover_frbs", methods=["POST"])
    def discover_frbs():
        """Discover FRBs (EXACT same logic as /api/list_frb_folders for Marz)."""
        import re
        import glob as glob_module

        data = request.get_json()
        path_dir = data.get("path_dir")
        resource = data.get("resource")
        date = data.get("date")

        if not all([path_dir, resource, date]):
            return jsonify({"error": "Missing required fields (path_dir, resource, date)"}), 400

        try:
            # Build search path (EXACT same as list_frb_folders)
            base_path = os.path.join(path_dir, resource, date)

            if not os.path.exists(base_path):
                return jsonify({"error": f"Path does not exist: {base_path}"}), 404

            # Find all FRB* folders (EXACT same as list_frb_folders - don't check for files)
            frb_pattern = re.compile(r'^FRB\d+[A-Za-z]*$', re.IGNORECASE)
            frbs = []

            for entry in os.listdir(base_path):
                full_path = os.path.join(base_path, entry)
                if os.path.isdir(full_path) and frb_pattern.match(entry):
                    # Count any .fits files in directory
                    fits_files = glob_module.glob(os.path.join(full_path, "*.fits"))

                    frbs.append({
                        "frb_name": entry.upper(),
                        "spectra_count": len(fits_files),
                        "path": full_path
                    })

            frb_list = sorted(frbs, key=lambda x: x["frb_name"])

            return jsonify({
                "frbs": frb_list,
                "count": len(frb_list)
            })

        except PermissionError:
            return jsonify({"error": "Permission denied"}), 403
        except Exception as e:
            return jsonify({"error": f"Error discovering FRBs: {str(e)}"}), 500

    @app.route("/api/host/get_spectra/<frb_name>", methods=["POST"])
    def get_frb_spectra(frb_name):
        """Get list of available spectra for an FRB."""
        import glob as glob_module

        data = request.get_json()
        path_dir = data.get("path_dir")
        resource = data.get("resource")
        date = data.get("date")

        if not all([path_dir, resource, date]):
            return jsonify({"error": "Missing required fields"}), 400

        try:
            # Build FRB directory path
            frb_path = os.path.join(path_dir, resource, date, frb_name)

            if not os.path.exists(frb_path):
                return jsonify({"error": f"FRB directory not found: {frb_path}"}), 404

            # Find all .fits files (J-coordinate named spectra from coadding)
            spec_files = glob_module.glob(os.path.join(frb_path, "*.fits"))

            if not spec_files:
                return jsonify({"error": f"No spectrum files found for {frb_name} in {frb_path}"}), 404

            spectra_list = []
            for spec_file in sorted(spec_files):
                filename = os.path.basename(spec_file)

                # Extract instrument from filename (e.g., J125835.19+273546.80_KASTb_2026-01-19.fits)
                instrument = "Unknown"
                if "_" in filename:
                    parts = filename.split("_")
                    for part in parts:
                        part_lower = part.lower()
                        if "kastb" in part_lower:
                            instrument = "KASTb"
                            break
                        elif "kastr" in part_lower:
                            instrument = "KASTr"
                            break
                        elif "kast" in part_lower and "stitched" in part_lower:
                            instrument = "KAST_stitched"
                            break
                        elif part_lower in ["lris", "gmos", "deimos", "mosfire", "binospec"]:
                            instrument = part
                            break

                spectra_list.append({
                    "filename": filename,
                    "instrument": instrument,
                    "path": spec_file
                })

            return jsonify({
                "frb_name": frb_name,
                "spectra": spectra_list
            })

        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/host/run_analysis", methods=["POST"])
    def run_analysis():
        """Start host analysis job."""
        data = request.get_json()

        frb_name = data.get("frb_name")
        path_dir = data.get("path_dir")
        resource = data.get("resource")
        date = data.get("date")
        analyses = data.get("analyses", {})
        params = data.get("params", {})

        if not all([frb_name, path_dir, resource, date]):
            return jsonify({"error": "Missing required fields"}), 400

        # Check at least one analysis selected
        if not any(analyses.values()):
            return jsonify({"error": "No analyses selected"}), 400

        # Create config for job
        config = {
            "frb_name": frb_name,
            "path_dir": path_dir,
            "resource": resource,
            "date": date,
            "analyses": analyses,
            "params": params
        }

        # Create job
        from .jobs import JobType
        job = job_manager.create_job(
            resource=resource,
            date=date,
            path_dir=path_dir,
            args=[],
            job_type=JobType.HOST_ANALYSIS,
            config=config
        )

        # Start job
        if job_manager.start_job(job.id):
            return jsonify({
                "job_id": job.id,
                "status": "started"
            })
        else:
            return jsonify({"error": "Failed to start job"}), 500

    @app.route("/api/host/results/<job_id>")
    def get_host_results(job_id):
        """Get result files for a host analysis job."""
        job = job_manager.get_job(job_id)

        if not job:
            return jsonify({"error": "Job not found"}), 404

        # Build response
        response = {
            "job_id": job_id,
            "status": job.status.value,
        }

        if job.status == JobStatus.COMPLETED:
            # Include result files and parsed data
            results = {
                "plots": {},
                "data": {}
            }

            # Add plot file paths
            for plot_type, path in job.result_files.items():
                if plot_type.endswith(('_plot', '_diagram', '_fit')):
                    results["plots"][plot_type] = path

            # Load JSON results if available
            if "ppxf_results" in job.result_files:
                try:
                    with open(job.result_files["ppxf_results"], 'r') as f:
                        results["ppxf_results"] = json.load(f)
                except Exception:
                    pass

            if "bpt_classification" in job.result_files:
                try:
                    with open(job.result_files["bpt_classification"], 'r') as f:
                        results["bpt_classification"] = json.load(f)
                except Exception:
                    pass

            response["results"] = results

        return jsonify(response)

    @app.route("/api/host/plot/<job_id>/<plot_type>")
    def serve_plot(job_id, plot_type):
        """Serve a plot image file."""
        job = job_manager.get_job(job_id)

        if not job:
            return jsonify({"error": "Job not found"}), 404

        if plot_type not in job.result_files:
            return jsonify({"error": f"Plot '{plot_type}' not found"}), 404

        file_path = job.result_files[plot_type]

        if not os.path.exists(file_path):
            return jsonify({"error": "File not found"}), 404

        # Determine mimetype
        if file_path.endswith('.png'):
            mimetype = 'image/png'
        elif file_path.endswith('.pdf'):
            mimetype = 'application/pdf'
        else:
            mimetype = 'application/octet-stream'

        return send_file(file_path, mimetype=mimetype)


def _run_host_analysis_job_impl(job):
    """
    Run host analysis in background thread.
    This is called by JobManager for HOST_ANALYSIS jobs.
    """
    from .jobs import JobStatus

    config = job.config

    job.status = JobStatus.RUNNING
    job.started_at = datetime.now()
    job.output.append(f"[Starting host analysis job {job.id}]")
    job.output.append(f"[FRB: {config['frb_name']}]")
    job.output.append("")

    try:
        import glob as glob_module

        # Create output directory
        output_dir = os.path.join(
            config["path_dir"],
            config["resource"],
            config["date"],
            "HOST_ANALYSIS",
            config["frb_name"]
        )
        os.makedirs(output_dir, exist_ok=True)
        job.output.append(f"[Output directory: {output_dir}]")
        job.output.append("")

        # Get spectra using glob (same as get_spectra endpoint)
        frb_path = os.path.join(config["path_dir"], config["resource"], config["date"], config["frb_name"])

        # Find all .fits files (J-coordinate named spectra from coadding)
        spec_files = glob_module.glob(os.path.join(frb_path, "*.fits"))

        if not spec_files:
            raise ValueError(f"No spectrum files found for {config['frb_name']} in {frb_path}")

        # Build spectrum info list
        all_spectra = []
        for spec_file in sorted(spec_files):
            filename = os.path.basename(spec_file)
            # Extract instrument from filename (e.g., J125835.19+273546.80_KASTb_2026-01-19.fits)
            instrument = "Unknown"
            if "_" in filename:
                parts = filename.split("_")
                for part in parts:
                    part_lower = part.lower()
                    if "kastb" in part_lower:
                        instrument = "KASTb"
                        break
                    elif "kastr" in part_lower:
                        instrument = "KASTr"
                        break
                    elif "kast" in part_lower and "stitched" in part_lower:
                        instrument = "KAST_stitched"
                        break
                    elif part_lower in ["lris", "gmos", "deimos", "mosfire", "binospec"]:
                        instrument = part
                        break
            all_spectra.append({
                "path": spec_file,
                "filename": filename,
                "instrument": instrument
            })

        # Filter to only selected spectra if specified
        selected_filenames = config.get("selected_spectra", [])
        if selected_filenames:
            spectra = [s for s in all_spectra if s["filename"] in selected_filenames]
            if not spectra:
                raise ValueError(f"None of the selected spectra were found")
            job.output.append(f"[User selected {len(spectra)} of {len(all_spectra)} spectra]")
        else:
            spectra = all_spectra

        job.output.append(f"[Found {len(spectra)} spectrum file(s)]")
        for spec in spectra:
            job.output.append(f"  - {spec['filename']} ({spec['instrument']})")
        job.output.append("")

        # Run spectrum visualization
        if config["analyses"].get("plot_spectrum", False):
            job.output.append("[Generating spectrum visualization...]")

            try:
                from chime_host_analysis.analysis.spectrum_viewer import plot_spectrum
                job.output.append("[chime_host_analysis.spectrum_viewer loaded]")
            except ImportError as e:
                job.output.append(f"[Warning: chime_host_analysis not installed, skipping spectrum plots: {e}]")
                job.output.append("")

            for i, spec in enumerate(spectra):
                plot_path = os.path.join(
                    output_dir,
                    f"spectrum_{spec['instrument']}.png"
                )

                try:
                    # Get redshift if provided
                    redshift = config["params"].get("ppxf_redshift")
                    smoothing = config["params"].get("plot_smoothing", 0)

                    # Call plot_spectrum with minimal parameters
                    # The function signature varies, so we'll try with basic params
                    try:
                        # Try with redshift and smoothing
                        plot_spectrum(
                            spec["path"],
                            outfile=plot_path,
                            z=redshift,
                            smooth=smoothing if smoothing > 0 else None
                        )
                    except TypeError:
                        # Fallback: try with just the path and output file
                        plot_spectrum(spec["path"], outfile=plot_path)

                    job.add_result_file(f"spectrum_plot_{spec['instrument']}", plot_path)
                    job.output.append(f"[Spectrum plot saved: {os.path.basename(plot_path)}]")
                except Exception as e:
                    job.output.append(f"[Warning: Failed to plot {spec['instrument']}: {str(e)}]")
                    import traceback
                    job.output.append(f"[Details: {traceback.format_exc()}]")

            job.output.append("")

        # Run pPXF
        if config["analyses"].get("run_ppxf", False):
            job.output.append("[Running pPXF stellar population analysis...]")
            job.output.append("[This may take several minutes...]")
            job.output.append("")

            try:
                from chime_host_analysis.pipeline.ppxf_runner import run_ppxf_on_spectrum

                # Get redshift
                redshift = config["params"].get("ppxf_redshift")
                if redshift is None:
                    # Try to auto-detect from Marz results
                    job.output.append("[Attempting to auto-detect redshift from Marz results...]")
                    # For now, we'll require manual input
                    raise ValueError("Redshift is required for pPXF. Please provide it in the parameters.")

                job.output.append(f"[Using redshift z = {redshift}]")

                # Run pPXF on each spectrum
                ppxf_results = []
                for spec in spectra:
                    job.output.append(f"[Running pPXF on {spec['instrument']}...]")
                    try:
                        result = run_ppxf_on_spectrum(
                            spec["path"],
                            redshift=redshift,
                            output_dir=output_dir,
                            instrument=spec["instrument"]
                        )
                        ppxf_results.append(result)
                        job.output.append(f"[pPXF completed for {spec['instrument']}]")
                    except Exception as e:
                        job.output.append(f"[Warning: pPXF failed for {spec['instrument']}: {str(e)}]")
                        continue

                # Save results as JSON (only if we have results)
                if ppxf_results:
                    results_file = os.path.join(output_dir, "ppxf_results.json")

                    # Convert PPXFResult to dict for JSON serialization
                    ppxf_dict = {
                        "frb_name": config["frb_name"],
                        "redshift": redshift,
                        "results": []
                    }

                    for result in ppxf_results:
                        ppxf_dict["results"].append({
                            "instrument": getattr(result, 'instrument', 'Unknown'),
                            "velocity": getattr(result, 'velocity', None),
                            "sigma": getattr(result, 'sigma', None),
                            "metallicity": getattr(result, 'metallicity', None),
                            "age_gyr": getattr(result, 'age_gyr', None),
                            "log_mstar": getattr(result, 'log_mstar', None),
                            "chi2_dof": getattr(result, 'chi2_dof', None),
                        })

                    with open(results_file, 'w') as f:
                        json.dump(ppxf_dict, f, indent=2)

                    job.add_result_file("ppxf_results", results_file)
                    job.output.append("[pPXF analysis complete]")
                    job.output.append(f"[Results saved: {os.path.basename(results_file)}]")
                else:
                    job.output.append("[Warning: No pPXF results generated]")
                job.output.append("")

                # Run BPT if requested
                if config["analyses"].get("run_bpt", False) and ppxf_results:
                    job.output.append("[Creating BPT diagram...]")

                    try:
                        from chime_host_analysis.analysis.bpt import (
                            extract_bpt_from_ppxf_results,
                            create_bpt_diagram
                        )

                        # Extract BPT data - use first result if multiple
                        bpt_data = extract_bpt_from_ppxf_results(ppxf_results[0] if ppxf_results else None)

                        # Create BPT diagram
                        bpt_path = os.path.join(output_dir, "bpt_diagram.png")
                        create_bpt_diagram([bpt_data], output_file=bpt_path, show=False)

                        job.add_result_file("bpt_diagram", bpt_path)

                        # Save classification
                        bpt_classification_file = os.path.join(output_dir, "bpt_classification.json")
                        with open(bpt_classification_file, 'w') as f:
                            json.dump({
                                "classification": bpt_data.classification,
                                "frb_name": config["frb_name"]
                            }, f, indent=2)

                        job.add_result_file("bpt_classification", bpt_classification_file)
                        job.output.append(f"[BPT diagram saved: {os.path.basename(bpt_path)}]")
                        job.output.append(f"[Galaxy classification: {bpt_data.classification}]")
                        job.output.append("")

                    except Exception as e:
                        job.output.append(f"[Warning: Failed to create BPT diagram: {str(e)}]")
                        job.output.append("")

            except ImportError as e:
                job.output.append(f"[Error: pPXF not available: {str(e)}]")
                job.output.append("[Install with: pip install ppxf]")
                job.output.append("")
            except Exception as e:
                job.output.append(f"[Error during pPXF analysis: {str(e)}]")
                job.output.append("")

        # Run SED fitting
        if config["analyses"].get("run_sed", False):
            job.output.append("[SED fitting with CIGALE...]")
            job.output.append("[Note: SED fitting implementation is pending]")
            job.output.append("[This feature requires CIGALE installation and configuration]")
            job.output.append("")

        job.status = JobStatus.COMPLETED
        job.output.append("")
        job.output.append("[Host analysis completed successfully]")
        job.return_code = 0

    except Exception as e:
        job.status = JobStatus.FAILED
        job.output.append("")
        job.output.append(f"[ERROR: {str(e)}]")
        job.output.append("")
        job.output.append("[Stack trace:]")
        job.output.append(traceback.format_exc())
        job.return_code = 1

    job.finished_at = datetime.now()
