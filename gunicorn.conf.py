# Gunicorn configuration for production deployment.
# Run with: gunicorn -c gunicorn.conf.py app:app
import multiprocessing
import os

bind = f"0.0.0.0:{os.environ.get('PORT', '5000')}"
workers = int(os.environ.get('WEB_CONCURRENCY', max(2, multiprocessing.cpu_count() // 2 + 1)))
worker_class = "sync"
timeout = 60          # AI chat can take a few seconds
graceful_timeout = 30
keepalive = 5
accesslog = "-"
errorlog = "-"
loglevel = os.environ.get("LOG_LEVEL", "info")
proc_name = "titanic-workshop"
