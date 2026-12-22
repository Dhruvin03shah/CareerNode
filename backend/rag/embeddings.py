import numpy as np
from sentence_transformers import SentenceTransformer

# Use local sentence-transformers model (no API key needed)
_model = None

def get_embedding(text: str):
    """Returns the embedding vector for a given text using local model."""
    global _model
    if _model is None:
        try:
            _model = SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')
            print("✓ Loaded sentence-transformers model")
        except Exception as e:
            print(f"Embedding error: {e}")
            return None
    
    try:
        embedding = _model.encode(text, convert_to_numpy=True)
        # Ensure output is 384 dimensions (all-MiniLM-L6-v2 output size)
        return np.array(embedding, dtype="float32")
    except Exception as e:
        print(f"Embedding error: {e}")
        return None
