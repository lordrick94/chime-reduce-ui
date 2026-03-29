"""Job management for running reduction pipelines with live output streaming."""

import subprocess
import threading
import uuid
import signal
import os
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional
from enum import Enum


class JobStatus(Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class JobType(Enum):
    REDUCTION = "reduction"
    HOST_ANALYSIS = "host_analysis"


@dataclass
class Job:
    """Represents a reduction or host analysis job."""
    id: str
    resource: str
    date: str
    path_dir: str
    args: list
    status: JobStatus = JobStatus.PENDING
    output: list = field(default_factory=list)
    created_at: datetime = field(default_factory=datetime.now)
    started_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None
    return_code: Optional[int] = None
    process: Optional[subprocess.Popen] = None
    job_type: JobType = JobType.REDUCTION
    config: dict = field(default_factory=dict)
    result_files: dict = field(default_factory=dict)

    def add_result_file(self, file_type: str, file_path: str):
        """Add a result file to the job."""
        self.result_files[file_type] = file_path

    def to_dict(self):
        """Convert job to dictionary for JSON serialization."""
        return {
            "id": self.id,
            "resource": self.resource,
            "date": self.date,
            "path_dir": self.path_dir,
            "args": self.args,
            "status": self.status.value,
            "output_lines": len(self.output),
            "created_at": self.created_at.isoformat(),
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "finished_at": self.finished_at.isoformat() if self.finished_at else None,
            "return_code": self.return_code,
            "job_type": self.job_type.value,
            "result_files": self.result_files,
        }


class JobManager:
    """Manages reduction jobs with thread-safe operations."""

    def __init__(self):
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()

    def create_job(self, resource: str, date: str, path_dir: str, args: list,
                   job_type: JobType = JobType.REDUCTION, config: dict = None) -> Job:
        """Create a new job and add it to the manager."""
        job_id = str(uuid.uuid4())[:8]
        job = Job(
            id=job_id,
            resource=resource,
            date=date,
            path_dir=path_dir,
            args=args,
            job_type=job_type,
            config=config or {},
        )
        with self._lock:
            self._jobs[job_id] = job
        return job

    def get_job(self, job_id: str) -> Optional[Job]:
        """Get a job by ID."""
        with self._lock:
            return self._jobs.get(job_id)

    def list_jobs(self) -> list[dict]:
        """List all jobs as dictionaries."""
        with self._lock:
            return [job.to_dict() for job in self._jobs.values()]

    def start_job(self, job_id: str) -> bool:
        """Start a job in a background thread."""
        job = self.get_job(job_id)
        if not job or job.status != JobStatus.PENDING:
            return False

        thread = threading.Thread(target=self._run_job, args=(job,), daemon=True)
        thread.start()
        return True

    def cancel_job(self, job_id: str) -> bool:
        """Cancel a running job."""
        job = self.get_job(job_id)
        if not job or job.status != JobStatus.RUNNING:
            return False

        if job.process:
            try:
                # Send SIGTERM to process group
                os.killpg(os.getpgid(job.process.pid), signal.SIGTERM)
                job.status = JobStatus.CANCELLED
                job.finished_at = datetime.now()
                job.output.append("\n[Job cancelled by user]")
                return True
            except (ProcessLookupError, OSError):
                pass
        return False

    def _run_job(self, job: Job):
        """Run the job based on its type."""
        if job.job_type == JobType.HOST_ANALYSIS:
            self._run_host_analysis_job(job)
        else:
            self._run_reduction_job(job)

    def _run_reduction_job(self, job: Job):
        """Run the reduction job as a subprocess."""
        # Build command
        cmd = ["chime_ffff_pz_reduce", job.resource, job.date, job.path_dir] + job.args

        job.status = JobStatus.RUNNING
        job.started_at = datetime.now()
        job.output.append(f"[Starting job {job.id}]")
        job.output.append(f"[Command: {' '.join(cmd)}]")
        job.output.append("")

        try:
            # Start subprocess with stdout/stderr combined
            job.process = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
                start_new_session=True,  # Create new process group for cancellation
            )

            # Read output line by line
            for line in iter(job.process.stdout.readline, ""):
                if job.status == JobStatus.CANCELLED:
                    break
                job.output.append(line.rstrip())

            job.process.wait()
            job.return_code = job.process.returncode

            if job.status != JobStatus.CANCELLED:
                if job.return_code == 0:
                    job.status = JobStatus.COMPLETED
                    job.output.append("")
                    job.output.append("[Job completed successfully]")
                else:
                    job.status = JobStatus.FAILED
                    job.output.append("")
                    job.output.append(f"[Job failed with exit code {job.return_code}]")

        except FileNotFoundError:
            job.status = JobStatus.FAILED
            job.output.append("[ERROR: chime_ffff_pz_reduce command not found]")
            job.output.append("[Make sure chime_ffff_pz is installed and in PATH]")
        except Exception as e:
            job.status = JobStatus.FAILED
            job.output.append(f"[ERROR: {str(e)}]")

        job.finished_at = datetime.now()
        job.process = None

    def _run_host_analysis_job(self, job: Job):
        """Run host analysis job (implemented by host_analysis module)."""
        # This will be called by the host_analysis module
        # The actual implementation is in host_analysis._run_host_analysis_job_impl
        from . import host_analysis
        host_analysis._run_host_analysis_job_impl(job)


def get_output_since(job: Job, last_index: int) -> tuple[list[str], int]:
    """Get output lines since the last index."""
    current_len = len(job.output)
    if last_index >= current_len:
        return [], last_index
    return job.output[last_index:], current_len
