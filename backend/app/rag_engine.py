import io
import time
import logging
import httpx
from typing import List, Dict, Any, Tuple
from pypdf import PdfReader
from docx import Document
from pinecone import Pinecone, ServerlessSpec
from openai import OpenAI

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Constants for NVIDIA API
NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1"
NVIDIA_EMBEDDING_MODEL = "nvidia/nv-embedqa-e5-v5"  # 1024-dim, confirmed live
NVIDIA_CHAT_MODEL = "meta/llama-3.1-70b-instruct"
NVIDIA_EMBEDDING_DIM = 1024

def split_text(text: str, chunk_size: int = 800, chunk_overlap: int = 150) -> List[str]:
    """
    A pure Python high-performance Recursive Character Text Splitter.
    Respects paragraph, line, and word boundaries. Avoids external library bloating.
    """
    if not text or len(text.strip()) == 0:
        return []
        
    separators = ["\n\n", "\n", " ", ""]
    
    def split_recursive(txt: str, seps: List[str]) -> List[str]:
        if len(txt) <= chunk_size:
            return [txt]
            
        if not seps:
            # Absolute fallback: chunk by characters
            return [txt[i:i+chunk_size] for i in range(0, len(txt), chunk_size - chunk_overlap)]
            
        sep = seps[0]
        parts = txt.split(sep)
        chunks = []
        current_chunk = ""
        
        for part in parts:
            if not current_chunk:
                current_chunk = part
            elif len(current_chunk) + len(sep) + len(part) <= chunk_size:
                current_chunk += sep + part
            else:
                # Flush the current chunk
                if len(current_chunk) > chunk_size:
                    chunks.extend(split_recursive(current_chunk, seps[1:]))
                else:
                    chunks.append(current_chunk)
                current_chunk = part
                
        if current_chunk:
            if len(current_chunk) > chunk_size:
                chunks.extend(split_recursive(current_chunk, seps[1:]))
            else:
                chunks.append(current_chunk)
                
        return chunks

    raw_chunks = split_recursive(text, separators)
    
    # Introduce clean chunk overlap consolidation
    final_chunks = []
    current_chunk = ""
    for r_chunk in raw_chunks:
        r_chunk = r_chunk.strip()
        if not r_chunk:
            continue
        if not current_chunk:
            current_chunk = r_chunk
        elif len(current_chunk) + 1 + len(r_chunk) <= chunk_size:
            current_chunk += " " + r_chunk
        else:
            final_chunks.append(current_chunk)
            # Create next chunk starting with overlap from previous chunk
            overlap_index = max(0, len(current_chunk) - chunk_overlap)
            overlap_text = current_chunk[overlap_index:].strip()
            # If overlap text is long, truncate it to stay within overlap limits
            if len(overlap_text) > chunk_overlap:
                overlap_text = overlap_text[-chunk_overlap:]
            current_chunk = (overlap_text + " " + r_chunk).strip()[:chunk_size]
            
    if current_chunk:
        final_chunks.append(current_chunk)
        
    return final_chunks

def extract_text_from_file(file_content: bytes, filename: str) -> str:
    """
    Parses and extracts raw text from PDF, DOCX, or text files.
    """
    ext = filename.split(".")[-1].lower()
    logger.info(f"Extracting text from {filename} (extension: {ext})")
    
    if ext == "pdf":
        try:
            pdf = PdfReader(io.BytesIO(file_content))
            text = ""
            for page in pdf.pages:
                t = page.extract_text()
                if t:
                    text += t + "\n"
            return text
        except Exception as e:
            logger.error(f"Error parsing PDF: {e}")
            raise ValueError(f"Failed to parse PDF file: {str(e)}")
            
    elif ext in ["docx", "doc"]:
        try:
            doc = Document(io.BytesIO(file_content))
            paragraphs = [p.text for p in doc.paragraphs]
            # Include tables if any
            for table in doc.tables:
                for row in table.rows:
                    row_text = " | ".join([cell.text for cell in row.cells])
                    paragraphs.append(row_text)
            return "\n".join(paragraphs)
        except Exception as e:
            logger.error(f"Error parsing DOCX: {e}")
            raise ValueError(f"Failed to parse Word Document: {str(e)}")
            
    else:
        # Fallback to general text files (txt, md, csv, json, etc.)
        try:
            return file_content.decode("utf-8", errors="ignore")
        except Exception as e:
            logger.error(f"Error parsing Text file: {e}")
            raise ValueError(f"Failed to decode text file: {str(e)}")

def init_pinecone_index(pc: Pinecone, index_name: str):
    """
    Initializes a Pinecone index. Automatically creates a Serverless index 
    if it doesn't already exist.
    """
    active_indexes = [idx.name for idx in pc.list_indexes()]
    if index_name not in active_indexes:
        logger.info(f"Index {index_name} not found. Creating it in Pinecone...")
        try:
            pc.create_index(
                name=index_name,
                dimension=NVIDIA_EMBEDDING_DIM,  # 1024 for nv-embedqa-e5-v5
                metric="cosine",
                spec=ServerlessSpec(
                    cloud="aws",
                    region="us-east-1"  # Free-tier serverless index standard region
                )
            )
            # Wait for index to be initialized
            while not pc.describe_index(index_name).status['ready']:
                time.sleep(1)
            logger.info(f"Successfully created Pinecone index: {index_name}")
        except Exception as e:
            logger.error(f"Error creating Pinecone index: {e}")
            raise ValueError(f"Could not initialize Pinecone index: {str(e)}")
    else:
        logger.info(f"Pinecone index {index_name} already exists.")

def ingest_document(
    file_content: bytes, 
    filename: str, 
    nvidia_key: str, 
    pinecone_key: str, 
    index_name: str
) -> Dict[str, Any]:
    """
    Executes the ingestion pipeline:
    1. Extracts raw text.
    2. Chunks the text recursively.
    3. Generates 1536-dimensional embeddings with NVIDIA NIM.
    4. Indexes the vectors into Pinecone with source metadata.
    """
    raw_text = extract_text_from_file(file_content, filename)
    
    if not raw_text.strip():
        raise ValueError("The uploaded document contains no readable text.")

    # 2. Chunking
    chunks = split_text(raw_text, chunk_size=800, chunk_overlap=150)
    logger.info(f"Split {filename} into {len(chunks)} chunks.")

    # Initialize Pinecone
    try:
        pc = Pinecone(api_key=pinecone_key)
        init_pinecone_index(pc, index_name)
        index = pc.Index(index_name)
    except Exception as e:
        logger.error(f"Pinecone connection error: {e}")
        raise ValueError(f"Pinecone Authentication/Index Error: {str(e)}")

    # 3. Vector Embeddings with NVIDIA API
    try:
        client = OpenAI(api_key=nvidia_key, base_url=NVIDIA_BASE_URL, http_client=httpx.Client())
        
        # Batch size for embedding creation
        batch_size = 32
        vectors = []
        
        for idx in range(0, len(chunks), batch_size):
            batch_chunks = chunks[idx:idx + batch_size]
            # Call NVIDIA API embeddings
            response = client.embeddings.create(
                model=NVIDIA_EMBEDDING_MODEL,
                input=batch_chunks,
                extra_body={"input_type": "passage", "truncate": "END"}
            )
            # Extract vector lists
            for emb_data in response.data:
                vectors.append(emb_data.embedding)
                
    except Exception as e:
        logger.error(f"NVIDIA Embeddings error: {e}")
        raise ValueError(f"NVIDIA Credentials/API Error: {str(e)}")

    # 4. Preparing Upsert payloads
    upsert_data = []
    for i, (chunk, vector) in enumerate(zip(chunks, vectors)):
        # Safe ASCII/Id-friendly name
        safe_filename = "".join([c if c.isalnum() else "_" for c in filename])
        upsert_data.append({
            "id": f"{safe_filename}_chunk_{i}_{int(time.time())}",
            "values": vector,
            "metadata": {
                "text": chunk,
                "filename": filename,
                "chunk_index": i
            }
        })

    # Upsert in batches of 100 (Pinecone recommended batch size)
    batch_size = 100
    try:
        for i in range(0, len(upsert_data), batch_size):
            batch = upsert_data[i:i + batch_size]
            index.upsert(vectors=batch)
        logger.info(f"Upserted {len(upsert_data)} vectors to index {index_name}")
    except Exception as e:
        logger.error(f"Pinecone upsert error: {e}")
        raise ValueError(f"Pinecone Write Error: {str(e)}")

    return {
        "filename": filename,
        "chunks_count": len(chunks),
        "status": "success"
    }

def query_rag(
    query_text: str, 
    nvidia_key: str, 
    pinecone_key: str, 
    index_name: str,
    top_k: int = 5
) -> Tuple[str, List[Dict[str, Any]]]:
    """
    Executes the query/RAG pipeline:
    1. Embeds the user question using NVIDIA embeddings.
    2. Searches Pinecone index for top_k relevant context chunks.
    3. Feeds context chunks + question to Llama-3.1-70b-instruct on NVIDIA NIM.
    4. Returns generated text along with metadata lists of sourced chunks.
    """
    # Initialize Clients
    try:
        pc = Pinecone(api_key=pinecone_key)
        index = pc.Index(index_name)
    except Exception as e:
        logger.error(f"Pinecone initialization error in query: {e}")
        raise ValueError(f"Pinecone Index Connection Error: {str(e)}")

    # 1. Embed query with NVIDIA API
    try:
        client = OpenAI(api_key=nvidia_key, base_url=NVIDIA_BASE_URL, http_client=httpx.Client())
        response = client.embeddings.create(
            model=NVIDIA_EMBEDDING_MODEL,
            input=query_text,
            extra_body={"input_type": "query", "truncate": "END"}
        )
        query_vector = response.data[0].embedding
    except Exception as e:
        logger.error(f"NVIDIA Query Embeddings error: {e}")
        raise ValueError(f"NVIDIA Authentication/API Error: {str(e)}")

    # 2. Query Pinecone
    try:
        search_response = index.query(
            vector=query_vector,
            top_k=top_k,
            include_metadata=True
        )
    except Exception as e:
        logger.error(f"Pinecone index query error: {e}")
        raise ValueError(f"Pinecone Search Error (Is the index empty?): {str(e)}")

    # Extract retrieved chunks
    retrieved_chunks = []
    for match in search_response.get("matches", []):
        if match.metadata and "text" in match.metadata:
            retrieved_chunks.append({
                "text": match.metadata["text"],
                "filename": match.metadata.get("filename", "Unknown Document"),
                "chunk_index": match.metadata.get("chunk_index", 0),
                "score": float(match.score)
            })

    if not retrieved_chunks:
        # No documents indexed yet
        return (
            "It looks like you haven't uploaded any documents yet, or they haven't finished indexing. "
            "Please upload some documents using the uploader above, and then I will be able to answer your questions!", 
            []
        )

    # 3. Prompt construction & Llama-3.1-70b-instruct generation on NVIDIA NIM
    try:
        # Build structured context string for prompt
        context_str = ""
        for idx, chunk in enumerate(retrieved_chunks):
            context_str += f"[Source File: {chunk['filename']} | Chunk ID: {chunk['chunk_index']} | Similarity: {chunk['score']:.2f}]\n"
            context_str += f"{chunk['text']}\n\n"
            
        system_prompt = f"""You are a professional, accurate AI assistant for NexusRAG, powered by NVIDIA NIM.
You must use the retrieved context passages below to answer the user's question. 

Guidelines:
1. Ground your answers strictly in the retrieved context. 
2. If the context does not contain the answer, tell the user honestly that you cannot find it in the uploaded files, but provide any relevant partial information from the files if possible. Do not invent details.
3. Be clear, analytical, and structured in your explanations.
4. When citing information, mention the source file name directly. Keep your tone professional and engaging.

RETRIEVED CONTEXT FROM UPLOADED DOCUMENTS:
{context_str}
"""
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": query_text}
        ]
        
        logger.info(f"Requesting completion from {NVIDIA_CHAT_MODEL}...")
        chat_completion = client.chat.completions.create(
            model=NVIDIA_CHAT_MODEL,
            messages=messages,
            temperature=0.2  # low temperature for higher factual consistency
        )
        answer = chat_completion.choices[0].message.content
        return answer, retrieved_chunks
    except Exception as e:
        logger.error(f"NVIDIA NIM Chat Completion error: {e}")
        raise ValueError(f"NVIDIA NIM Generation Error: {str(e)}")

def clear_pinecone_index(pinecone_key: str, index_name: str) -> Dict[str, Any]:
    """
    Clears all vectors in the index by deleting the index itself.
    """
    try:
        pc = Pinecone(api_key=pinecone_key)
        if index_name in [idx.name for idx in pc.list_indexes()]:
            pc.delete_index(index_name)
            logger.info(f"Deleted Pinecone index: {index_name}")
            return {"status": "success", "message": "Vector space successfully reset."}
        else:
            return {"status": "success", "message": "Vector index was already empty."}
    except Exception as e:
        logger.error(f"Error resetting Pinecone index: {e}")
        raise ValueError(f"Reset Database Error: {str(e)}")
