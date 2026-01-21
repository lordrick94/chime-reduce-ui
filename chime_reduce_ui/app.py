"""Flask application factory and main entry point."""

import os
from flask import Flask

from .routes import register_routes
from .jobs import JobManager


def create_app(config=None):
    """Create and configure the Flask application."""
    app = Flask(
        __name__,
        static_folder="static",
        template_folder="templates"
    )

    # Default configuration
    app.config.update(
        SECRET_KEY=os.environ.get("SECRET_KEY", "dev-key-change-in-production"),
        DEBUG=os.environ.get("FLASK_DEBUG", "1") == "1",
    )

    # Override with any provided config
    if config:
        app.config.update(config)

    # Initialize job manager as app extension
    app.job_manager = JobManager()

    # Register routes
    register_routes(app)

    return app


def main():
    """CLI entry point for running the web server."""
    import argparse

    parser = argparse.ArgumentParser(description="CHIME FRB Reduce Web UI")
    parser.add_argument("--host", default="0.0.0.0", help="Host to bind to")
    parser.add_argument("--port", type=int, default=5000, help="Port to listen on")
    parser.add_argument("--debug", action="store_true", help="Enable debug mode")
    args = parser.parse_args()

    app = create_app()
    app.run(host=args.host, port=args.port, debug=args.debug)


if __name__ == "__main__":
    main()
