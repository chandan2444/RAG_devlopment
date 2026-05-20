import os
from dotenv import load_dotenv

# Load standard .env if present
load_dotenv()

# Global configuration variables
NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "")
PINECONE_API_KEY = os.getenv("PINECONE_API_KEY", "")
PINECONE_INDEX_NAME = os.getenv("PINECONE_INDEX_NAME", "nexus-rag")
PORT = int(os.getenv("PORT", "8000"))
HOST = os.getenv("HOST", "0.0.0.0")

def get_credentials(nvidia_key_header: str = None, pinecone_key_header: str = None):
    """
    Helper function to resolve credentials.
    Prioritizes request-level headers from the frontend,
    falling back to backend environment variables.
    """
    n_key = nvidia_key_header if nvidia_key_header else NVIDIA_API_KEY
    p_key = pinecone_key_header if pinecone_key_header else PINECONE_API_KEY
    
    return n_key.strip() if n_key else "", p_key.strip() if p_key else ""
