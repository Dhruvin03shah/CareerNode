import json
import os
import time
import urllib.error
import urllib.request

import numpy as np
from dotenv import load_dotenv

load_dotenv(override=True)

URL = ("https://generativelanguage.googleapis.com/v1beta/"
       "models/gemini-embedding-001:embedContent")


def get_embedding(text: str):
    """Returns the embedding vector for a given text, or None on failure."""
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        print("Embedding error: GEMINI_API_KEY is not set")
        return None

    body = json.dumps({
        "content": {"parts": [{"text": text}]},
        "outputDimensionality": 768,
    }).encode("utf-8")
    request = urllib.request.Request(
        URL, data=body,
        headers={"Content-Type": "application/json", "x-goog-api-key": key},
    )

    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                values = json.load(response)["embedding"]["values"]
            return np.array(values, dtype="float32")
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 3:  # rate limit: wait and retry
                time.sleep(15 * (attempt + 1))
                continue
            print(f"Embedding error: {e} {e.read().decode()}")
            return None
        except Exception as e:
            print(f"Embedding error: {e}")
            return None