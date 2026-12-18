"""Generate the canonical ID manifest from page 5 without extracting posting data."""
import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
import re
import sys

from pypdf import PdfReader

DIGEST = "e4a1ba8a5b0d64235cf106a363ad85edadbfe3ee902beb07935b07d8bed52fd4"
page = PdfReader(sys.argv[1]).pages[4].extract_text(extraction_mode="layout")
match = re.search(r"^\s*89,.*?17857\s*$", page, re.MULTILINE | re.DOTALL)
if match is None:
    raise ValueError("Could not locate the fixed ID list on page 5")
ids = list(map(int, "".join(match.group().split()).split(",")))
canonical = "".join(f"{job_id}\n" for job_id in ids).encode()
if len(ids) != 400 or sorted(set(ids)) != ids or hashlib.sha256(canonical).hexdigest() != DIGEST:
    raise ValueError("Reconstructed IDs differ from the canonical appendix")
output = Path(__file__).resolve().parents[1] / "fixed-evaluation-ids.json"
with NamedTemporaryFile(dir=output.parent, mode="w", encoding="utf-8", delete=False) as temp:
    temp.write(json.dumps(ids, indent=2) + "\n")
Path(temp.name).replace(output)
