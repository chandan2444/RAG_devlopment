import logging
import httpx
from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, Form, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pinecone import Pinecone
from openai import OpenAI

from app.config import get_credentials, PINECONE_INDEX_NAME, HOST, PORT
from app.rag_engine import ingest_document, query_rag, clear_pinecone_index, NVIDIA_BASE_URL

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="NexusRAG API",
    description="Sleek, high-performance FastAPI backend orchestrating custom text chunkers, Pinecone, and NVIDIA NIM Llama-3.1 RAG workflows.",
    version="1.0.0"
)

# Enable CORS for local development frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify frontend URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -----------------
# Request/Response Schemas
# -----------------
class QueryRequest(BaseModel):
    query: str
    nvidia_key: Optional[str] = None
    pinecone_key: Optional[str] = None
    index_name: Optional[str] = PINECONE_INDEX_NAME

class KeyValidationRequest(BaseModel):
    nvidia_key: str
    pinecone_key: str
    index_name: Optional[str] = PINECONE_INDEX_NAME

# -----------------
# API Routes
# -----------------

@app.get("/api/health")
def health_check():
    """Health check endpoint to ensure server is running."""
    return {"status": "healthy", "service": "NexusRAG API"}

@app.get("/api/credentials-status")
def credentials_status():
    """Checks if credentials are configured in the backend environment,
    and returns the live vector count from Pinecone."""
    from app.config import NVIDIA_API_KEY, PINECONE_API_KEY, PINECONE_INDEX_NAME
    vector_count = 0
    if PINECONE_API_KEY:
        try:
            pc = Pinecone(api_key=PINECONE_API_KEY)
            existing = [i.name for i in pc.list_indexes()]
            if PINECONE_INDEX_NAME in existing:
                stats = pc.Index(PINECONE_INDEX_NAME).describe_index_stats()
                vector_count = stats.get("total_vector_count", 0)
        except Exception:
            pass  # Silently ignore — credentials might not be valid yet
    return {
        "has_nvidia": bool(NVIDIA_API_KEY),
        "has_pinecone": bool(PINECONE_API_KEY),
        "index_name": PINECONE_INDEX_NAME,
        "vector_count": vector_count
    }

@app.post("/api/validate-keys")
async def validate_keys(req: KeyValidationRequest):
    """
    Checks if NVIDIA and Pinecone API keys are valid.
    This runs a real test connection to Pinecone and a model listing on NVIDIA integrate platform.
    """
    logger.info("Validating API Credentials...")
    
    # 1. Validate Pinecone
    try:
        pc = Pinecone(api_key=req.pinecone_key)
        # Try listing indexes to test authentication
        pc.list_indexes()
    except Exception as e:
        logger.error(f"Pinecone validation failed: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Pinecone API Key is invalid or connection failed: {str(e)}"
        )
        
    # 2. Validate NVIDIA
    try:
        client = OpenAI(api_key=req.nvidia_key, base_url=NVIDIA_BASE_URL, http_client=httpx.Client())
        # Test model listing
        client.models.list()
    except Exception as e:
        logger.error(f"NVIDIA validation failed: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"NVIDIA API Key is invalid or connection failed: {str(e)}"
        )

    return {"status": "success", "message": "Credentials verified! Connection successful."}

@app.post("/api/upload")
async def upload_documents(
    files: List[UploadFile] = File(...),
    nvidia_key: Optional[str] = Form(None),
    pinecone_key: Optional[str] = Form(None),
    index_name: Optional[str] = Form(PINECONE_INDEX_NAME)
):
    """
    Ingests one or multiple documents, chunks them, embeds them,
    and uploads vectors to the Pinecone index.
    """
    # Resolve dynamic keys
    n_key, p_key = get_credentials(nvidia_key, pinecone_key)
    
    if not n_key or not p_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing credentials. Please supply keys in the Config Panel or backend .env file."
        )

    index_to_use = index_name if index_name else PINECONE_INDEX_NAME
    results = []
    
    for file in files:
        try:
            content = await file.read()
            ingest_result = ingest_document(
                file_content=content,
                filename=file.filename,
                nvidia_key=n_key,
                pinecone_key=p_key,
                index_name=index_to_use
            )
            results.append(ingest_result)
        except Exception as e:
            logger.error(f"Failed to ingest file {file.filename}: {e}")
            results.append({
                "filename": file.filename,
                "status": "failed",
                "error": str(e)
            })

    # Check if all files failed
    if all(r["status"] == "failed" for r in results):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Failed to process any documents: {', '.join([r.get('error','') for r in results])}"
        )

    return {
        "status": "success",
        "processed_files": results
    }

@app.post("/api/query")
async def chat_query(req: QueryRequest):
    """
    Searches vectors in Pinecone and completes answer with Llama-3.1-70b-instruct on NVIDIA NIM.
    """
    # Resolve keys
    n_key, p_key = get_credentials(req.nvidia_key, req.pinecone_key)
    
    if not n_key or not p_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing credentials. Please supply keys in the Config Panel or backend .env file."
        )

    index_to_use = req.index_name if req.index_name else PINECONE_INDEX_NAME
    
    try:
        answer, sources = query_rag(
            query_text=req.query,
            nvidia_key=n_key,
            pinecone_key=p_key,
            index_name=index_to_use
        )
        return {
            "answer": answer,
            "sources": sources
        }
    except Exception as e:
        logger.error(f"Error querying RAG: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e)
        )

@app.post("/api/reset")
async def reset_database(
    nvidia_key: Optional[str] = Header(None),
    pinecone_key: Optional[str] = Header(None),
    index_name: Optional[str] = PINECONE_INDEX_NAME
):
    """
    Resets the Pinecone index (deletes the entire namespace/index) 
    to let the user refresh their uploaded base.
    """
    n_key, p_key = get_credentials(nvidia_key, pinecone_key)
    
    if not p_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Pinecone API Key for deleting the index."
        )

    index_to_use = index_name if index_name else PINECONE_INDEX_NAME
    
    try:
        res = clear_pinecone_index(pinecone_key=p_key, index_name=index_to_use)
        return res
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e)
        )

if __name__ == "__main__":
    import uvicorn
    logger.info(f"Starting server on http://{HOST}:{PORT}")
    uvicorn.run("main:app", host=HOST, port=PORT, reload=True)
