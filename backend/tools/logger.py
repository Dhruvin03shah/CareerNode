import datetime
import sys

# On Windows the console often defaults to cp1252, which cannot encode the
# emoji used below and would crash every logged request. Force UTF-8 (with
# a safe fallback) so logging never brings down a request.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

# ANSI Color codes
class Colors:
    HEADER = '\033[95m'
    OKBLUE = '\033[94m'
    OKCYAN = '\033[96m'
    OKGREEN = '\033[92m'
    WARNING = '\033[93m'
    FAIL = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'
    UNDERLINE = '\033[4m'

def _get_timestamp():
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

def _safe_print(text: str, **kwargs):
    """Print that never raises on un-encodable characters (e.g. emoji on cp1252)."""
    try:
        print(text, **kwargs)
    except UnicodeEncodeError:
        enc = (getattr(sys.stdout, "encoding", None) or "ascii")
        print(text.encode(enc, errors="replace").decode(enc, errors="replace"), **kwargs)

def log_agent(agent_name: str, message: str = "Executing..."):
    _safe_print(f"{Colors.OKCYAN}[{_get_timestamp()}] 🤖 [AGENT: {agent_name}] {message}{Colors.ENDC}", flush=True)

def log_api(api_name: str, details: str):
    _safe_print(f"{Colors.OKGREEN}[{_get_timestamp()}] 🌐 [API CALL: {api_name}] {details}{Colors.ENDC}", flush=True)

def log_info(module: str, message: str):
    _safe_print(f"{Colors.OKBLUE}[{_get_timestamp()}] ℹ️  [{module}] {message}{Colors.ENDC}", flush=True)

def log_warn(module: str, message: str):
    _safe_print(f"{Colors.WARNING}[{_get_timestamp()}] ⚠️  [{module}] {message}{Colors.ENDC}", flush=True)

def log_error(module: str, error: str):
    _safe_print(f"{Colors.FAIL}[{_get_timestamp()}] ❌ [{module}] ERROR: {error}{Colors.ENDC}", file=sys.stderr, flush=True)


def log_event(event, **fields):
    """Machine-readable operational events without prompts, credentials or provider bodies."""
    import json
    _safe_print(json.dumps({"timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                            "event": event, **fields}), flush=True)
